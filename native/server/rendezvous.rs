//! The rendezvous: where a page and a radio behind NAT find each other.
//!
//! A radio (remote.rs) asks here for callers and holds the question open; a page posts its WebRTC
//! offer for one radio and gets that radio's answer. Then the two talk to each other directly: no spectrum,
//! no audio and no tuning passes through here, and nothing is written down.
//!
//! ```text
//!   GET  /healthz                 the process answers
//!   GET  /radios                  the radios waiting now (remote-radio.schema.json); ?covers=<MHz>,
//!                                 ?mode=<wfm|nfm|am>, ?listen=all and ?simulated=0 keep those that can.
//!                                 One that does not say what it receives is there with ?private=1 alone
//!   POST /radios/<id>/call        {"sdp", "proof"?} from a page; the radio's {"sdp", "proof"?}
//!   POST /radios/<id>/wait        from the radio, with its secret: what it says of itself, held until
//!                                 somebody calls ({"call", "sdp", "proof"?}) or the hold is over (204)
//!   POST /radios/<id>/answer      from the radio, with its secret: {"call", "sdp", "proof"?} or
//!                                 {"call", "error", "code"?}: 400, 401, 429 or 503, as the page then gets it
//! ```
//!
//! Only the radios of WAVEGLASS_RADIOS (id:sha256-of-its-secret, separated by commas) may wait here, so
//! nobody else can put a name on the public page. What a caller can cause is bounded: the size of a body,
//! the calls a radio has open and gets in a minute, and the requests held at once.
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use waveglass_rhai::contract::check;

use crate::http::{digest, refused, Asked, Held, Said, Server, Unread, ANY_PAGE};

const BODY_MAX: usize = 32 * 1024;
/// Calls one radio has not answered yet, and the calls it gets in a minute.
pub const OPEN_MAX: usize = 4;
/// See [`OPEN_MAX`]. A call the radio itself refused is not counted.
pub const PER_MINUTE: usize = 30;
/// Requests held at once.
const HELD_MAX: usize = 80;

/// How long things take. The tests shorten them.
#[derive(Clone, Copy)]
pub struct Times {
    /// A radio's question is held this long, under a proxy's own limit.
    pub wait: Duration,
    /// A page waits this long for the radio's answer.
    pub answer: Duration,
    /// A radio that has not asked for longer is gone.
    pub seen: Duration,
    /// The minute of PER_MINUTE.
    pub minute: Duration,
}
impl Default for Times {
    fn default() -> Self {
        let s = Duration::from_secs;
        Self { wait: s(25), answer: s(20), seen: s(35), minute: s(60) }
    }
}

/// One enrolled radio: what it said last, and who calls it.
struct Seat {
    digest: String,
    here: Option<(Value, Instant)>,
    /// Called and not yet handed to the radio.
    calls: VecDeque<Value>,
    open: HashMap<String, Sender<Value>>,
    /// Which of its questions is the newest.
    asking: u64,
    /// The calls it ever got: a call's name.
    count: u64,
    /// When it was called, the last minute.
    times: VecDeque<Instant>,
}
impl Seat {
    fn about(&self, seen: Duration) -> Option<&Value> {
        self.here.as_ref().filter(|(_, at)| at.elapsed() < seen).map(|(about, _)| about)
    }
}

/// The enrolled radios and who calls them, in memory alone.
pub struct Desk {
    seats: Mutex<BTreeMap<String, Seat>>,
    turn: Condvar,
    times: Times,
    schema: Value,
    /// Tells this run's calls from an earlier one's, whose answers may still come.
    run: u128,
    held: Held,
}

fn is_id(id: &str) -> bool {
    (1..=32).contains(&id.len()) && !id.starts_with('-') && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}
/// A text of `said`, at most `most` characters of it.
fn text(said: &Value, key: &str, most: usize) -> String {
    said[key].as_str().unwrap_or("").chars().take(most).collect()
}
fn found(said: Value) -> Said {
    (200, Some(said.to_string()))
}

impl Desk {
    /// `enrolled` is `<id>:<SHA-256 of its secret in hex>`, separated by commas. An empty text enrols nobody; one
    /// that is malformed is an error.
    pub fn new(enrolled: &str, times: Times) -> Result<Self, String> {
        let mut seats = BTreeMap::new();
        for item in enrolled.split(',').map(str::trim).filter(|i| !i.is_empty()) {
            let (id, digest) = item.split_once(':').unwrap_or((item, ""));
            if !is_id(id) || digest.len() != 64 || !digest.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
                return Err("WAVEGLASS_RADIOS is id:sha256-of-its-secret, separated by commas".into());
            }
            seats.insert(id.to_owned(), Seat { digest: digest.into(), here: None, calls: VecDeque::new(), open: HashMap::new(), asking: 0, count: 0, times: VecDeque::new() });
        }
        let schema = serde_json::from_str(include_str!("../../server/remote-radio.schema.json")).map_err(|e| e.to_string())?;
        let run = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        Ok(Self { seats: Mutex::new(seats), turn: Condvar::new(), times, schema, run, held: Held::new(HELD_MAX) })
    }

    fn seats(&self) -> MutexGuard<'_, BTreeMap<String, Seat>> {
        self.seats.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// What the radios waiting now say of themselves, those that can do what the query asks.
    fn radios(&self, query: &str) -> Said {
        let mut wants: HashMap<&str, &str> = HashMap::new();
        for (key, value) in query.split('&').filter_map(|p| p.split_once('=')).filter(|(_, v)| !v.is_empty()) {
            wants.entry(key).or_insert(value);
        }
        let Ok(at) = wants.get("covers").map(|v| v.parse::<f64>()).transpose() else {
            return refused(400, "covers is a frequency in MHz");
        };
        let fits = |a: &Value| {
            let edge = |i: usize| a["covers"][i].as_f64().unwrap_or(f64::NAN);
            // a private radio does not say what it receives. A page from before such radios breaks at one, so only a page that asks
            // for them gets it, and then whatever else it asks: the radio may receive that
            (wants.get("private") == Some(&"1") || a["covers"].is_array()) && at.is_none_or(|at| a["covers"].is_null() || edge(0) <= at && at <= edge(1))
                && wants.get("mode").is_none_or(|m| a["modes"].is_null() || a["modes"].as_array().is_some_and(|all| all.iter().any(|v| v == m)))
                && wants.get("listen").is_none_or(|l| a["listen"] == *l)
                && !(wants.get("simulated") == Some(&"0") && a["simulated"] == true)
        };
        let seats = self.seats();
        let here: Vec<&Value> = seats.values().filter_map(|s| s.about(self.times.seen)).filter(|a| fits(a)).collect();
        found(json!({ "schema": "waveglass-rendezvous/1", "radios": here }))
    }

    /// The next caller of the radio, or 204 when none came within the hold.
    fn wait(&self, id: &str, about: Value) -> Said {
        if let Err(why) = check(&about, &self.schema, "the radio") {
            return refused(400, &why);
        }
        if about["id"] != id {
            return refused(400, "the radio says another id");
        }
        let end = Instant::now() + self.times.wait;
        let mut seats = self.seats();
        // a radio that started again, or whose connection broke, asks anew: its older question has nobody
        // behind it, and a caller handed to that one would be lost
        let seat = seats.get_mut(id).expect("its secret was judged, so it is enrolled");
        seat.asking += 1;
        seat.here = Some((about, Instant::now()));
        let mine = seat.asking;
        self.turn.notify_all();
        loop {
            let left = end.saturating_duration_since(Instant::now());
            match seats.get_mut(id) {
                Some(seat) if seat.asking == mine => {
                    let call = seat.calls.pop_front();
                    if call.is_some() || left.is_zero() {
                        seat.here = seat.here.take().map(|(about, _)| (about, Instant::now()));
                        return call.map_or((204, None), found);
                    }
                }
                _ => return (204, None),
            }
            seats = self.turn.wait_timeout(seats, left).unwrap_or_else(PoisonError::into_inner).0;
        }
    }

    fn answer(&self, id: &str, said: Value) -> Said {
        let tell = self.seats().get_mut(id).and_then(|s| s.open.remove(said["call"].as_str().unwrap_or("")));
        if let Some(tell) = tell {
            let _ = tell.send(said); // else the caller has left
        }
        (204, None)
    }

    /// The radio's answer to a page's offer.
    fn call(&self, id: &str, offer: &Value) -> Said {
        let Some(sdp) = offer["sdp"].as_str().filter(|s| s.starts_with("v=0")) else {
            return refused(400, "a call carries an SDP offer");
        };
        let (tell, told) = channel();
        let now = Instant::now();
        let name = {
            let mut seats = self.seats();
            let Some(seat) = seats.get_mut(id).filter(|s| s.about(self.times.seen).is_some()) else {
                return refused(503, "that radio is not here now");
            };
            while seat.times.front().is_some_and(|at| at.elapsed() > self.times.minute) {
                seat.times.pop_front();
            }
            if seat.open.len() >= OPEN_MAX || seat.times.len() >= PER_MINUTE {
                return refused(429, "many are calling that radio: try again in a minute");
            }
            seat.times.push_back(now);
            // only the radio is told the name, and only its secret brings an answer: it need not be a secret
            seat.count += 1;
            let name = format!("{:x}-{}", self.run, seat.count);
            seat.open.insert(name.clone(), tell);
            seat.calls.push_back(json!({ "call": name, "sdp": sdp, "proof": text(offer, "proof", 128) }));
            self.turn.notify_all();
            name
        };
        let said = told.recv_timeout(self.times.answer);
        self.seats().entry(id.to_owned()).and_modify(|seat| {
            seat.open.remove(&name);
            seat.calls.retain(|c| c["call"] != name.as_str());
            if said.as_ref().is_ok_and(|s| s.get("error").is_some()) {
                seat.times.retain(|at| *at != now); // a radio that is full costs its next caller nothing
            }
        });
        match said {
            Err(_) => refused(503, "that radio did not answer"),
            Ok(said) if said.get("error").is_some() => {
                // why the radio refuses: 401 is final without its key, 429 and 503 may pass
                let code = said["code"].as_u64().and_then(|c| [400, 401, 429, 503].into_iter().find(|k| u64::from(*k) == c));
                refused(code.unwrap_or(429), &text(&said, "error", 200))
            }
            Ok(said) => found(json!({ "sdp": text(&said, "sdp", BODY_MAX), "proof": text(&said, "proof", 128) })),
        }
    }

    fn take(&self, asked: &mut Asked) -> Said {
        let (method, path) = (asked.method.clone(), asked.path.clone());
        let (at, query) = path.split_once('?').unwrap_or((&path, ""));
        match (method.as_str(), at) {
            ("OPTIONS", _) => return (204, None),
            ("GET", "/" | "/healthz") => return found(json!({ "ok": true, "what": "the rendezvous of waveglass", "radios": "/radios" })),
            ("GET", "/radios") => return self.held.run(|| self.radios(query)),
            _ => {}
        }
        let named = at.strip_prefix("/radios/").and_then(|r| r.split_once('/')).filter(|(id, _)| is_id(id));
        let Some((id, act @ ("call" | "wait" | "answer"))) = named.filter(|_| method == "POST") else {
            return refused(404, "not found");
        };
        // digests are compared: how long it takes says nothing about the secret
        let given = digest(asked.header("authorization").strip_prefix("Bearer ").unwrap_or(""));
        if act != "call" && self.seats().get(id).is_none_or(|s| s.digest != given) {
            return refused(401, "no radio of that id and secret is enrolled here");
        }
        let raw = match asked.body(BODY_MAX) {
            Ok(raw) => raw,
            Err(Unread::TooLarge) => return refused(413, "the body is too large"),
            Err(Unread::Broken) => return refused(400, "the body broke off"),
        };
        let Some(body) = serde_json::from_slice::<Value>(&raw).ok().filter(Value::is_object) else {
            return refused(400, "the body is a JSON object");
        };
        self.held.run(|| match act {
            "call" => self.call(id, &body),
            "wait" => self.wait(id, body),
            _ => self.answer(id, body),
        })
    }
}

/// Serves until the server is stopped.
pub fn serve(server: &Server, desk: Arc<Desk>) {
    server.serve(ANY_PAGE, move |asked| desk.take(asked));
}
