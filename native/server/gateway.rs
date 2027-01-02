//! The web server's way to radios elsewhere: each bridge as a radio, over its HTTP API.
//!
//! Gateway holds the radios of a web server without one of its own. It reaches two kinds of bridge and no
//! other address: those of its configuration, and those discovery.rs hears. A bridge that does not answer is
//! refused with 503 and a sentence that says so.
//!
//! The two are not trusted alike. Anyone on the network can announce a bridge and forge the address it seems
//! to come from, so a heard one is asked who it is before it is listed or used, never becomes the default
//! while any is configured, and never gets a viewer's token. The asking is all a forged source can cause: a
//! GET of /api/bridges, at most one to an address and port every `prove_every`, and in all at most one every
//! `prove_gap` and `prove_max` at once, each over within `about`. An answer shows that a bridge of that id
//! runs there, not whose it is.
use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Read};
use std::net::IpAddr;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread::spawn;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use spectrum_core::sound::{Piece, MEDIA};
use ureq::http::{Response, Uri};
use ureq::{Agent, Body, BodyReader, RequestBuilder};

use crate::discovery::{announced, Table, ABOUT};
use crate::entrance::untuned;
use crate::http::Answer;

/// The spectrum frame this server's page reads.
const FRAME: &str = "frame/1";
/// Bytes of an answer or of one frame.
pub const ANSWER_MAX: u64 = 1 << 20;
/// Characters of a bridge's sentence.
pub const ERROR_MAX: usize = 300;

/// How long things take, and how many questions go to bridges only heard. The tests shorten them.
#[derive(Clone, Copy)]
pub struct Times {
    /// For a connection to a bridge to stand.
    pub connect: Duration,
    /// Past a bridge's own word of silence, every 5 s.
    pub read: Duration,
    /// A bridge looks for its device for up to 20 s.
    pub ready: Duration,
    /// How often a configured bridge is asked who it is.
    pub ask: Duration,
    /// The whole answer to that, however slowly it drips.
    pub about: Duration,
    /// And a piece of the sound that is asked for again: the page waits no longer for it.
    pub again: Duration,
    /// How often one address and port heard is asked who it is.
    pub prove_every: Duration,
    /// Between two such questions, whomever they go to.
    pub prove_gap: Duration,
    /// Such questions on their way at once.
    pub prove_max: usize,
    /// An older answer proves nothing.
    pub proof: Duration,
}
impl Default for Times {
    fn default() -> Self {
        let s = Duration::from_secs;
        Self { connect: s(3), read: s(15), ready: s(25), ask: s(5), about: s(5), again: s(15), prove_every: s(10), prove_gap: Duration::from_millis(250), prove_max: 4, proof: s(30) }
    }
}

/// A radio's answer when it does not do what was asked: 400 the request is wrong, 401 it needs a credential, 403 not from here,
/// 429 too many, 503 the radio or the bridge to it does not answer now.
#[derive(Clone, Debug, PartialEq)]
pub struct Refused {
    /// The HTTP status it is passed on with.
    pub status: u16,
    /// Why, in a sentence for people.
    pub error: String,
    /// The radio's state, when it said it.
    pub radio: Option<Value>,
}
impl Refused {
    /// A refusal that says nothing of the radio's state.
    pub fn new(status: u16, error: impl Into<String>) -> Self {
        Self { status, error: error.into(), radio: None }
    }
}

/// What a bridge streams.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Kind {
    /// Spectra with their peaks, about ten a second.
    Frames,
    /// The frames and those between them, marked `between`: a spectrum to draw.
    Smooth,
    /// The channel demodulated: 16-bit samples at 48 kHz, left and right.
    Audio,
    /// The channel itself: 16-bit I and Q at 400 kS/s.
    Iq,
}

fn held<T>(lock: &Mutex<T>) -> MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(PoisonError::into_inner)
}
fn tenth(d: Duration) -> f64 {
    (d.as_secs_f64() * 10.0).round() / 10.0
}

/// A key that no log shows.
#[derive(Clone, Default)]
struct Key(String);
impl std::fmt::Debug for Key {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(if self.0.is_empty() { "none" } else { "kept" })
    }
}
impl Key {
    /// A request with it, or as it is without one.
    fn with<B>(&self, asked: RequestBuilder<B>) -> RequestBuilder<B> {
        if self.0.is_empty() { asked } else { asked.header("Authorization", format!("Bearer {}", self.0)) }
    }
}

/// A radio behind the HTTP API at a base address, http://host:port or https://.
#[derive(Clone, Debug)]
pub struct Bridge {
    base: String,
    /// What refusals call it.
    pub name: String,
    /// Only a bridge of the configuration is given a viewer's token.
    configured: bool,
    /// What it is shown where listening needs a key.
    key: Key,
    /// Tuning needs a token.
    guarded: bool,
    ready: Duration,
    about: Duration,
    again: Duration,
    agent: Agent,
}

impl Bridge {
    /// A bridge at `base`; nothing is asked of it yet. `configured` is one the operator named, which alone is given
    /// a viewer's token; `guarded` says that it wants one to tune. An error for a base with a path, a query or a
    /// user's name.
    ///
    /// ```
    /// use waveglass::gateway::{Bridge, Times};
    ///
    /// let at = |base| Bridge::new(base, "attic", true, false, &Times::default());
    /// assert!(at("http://192.0.2.7:8073").is_ok());
    /// assert!(at("http://[2001:db8::7]:8073").is_ok());
    /// assert!(at("http://192.0.2.7:8073/api").is_err());
    /// ```
    pub fn new(base: &str, name: &str, configured: bool, guarded: bool, times: &Times) -> Result<Self, String> {
        let url = base.parse::<Uri>().ok().filter(|u| {
            matches!(u.scheme_str(), Some("http" | "https")) && u.path() == "/" && u.query().is_none()
                && u.authority().is_some_and(|a| !a.host().is_empty() && !a.as_str().contains('@'))
        });
        if url.is_none() {
            return Err(format!("a bridge is http://host:port, not {base}"));
        }
        // a bridge is on this network or named by its owner: no proxy of the environment stands between
        let agent = Agent::config_builder().http_status_as_error(false).max_redirects(0).max_idle_connections(0).proxy(None)
            .timeout_connect(Some(times.connect)).timeout_recv_response(Some(times.read)).timeout_per_read(Some(times.read)).build().into();
        Ok(Self { base: base.trim_end_matches('/').into(), name: name.into(), configured, key: Key::default(), guarded, ready: times.ready, about: times.about, again: times.again, agent })
    }

    /// The same bridge, shown `key` with every request but a tune: one where listening needs a key. A bridge that was only heard
    /// is shown none.
    pub fn listening(mut self, key: &str) -> Self {
        if self.configured {
            self.key = Key(key.into());
        }
        self
    }

    fn silent(&self) -> Refused {
        Refused::new(503, format!("the radio bridge {} does not answer", self.name))
    }

    /// What it gives and does not explain: only 200 is an answer. A 401 is about the key this server lends, never about who asks here.
    fn given(&self, answer: Result<Response<Body>, ureq::Error>) -> Result<Response<Body>, Refused> {
        match answer {
            Ok(a) if a.status() == 200 => Ok(a),
            Ok(a) if a.status() == 401 => Err(Refused::new(503, format!("the radio {} does not take the listening key of this server", self.name))),
            _ => Err(self.silent()),
        }
    }

    /// The object a bridge answered with; its refusal, as the radio itself says it.
    fn object(&self, answer: Result<Response<Body>, ureq::Error>, also: u16) -> Result<Value, Refused> {
        let mut answer = answer.map_err(|_| self.silent())?;
        let status = answer.status().as_u16();
        let raw = answer.body_mut().with_config().limit(ANSWER_MAX).read_to_vec().map_err(|_| self.silent())?;
        let said = serde_json::from_slice::<Value>(&raw).ok().filter(Value::is_object).ok_or_else(|| self.silent())?;
        if status == 200 || status == also {
            return Ok(said);
        }
        let mut no = self.silent();
        if matches!(status, 400 | 401 | 409 | 429) {
            no.status = status;
        }
        if let Some(why) = said["error"].as_str().filter(|e| !e.is_empty()) {
            no.error = why.chars().take(ERROR_MAX).collect();
        }
        no.radio = Some(said["radio"].clone()).filter(Value::is_object);
        Err(no)
    }

    fn get(&self, path: &str) -> Result<Value, Refused> {
        self.object(self.key.with(self.agent.get(format!("{}{path}", self.base))).call(), 200)
    }

    /// Who it says it is, held to the beacon's schema; an error for a server that is no bridge.
    pub fn about(&self) -> Result<Value, String> {
        let asked = self.key.with(self.agent.get(format!("{}/api/bridges", self.base)).config().timeout_global(Some(self.about)).build()).call();
        let said = self.object(asked, 200).map_err(|no| no.error)?;
        let one = said["bridges"].as_array().filter(|all| all.len() == 1).map(|all| &all[0]).filter(|b| b.is_object());
        let one = one.ok_or_else(|| format!("{} is not one radio's server", self.name))?;
        let known = announced(one, 8073, &self.name)?;
        Ok(ABOUT.iter().map(|k| ((*k).to_owned(), known[*k].clone())).collect())
    }

    /// The answer of its `/api/status`, as it came.
    pub fn status(&self) -> Result<Value, Refused> {
        self.get("/api/status")
    }
    /// The tuning in force, the answer of its `/api/params`.
    pub fn tuning(&self) -> Result<Value, Refused> {
        self.get("/api/params")
    }
    /// One fresh frame.
    pub fn snapshot(&self) -> Result<Value, Refused> {
        self.get("/api/spectrum")
    }

    /// Whether the radio is present and delivers, and what it says of that.
    pub fn ready(&self) -> Result<(bool, Value), Refused> {
        let asked = self.key.with(self.agent.get(format!("{}/readyz", self.base)).config().timeout_recv_response(Some(self.ready)).timeout_per_read(Some(self.ready)).build()).call();
        self.object(asked, 503).map(|why| (why["ok"] == true, why))
    }

    /// One of its documents, as it says it.
    pub fn read(&self, path: &str) -> Result<Value, Refused> {
        self.get(path)
    }
    /// What a tuning would come to there.
    pub fn plan(&self, update: &Value) -> Result<Value, Refused> {
        self.object(self.key.with(self.agent.post(format!("{}/api/plan", self.base))).header("Content-Type", "application/json").send(update.to_string()), 200)
    }
    /// Changes the tuning; `authorization` is the credential as it was presented. The key to listen with never goes with
    /// it: that is this server's own, and who asks may have none.
    pub fn tune(&self, update: &Value, authorization: &str) -> Result<Value, Refused> {
        // anyone on the network could have announced it to collect tokens
        if !self.configured && self.guarded {
            return Err(Refused::new(401, format!("tuning {} needs a token, and a token goes only to a bridge of this server's configuration: add it to --bridges", self.name)));
        }
        let asked = self.agent.post(format!("{}/api/tune", self.base)).header("Content-Type", "application/json");
        let asked = if self.configured && !authorization.is_empty() { asked.header("Authorization", authorization) } else { asked };
        self.object(asked.send(update.to_string()), 200).map_err(|no| Refused { error: untuned(no.error), ..no })
    }

    /// The channel's last seconds as a file, passed on as it comes.
    pub fn recording(&self, seconds: &str) -> Result<Answer, Refused> {
        let answer = self.key.with(self.agent.get(format!("{}{}", self.base, back(seconds)))).call().map_err(|_| self.silent())?;
        if answer.status() == 401 { self.given(Ok(answer)).map(passed) } else { Ok(passed(answer)) }
    }

    /// Opens a stream, which starts the radio when nobody read it. It blocks until the bridge answers; the error is
    /// a 503, whatever the bridge said.
    pub fn stream(&self, kind: Kind) -> Result<Stream, Refused> {
        self.opened(kind, false)
    }
    /// The same with the number of each sample (spectrum_core::sound). A bridge from before that sends what it always
    /// did, and [`Stream::media`] says which it is.
    pub fn numbered(&self, kind: Kind) -> Result<Stream, Refused> {
        self.opened(kind, true)
    }
    /// What the radio still has of a piece of the sound, as blocks.
    pub fn again(&self, piece: Piece) -> Result<Vec<u8>, Refused> {
        let asked = self.key.with(self.agent.get(format!("{}{}", self.base, piece.path())).config().timeout_global(Some(self.again)).build()).call();
        let mut answer = self.given(asked)?;
        answer.body_mut().with_config().limit(ANSWER_MAX).read_to_vec().map_err(|_| self.silent())
    }
    fn opened(&self, kind: Kind, numbered: bool) -> Result<Stream, Refused> {
        let path = match kind {
            Kind::Audio if numbered => "/api/audio?numbered=1",
            Kind::Iq if numbered => "/api/iq?numbered=1",
            Kind::Frames => "/api/stream",
            Kind::Smooth => "/api/stream?smooth=1",
            Kind::Audio => "/api/audio",
            Kind::Iq => "/api/iq",
        };
        let answer = self.given(self.key.with(self.agent.get(format!("{}{path}", self.base))).call())?;
        let media = if answer.headers().get("content-type").is_some_and(|m| m == MEDIA) { MEDIA } else { media(kind) };
        Ok(Stream { media, from: BufReader::with_capacity(1 << 16, answer.into_body().into_reader()), frames: matches!(kind, Kind::Frames | Kind::Smooth) })
    }
}

/// What a stream without numbers is called.
fn media(kind: Kind) -> &'static str {
    match kind {
        Kind::Frames | Kind::Smooth => "text/event-stream",
        Kind::Audio => "audio/L16; rate=48000; channels=2",
        Kind::Iq => "application/octet-stream",
    }
}

/// Where a radio gives its last seconds. What the asker wrote goes on as a number or not at all.
pub fn back(seconds: &str) -> String {
    let number = seconds.parse::<f64>().unwrap_or(0.0);
    if seconds.is_empty() { "/api/recording".into() } else { format!("/api/recording?seconds={number}") }
}
/// A file or a refusal of a radio, handed on without being kept.
pub fn passed(answer: Response<Body>) -> Answer {
    let head = |name: &str| answer.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or_default().to_owned();
    let (status, kind, file) = (answer.status().as_u16(), head("content-type"), head("content-disposition"));
    let mut body = answer.into_body();
    if status != 200 {
        return Answer::new(status, &kind, body.with_config().limit(ANSWER_MAX).read_to_vec().unwrap_or_default());
    }
    Answer::flow(&kind, move |out| std::io::copy(&mut body.into_reader(), out).map(|_| ())).with("Content-Disposition", &file)
}

/// A stream of a bridge: frames as JSON text, sound and IQ as they come, and None for a word of silence. It
/// ends when the bridge ends, breaks off or falls silent. Dropped, it ends the connection, so the bridge
/// knows that nobody listens.
pub struct Stream {
    media: &'static str,
    from: BufReader<BodyReader<'static>>,
    frames: bool,
}
impl Stream {
    /// What it is called: [`MEDIA`] where its samples are numbered.
    pub fn media(&self) -> &'static str {
        self.media
    }
}
impl Iterator for Stream {
    type Item = Option<Vec<u8>>;

    fn next(&mut self) -> Option<Self::Item> {
        if !self.frames {
            let block = self.from.fill_buf().ok()?.to_vec(); // what has come, at once
            self.from.consume(block.len());
            return (!block.is_empty()).then_some(Some(block));
        }
        loop {
            let mut line = Vec::new();
            (&mut self.from).take(ANSWER_MAX).read_until(b'\n', &mut line).ok()?;
            if line.pop() != Some(b'\n') {
                return None; // one cut short is no frame
            }
            if let Some(frame) = line.strip_prefix(b"data: ") {
                return Some(Some(String::from_utf8_lossy(frame).trim_end_matches('\r').as_bytes().to_vec()));
            }
            if line.starts_with(b":") {
                return Some(None);
            }
        }
    }
}

/// Said once: everything in the background ends.
#[derive(Default)]
struct Over(Mutex<bool>, Condvar);
impl Over {
    fn say(&self) {
        *held(&self.0) = true;
        self.1.notify_all();
    }
    /// Waits for it, at most so long; whether it was said.
    fn within(&self, wait: Duration) -> bool {
        *self.1.wait_timeout_while(held(&self.0), wait, |over| !*over).unwrap_or_else(PoisonError::into_inner).0
    }
}

/// What a configured bridge said last.
#[derive(Default)]
struct Said {
    about: Option<Value>,
    online: bool,
    at: Option<Instant>,
}
struct Configured {
    id: String,
    bridge: Bridge,
    said: Mutex<Said>,
}
impl Configured {
    fn ask(&self) {
        let about = self.bridge.about();
        let mut said = held(&self.said);
        said.online = about.is_ok();
        if let Ok(about) = about {
            (said.about, said.at) = (Some(about), Some(Instant::now()));
        }
    }
}

type Place = (IpAddr, u16);
struct Proof {
    asked: Instant,
    /// When it answered as a bridge, and what it said.
    said: Option<(Instant, Value)>,
}
/// Who answers at the addresses beacons came from; an answer is held by address and port, so many ids of one
/// source are one question.
#[derive(Default)]
struct Proofs {
    known: HashMap<Place, Proof>,
    busy: HashSet<Place>,
}
impl Proofs {
    /// The address and port to ask now, the one asked longest ago; None when none is due.
    fn next(&mut self, heard: HashSet<Place>, times: &Times, now: Instant) -> Option<Place> {
        self.known.retain(|place, p| now.saturating_duration_since(p.asked) <= times.proof || self.busy.contains(place));
        if self.busy.len() >= times.prove_max {
            return None;
        }
        let asked = |place: &Place| self.known.get(place).map(|p| p.asked);
        let due = heard.into_iter().filter(|p| !self.busy.contains(p) && asked(p).is_none_or(|at| now.saturating_duration_since(at) >= times.prove_every));
        let place = due.min_by_key(|p| (asked(p), *p))?;
        self.known.entry(place).or_insert(Proof { asked: now, said: None }).asked = now;
        self.busy.insert(place);
        Some(place)
    }

    fn answered(&mut self, place: Place, about: Option<Value>, now: Instant) {
        self.busy.remove(&place);
        self.known.entry(place).and_modify(|p| p.said = about.map(|a| (now, a)));
    }

    /// What the machine there says of itself, when it is the bridge `id`.
    fn about(&self, place: &Place, id: &str, times: &Times, now: Instant) -> Option<&Value> {
        let (at, about) = self.known.get(place)?.said.as_ref()?;
        (about["id"] == id && now.saturating_duration_since(*at) <= times.proof).then_some(about)
    }
}

/// The bridges a web server without a radio reaches: the configured ones, then those heard.
pub struct Gateway {
    configured: Vec<Arc<Configured>>,
    table: Arc<Table>,
    proofs: Arc<Mutex<Proofs>>,
    times: Times,
    over: Arc<Over>,
}

impl Gateway {
    /// Reaches the bridges at these addresses and those `table` hears. Two kinds of thread start and end with it:
    /// one for each configured bridge asks who it is every `ask`, and one proves those heard. An error when an
    /// address is none; a bridge that does not answer is no error.
    pub fn new(configured: &[&str], table: Arc<Table>, times: Times) -> Result<Self, String> {
        Self::listening(configured, table, times, "")
    }
    /// The same, where the configured bridges are shown `key`; those only heard never are.
    pub fn listening(configured: &[&str], table: Arc<Table>, times: Times, key: &str) -> Result<Self, String> {
        let configured = configured.iter().zip(1..).map(|(base, n)| {
            let bridge = Bridge::new(base, &n.to_string(), true, false, &times)?.listening(key);
            Ok(Arc::new(Configured { id: format!("configured-{n}"), bridge, said: Mutex::default() }))
        }).collect::<Result<Vec<_>, String>>()?;
        let (over, proofs) = (Arc::new(Over::default()), Arc::new(Mutex::<Proofs>::default()));
        for c in &configured {
            let (c, over) = (c.clone(), over.clone());
            spawn(move || loop {
                c.ask();
                if over.within(times.ask) {
                    return;
                }
            });
        }
        let (heard, asks, ended) = (table.clone(), proofs.clone(), over.clone());
        spawn(move || while !ended.within(times.prove_gap) {
            let places = heard.bridges(Instant::now()).iter().map(|e| (e.address, e.port())).collect();
            let Some(place) = held(&asks).next(places, &times, Instant::now()) else { continue };
            let asks = asks.clone();
            spawn(move || {
                let base = format!("http://{}", std::net::SocketAddr::from(place));
                let about = Bridge::new(&base, &place.0.to_string(), false, false, &times).and_then(|b| b.about()).ok();
                held(&asks).answered(place, about, Instant::now());
            });
        });
        Ok(Self { configured, table, proofs, times, over })
    }

    /// Each entry of bridges() and its bridge, the default first: a heard one only when none is configured.
    fn known(&self) -> Vec<(Value, Bridge)> {
        let now = Instant::now();
        let mut out = Vec::new();
        let mut same = HashSet::new(); // heard as well as configured
        for c in &self.configured {
            let said = held(&c.said);
            let mut bridge = c.bridge.clone();
            let mut entry = said.about.clone().unwrap_or_else(|| json!({ "name": format!("bridge {}", bridge.name), "driver": "", "device": "",
                "simulated": false, "frame": FRAME, "tune_needs_token": false }));
            if said.about.is_some() {
                same.insert(entry["id"].to_string());
                bridge.name = entry["name"].as_str().unwrap_or("").into();
            }
            entry["id"] = json!(c.id);
            entry["source"] = json!("config");
            entry["online"] = json!(said.online);
            entry["last_seen_s"] = json!(said.at.map(|at| tenth(now.saturating_duration_since(at))));
            out.push((entry, bridge));
        }
        out.sort_by_key(|(entry, _)| entry["online"] != true);
        let proofs = held(&self.proofs);
        for heard in self.table.bridges(now) {
            let place = (heard.address, heard.port());
            let Some(about) = proofs.about(&place, heard.id(), &self.times, now) else { continue };
            if same.contains(&about["id"].to_string()) || out.iter().any(|(entry, _)| entry["id"] == about["id"]) {
                continue;
            }
            let guarded = about["tune_needs_token"] == true || heard.beacon["tune_needs_token"] == true;
            let base = format!("http://{}", std::net::SocketAddr::from(place));
            let mut entry = about.clone();
            entry["source"] = json!("beacon");
            entry["online"] = json!(true);
            entry["last_seen_s"] = json!(tenth(now.saturating_duration_since(heard.at)));
            out.extend(Bridge::new(&base, about["name"].as_str().unwrap_or(""), false, guarded, &self.times).map(|bridge| (entry, bridge)));
        }
        out
    }

    /// Every bridge known now, the default one first: what it says of itself, with `source` (`config` or
    /// `beacon`), `online` and `last_seen_s`, null for one that never answered. It asks nobody.
    pub fn bridges(&self) -> Vec<Value> {
        self.known().into_iter().map(|(entry, _)| entry).collect()
    }

    /// The bridge of an id, the default one for an empty id.
    pub fn find(&self, id: &str) -> Result<Bridge, Refused> {
        let every = self.known();
        if every.is_empty() {
            return Err(Refused::new(503, "no radio bridge is known yet"));
        }
        let found = every.into_iter().find(|(entry, _)| id.is_empty() || entry["id"] == id);
        let (entry, bridge) = found.ok_or_else(|| Refused::new(503, format!("no radio bridge {id} is known here")))?;
        match entry["frame"].as_str() {
            Some(FRAME) => Ok(bridge),
            other => Err(Refused::new(503, format!("the radio bridge {} sends {}, and this server reads {FRAME}", bridge.name, other.unwrap_or("no frames")))),
        }
    }
}
impl Drop for Gateway {
    fn drop(&mut self) {
        self.over.say();
    }
}
