//! The public door of a rendezvous that runs beside the radio (ADR 0013), in two halves.
//!
//! `waveglass gate` runs on a public host. A page asks it what it would ask the rendezvous
//! (rendezvous.rs), and it knows nothing itself: it hands the question to whoever holds the
//! uplink's secret. `waveglass uplink` runs beside the rendezvous. It opens no port: it asks the gate
//! for questions, puts them to the rendezvous and brings the answers back. Radios do not pass here; they
//! wait at the rendezvous directly.
//!
//! ```text
//!   GET  /healthz              the gate answers, and whether home is there
//!   GET  /radios[?…]           passed home
//!   POST /radios/<id>/call     passed home
//!   POST /rooms/<id>/<side>   two pages with a device between them (rooms.rs); nothing of it goes home
//!   POST /uplink/next          from home, with its secret: {"worker", "greet"?} -> {"n", "method", "path",
//!                              "body"}, or 204 when nothing came within the hold; a greeting is not held
//!   POST /uplink/answer        from home, with its secret: {"n", "status", "body"}
//! ```
//!
//! Both halves let nothing else through, so neither has to trust the other's filter.
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

pub use crate::http::digest;
use crate::http::{proxy, refused, Asked, Held, Said, Server, Unread, ANY_PAGE};
use crate::rooms::{self, Callers, Rooms};

/// Bytes of a question, and of an answer from home.
const ASK_MAX: usize = 32 * 1024;
const SAID_MAX: usize = 256 * 1024;
/// Requests held at once, and questions on their way home.
pub(crate) const HELD_MAX: usize = 80;
const OPEN_MAX: usize = 32;
/// Uplink workers. A call holds one for up to 20 s, and a radio takes four calls at once.
pub const WORKERS: u64 = 8;
/// Characters of the uplink's secret, at least.
const SECRET_MIN: usize = 32;
/// The commit this program was built from: what a deployment is checked by.
const REVISION: &str = match option_env!("WAVEGLASS_REVISION") {
    Some(commit) => commit,
    None => "development",
};

/// How long things take. The tests shorten them.
#[derive(Clone, Copy)]
pub struct Times {
    /// Home's question is held this long: under the 30 s after which a proxy may cut a silent request.
    pub hold: Duration,
    /// How long a shared device's room outlives its host.
    pub stays: Duration,
    /// Home that has not asked for this long past a hold is gone.
    pub grace: Duration,
    /// How long a page waits for the list of radios.
    pub list: Duration,
    /// A call: past the 20 s the rendezvous gives a radio, so that its own words arrive.
    pub call: Duration,
    /// After the gate did not answer: the first pause and the longest.
    pub pause: (Duration, Duration),
}
impl Default for Times {
    fn default() -> Self {
        let s = Duration::from_secs;
        Self { hold: s(25), stays: s(90), grace: s(10), list: s(8), call: s(24), pause: (s(1), s(30)) }
    }
}

/// What may pass: the list of radios, and a call to one.
#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Kind {
    /// `GET /radios`, with or without a query.
    List,
    /// `POST /radios/<id>/call`, without one.
    Call,
}
/// Which of the two a request is; None for all others, which go no further. Both halves ask this.
///
/// ```
/// use waveglass::gate::{passes, Kind};
///
/// assert_eq!(passes("GET", "/radios?mode=wfm"), Some(Kind::List));
/// assert_eq!(passes("POST", "/radios/attic/call"), Some(Kind::Call));
/// assert_eq!(passes("POST", "/radios/attic/wait"), None); // a radio's own question
/// ```
pub fn passes(method: &str, path: &str) -> Option<Kind> {
    let (at, query) = path.split_once('?').unwrap_or((path, ""));
    let plain = |s: &str| s.len() <= 200 && s.bytes().all(|b| b.is_ascii_graphic() && b != b'#');
    match method {
        "GET" if at == "/radios" && plain(query) => Some(Kind::List),
        "POST" if query.is_empty() && !path.contains('?') => {
            let id = at.strip_prefix("/radios/")?.strip_suffix("/call")?;
            let named = (1..=32).contains(&id.len()) && !id.starts_with('-')
                && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
            named.then_some(Kind::Call)
        }
        _ => None,
    }
}

#[derive(Default)]
struct Desk {
    waiting: VecDeque<Value>,
    open: HashMap<String, Sender<Said>>,
    /// Each worker's newest question. One that asks anew has nobody behind its older one.
    asking: HashMap<u64, u64>,
    seen: Option<Instant>,
    count: u64,
}

/// The public half: the questions on their way home, and who waits for each.
pub struct Gate {
    digest: String,
    times: Times,
    /// Tells this run's questions from an earlier one's, whose answers may still come.
    run: u128,
    desk: Mutex<Desk>,
    turn: Condvar,
    rooms: Rooms,
    callers: Callers,
    held: Held,
}

impl Gate {
    /// `digest` is the SHA-256 of the uplink's secret, in hex; `callers` who says where a request comes from
    /// ([`Callers::new`]).
    pub fn new(digest: &str, callers: &str, times: Times) -> Result<Self, String> {
        if digest.len() != 64 || !digest.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
            return Err("WAVEGLASS_GATE_UPLINK is the SHA-256 of the uplink's secret, 64 hex digits".into());
        }
        let run = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        Ok(Self { digest: digest.into(), times, run, desk: Mutex::default(), turn: Condvar::new(), rooms: Rooms::new(times.hold, times.stays), callers: Callers::new(callers)?, held: Held::new(HELD_MAX) })
    }

    fn desk(&self) -> MutexGuard<'_, Desk> {
        self.desk.lock().unwrap_or_else(PoisonError::into_inner)
    }
    fn home(&self, desk: &Desk) -> bool {
        desk.seen.is_some_and(|at| at.elapsed() < self.times.hold + self.times.grace)
    }

    /// A page's question, taken home and back.
    fn pass(&self, kind: Kind, method: &str, path: &str, body: &str) -> Said {
        let (tell, told) = channel();
        let n = {
            let mut desk = self.desk();
            if !self.home(&desk) {
                return refused(503, "the place where the radios wait is not connected now");
            }
            if desk.open.len() >= OPEN_MAX {
                return refused(429, "too many requests at once");
            }
            desk.count += 1;
            let n = format!("{:x}-{}", self.run, desk.count);
            desk.open.insert(n.clone(), tell);
            desk.waiting.push_back(json!({ "n": n, "method": method, "path": path, "body": body }));
            self.turn.notify_all();
            n
        };
        let said = told.recv_timeout(if kind == Kind::List { self.times.list } else { self.times.call });
        let mut desk = self.desk();
        desk.open.remove(&n);
        desk.waiting.retain(|q| q["n"] != n.as_str());
        said.unwrap_or_else(|_| refused(503, "the place where the radios wait did not answer in time"))
    }

    /// The next question for a worker of the uplink.
    fn next(&self, worker: u64, greets: bool) -> Said {
        let end = Instant::now() + if greets { Duration::ZERO } else { self.times.hold };
        let mut desk = self.desk();
        desk.seen = Some(Instant::now());
        desk.count += 1;
        let mine = desk.count;
        desk.asking.insert(worker, mine);
        self.turn.notify_all();
        loop {
            if desk.asking.get(&worker) != Some(&mine) {
                return (204, None);
            }
            if let Some(question) = desk.waiting.pop_front() {
                return (200, Some(question.to_string()));
            }
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() {
                desk.seen = Some(Instant::now());
                return (204, None);
            }
            desk = self.turn.wait_timeout(desk, left).unwrap_or_else(PoisonError::into_inner).0;
        }
    }

    fn answered(&self, said: &Value) -> Said {
        let status = said["status"].as_u64().filter(|s| (200..600).contains(s)).unwrap_or(502) as u16;
        let mut desk = self.desk();
        desk.seen = Some(Instant::now());
        if let Some(tell) = desk.open.remove(said["n"].as_str().unwrap_or("")) {
            let _ = tell.send((status, said["body"].as_str().map(str::to_owned))); // else the page has left
        }
        (204, None)
    }

    fn answer(&self, asked: &mut Asked) -> Said {
        let (method, path) = (asked.method.clone(), asked.path.clone());
        if method == "OPTIONS" {
            return (204, None);
        }
        if method == "GET" && (path == "/" || path == "/healthz") {
            let home = self.home(&self.desk());
            return (200, Some(json!({ "ok": true, "what": "the gate of waveglass's rendezvous", "home": home, "radios": "/radios", "revision": REVISION }).to_string()));
        }
        let kind = passes(&method, &path);
        let ours = method == "POST" && (path == "/uplink/next" || path == "/uplink/answer");
        let room = rooms::names(&path).filter(|_| method == "POST").map(|(id, side)| (id.to_owned(), side));
        if kind.is_none() && !ours && room.is_none() {
            return refused(404, "not found");
        }
        if ours {
            // digests are compared: how long it takes says nothing about the secret
            if digest(asked.header("authorization").strip_prefix("Bearer ").unwrap_or("")) != self.digest {
                return refused(401, "that is not the uplink's secret");
            }
        }
        // the answers of home are the larger ones, and JSON in JSON doubles its quotes
        let most = if ours { 2 * SAID_MAX } else { ASK_MAX };
        let raw = match asked.body(most) {
            Ok(raw) => raw,
            Err(Unread::TooLarge) => return refused(413, "the body is too large"),
            Err(Unread::Broken) => return refused(400, "the body broke off"),
        };
        let Ok(body) = String::from_utf8(raw) else { return refused(400, "the body is not text") };
        if let Some((id, side)) = room {
            return self.rooms.exchange(&id, side, &body, self.callers.of(asked));
        }
        if let Some(kind) = kind {
            return self.pass(kind, &method, &path, if kind == Kind::Call { &body } else { "" });
        }
        match serde_json::from_str::<Value>(&body) {
            Ok(said) if path == "/uplink/answer" => self.answered(&said),
            Ok(said) => said["worker"].as_u64().filter(|w| *w < WORKERS).map_or_else(|| refused(400, "which worker asks?"), |w| self.next(w, said["greet"] == true)),
            Err(_) => refused(400, "the body is JSON"),
        }
    }
}

/// Serves until the server is stopped.
pub fn serve(server: &Server, gate: &Arc<Gate>) {
    let gate = gate.clone();
    server.serve(ANY_PAGE, move |asked| {
        if rooms::names(&asked.path).is_some() {
            return gate.answer(asked); // the rooms bound what they hold themselves, so they take no place of a radio's
        }
        gate.held.run(|| gate.answer(asked))
    });
}

/// The half at home.
pub struct Uplink {
    gate: String,
    secret: String,
    home: String,
    times: Times,
    /// The one that asks the gate, and the one that asks at home.
    agents: [ureq::Agent; 2],
    /// Whether the gate answered last: said when it changes, not at every try.
    up: AtomicBool,
}

/// Why a worker heard nothing.
enum Lost {
    Refused,
    Away(String),
}

impl Uplink {
    /// `gate` is the public half's address, https unless it is on 127.0.0.1; `home` the rendezvous's. An error
    /// for another address and for a secret under 32 characters. Nothing is asked before [`Uplink::run`].
    pub fn new(gate: &str, secret: &str, home: &str, times: Times) -> Result<Self, String> {
        let base = |s: &str| s.trim_end_matches('/').to_owned();
        let local = gate.starts_with("http://127.0.0.1:");
        if !gate.starts_with("https://") && !local {
            return Err("WAVEGLASS_GATE is the gate's https address: the secret goes there".into());
        }
        if secret.len() < SECRET_MIN {
            return Err(format!("WAVEGLASS_GATE_SECRET must have at least {SECRET_MIN} characters"));
        }
        let agents = [gate, home].map(|at| ureq::Agent::config_builder().http_status_as_error(false).max_redirects(0).proxy(proxy(at)).build().into());
        Ok(Self { gate: base(gate), secret: secret.into(), home: base(home), times, agents, up: AtomicBool::new(false) })
    }

    fn post(&self, path: &str, body: &Value) -> Result<(u16, String), String> {
        let mut answer = self.agents[0].post(format!("{}{path}", self.gate)).header("Authorization", format!("Bearer {}", self.secret))
            .config().timeout_global(Some(self.times.hold + self.times.grace)).build()
            .send(body.to_string()).map_err(|e| e.to_string())?;
        let text = answer.body_mut().with_config().limit(2 * SAID_MAX as u64).read_to_string().map_err(|e| e.to_string())?;
        Ok((answer.status().as_u16(), text))
    }

    fn next(&self, worker: u64, greet: bool) -> Result<Option<Value>, Lost> {
        match self.post("/uplink/next", &json!({ "worker": worker, "greet": greet })).map_err(Lost::Away)? {
            (204, _) => Ok(None),
            (200, text) => serde_json::from_str(&text).map(Some).map_err(|_| Lost::Away("it answered no JSON".into())),
            (401, _) => Err(Lost::Refused),
            (status, _) => Err(Lost::Away(format!("it answered {status}"))),
        }
    }

    /// What the rendezvous says to a question.
    fn ask(&self, question: &Value) -> Said {
        let (method, path) = (question["method"].as_str().unwrap_or(""), question["path"].as_str().unwrap_or(""));
        let Some(kind) = passes(method, path) else { return refused(403, "that does not pass") };
        let url = format!("{}{path}", self.home);
        let wait = Some(if kind == Kind::List { self.times.list } else { self.times.call });
        let sent = match kind {
            Kind::List => self.agents[1].get(url).config().timeout_global(wait).build().call(),
            Kind::Call => self.agents[1].post(url).header("Content-Type", "application/json").config().timeout_global(wait).build()
                .send(question["body"].as_str().unwrap_or("")),
        };
        let read = sent.and_then(|mut a| {
            let text = a.body_mut().with_config().limit(SAID_MAX as u64).read_to_string()?;
            Ok((a.status().as_u16(), Some(text)))
        });
        read.unwrap_or_else(|_| refused(503, "the rendezvous does not answer"))
    }

    /// An answer to the gate, again until it is taken: the connection may have died while the radio
    /// thought, and a provider refuses what comes too fast (429) without the gate seeing it.
    fn bring(&self, said: &Value) {
        let mut pause = self.times.pause.0 / 4;
        for _ in 0..5 {
            if matches!(self.post("/uplink/answer", said), Ok((204, _))) {
                return;
            }
            std::thread::sleep(pause);
            pause *= 2;
        }
    }

    fn work(&self, worker: u64) {
        let mut pause = self.times.pause.0;
        // a worker without a connection greets first: a held question would say only at its end that it stands
        let mut greet = true;
        loop {
            let asked = Instant::now();
            match self.next(worker, greet) {
                Ok(question) => {
                    let greeted = std::mem::take(&mut greet);
                    pause = self.times.pause.0;
                    if !self.up.swap(true, Ordering::SeqCst) {
                        crate::say!("uplink: connected to {}", self.gate);
                    }
                    if let Some(question) = question {
                        let (status, body) = self.ask(&question);
                        let said = json!({ "n": question["n"], "status": status, "body": body });
                        self.bring(&said);
                    } else if !greeted && asked.elapsed() < self.times.hold / 2 {
                        std::thread::sleep(pause); // another uplink asks under this number: no race with it
                    }
                }
                Err(Lost::Refused) => return,
                Err(Lost::Away(why)) => {
                    greet = true;
                    if self.up.swap(false, Ordering::SeqCst) || pause == self.times.pause.0 && worker == 0 {
                        crate::say!("uplink: the gate is away ({why}); asking again");
                    }
                    // the workers spread out, so a gate that starts is not met by all at once
                    std::thread::sleep(pause.mul_f64(0.7 + 0.6 * worker as f64 / WORKERS as f64));
                    pause = (pause * 2).min(self.times.pause.1);
                }
            }
        }
    }

    /// Works until the gate refuses the secret: asking again would change nothing.
    pub fn run(self) -> String {
        let me = Arc::new(self);
        let workers: Vec<_> = (0..WORKERS).map(|w| { let me = me.clone(); std::thread::spawn(move || me.work(w)) }).collect();
        for w in workers {
            let _ = w.join();
        }
        "the gate refuses this uplink's secret".into()
    }
}
