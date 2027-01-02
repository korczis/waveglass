//! The web server over many radios: the page, the API and its streams, and the radios' management.
//!
//! Every radio is a worker (supervisor.rs) behind the API one radio always had: `?bridge=<id>` names it, and
//! a request without one means the first that is switched on. A worker has one reader here for each of its
//! streams, and a hub (hub.rs) hands it on. Tuning is open to whoever reaches the server, or asks for the
//! token; managing (/api/radios) needs the admin key, wherever the request comes from: the program that lets
//! internet guests in calls from this very machine.
use std::collections::BTreeMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::channel;
use std::sync::{Arc, Weak, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use serde_json::{json, Map, Value};
use spectrum_core::sound::{self, Head, Parser, Piece};

pub use crate::http::digest;

use crate::drivers::{may_switch, own_word, powering, still, Drivers, Gate, JUDGED, SHORT};
use crate::profiles::{self, Own, Profiles};
use crate::protocols::{self, Protocols};
use crate::entrance::{needs, unmanaged, Entrance, Needs, Place, Takes};
use crate::gateway::{back, passed};
use crate::http::{Answer, Asked, Server, Unread};
use crate::hub::{Bounds, Feed, Hub, Next, Reader};
use crate::jobs::{self, Job};
use crate::mcp;
use crate::modules;
use crate::registry::{From as Base, Radio, Radios, Refused, Registry};
use crate::runner::{self, Reach, Runner, Tuned};
use crate::supervisor::{Process, Supervisor, Times, View, Way, SECRET_HEADER};
use crate::worker::{numbered as heads, AGAIN};
use crate::ws::{accept, speak, Opened, PROTOCOL, STREAMS};

/// The schema of a frame (contract.rs).
const FRAME: &str = "frame/1";
const JSON: &str = "application/json";
/// A tuning, and a management body: every radio with its device and start-up tuning fits.
pub(crate) const TUNE_MAX: usize = 4096;
/// One package of a profile, in JSON.
const PACKAGE_MAX: usize = 1 << 17;
const RADIOS_BODY_MAX: usize = 256 * 1024;
/// One answer of a worker; the largest is a frame of 16384 bins.
const ANSWER_MAX: u64 = 4 << 20;
/// /readyz looks for the device for up to 20 s.
const ASK: Duration = Duration::from_secs(25);
/// For the radio's word on its switches: it looks nothing up for that, so later than this is no answer.
const SWITCHES: Duration = Duration::from_secs(3);
/// SoapySDR takes seconds for a radio that is missing.
const LOOK: Duration = Duration::from_secs(20);
/// A job's tuning: it is answered at once or asked again.
const TUNED: Duration = Duration::from_secs(5);
/// A stream with nothing to send says so this often, so that a reader that left is noticed.
const QUIET: Duration = Duration::from_secs(5);
/// The arguments of SoapySDR that tell one device from another. Any other may set something: SoapyAirspy and SoapySDRPlay
/// write what they are opened with as settings, their bias tee among them (Settings.cpp of either, read 2026-12-29).
const TELLS: [&str; 5] = ["serial", "label", "index", "tuner", "mode"];

/// The documents, answered from the files of server/.
const DOCUMENTS: [(&str, &str); 8] = [("/openapi.json", "openapi.json"), ("/api/dsp-chain", "algoglyph-plates.json"),
    ("/api/algoglyph-modulations", "modulations.json"),
    ("/api/entities", "entities.json"), ("/api/bands", "bands.json"), ("/api/modules", "modules.json"), ("/api/protocols", "protocols.json"),
    ("/api/jobs", "jobs.json")];

/// What a radio streams.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
enum Kind {
    Frames,
    /// Frames, and three times as many to draw.
    Smooth,
    Audio,
    Iq,
}
impl Kind {
    /// The streams of a WebSocket, in the order of ws::STREAMS.
    const ALL: [Self; STREAMS.len()] = [Self::Frames, Self::Smooth, Self::Audio, Self::Iq];
    fn path(self) -> &'static str {
        match self { Self::Frames => "/api/stream", Self::Smooth => "/api/stream?smooth=1", Self::Audio => "/api/audio?numbered=1", Self::Iq => "/api/iq?numbered=1" }
    }
    fn name(self) -> &'static str {
        STREAMS[self as usize]
    }
    /// What its reader takes, as the entrance counts them.
    fn takes(self) -> Takes {
        match self { Self::Frames | Self::Smooth => Takes::Sees, Self::Audio => Takes::Hears, Self::Iq => Takes::Raw }
    }
    /// Samples a second.
    fn rate(self) -> Option<u32> {
        match self { Self::Frames | Self::Smooth => None, Self::Audio => Some(48_000), Self::Iq => Some(400_000) }
    }
    fn media(self) -> &'static str {
        match self {
            Self::Frames | Self::Smooth => "text/event-stream",
            Self::Audio => "audio/L16; rate=48000; channels=2",
            Self::Iq => "application/octet-stream",
        }
    }
    /// About a second waits for a reader; one that takes nothing for several is let go.
    fn bounds(self) -> Bounds {
        match self {
            Self::Frames => Bounds { readers: 64, queue: 8, patience: 100 },
            Self::Smooth => Bounds { readers: 64, queue: 24, patience: 300 },
            Self::Audio => Bounds { readers: 48, queue: 64, patience: 640 },
            Self::Iq => Bounds { readers: 16, queue: 128, patience: 1280 },
        }
    }
}

impl Kind {
    /// Whether its items are events, which can say what is wrong.
    fn tells(self) -> bool {
        matches!(self, Self::Frames | Self::Smooth)
    }
}

/// What the operator decides.
pub struct Settings {
    /// The radio's page; the build wrote the other languages beside it.
    pub page: PathBuf,
    /// The repository's `server/`.
    pub root: PathBuf,
    /// What each radio can do: the shipped records and one's own.
    pub drivers: Arc<Drivers>,
    /// What they can receive: the shipped profiles and one's own.
    pub profiles: Arc<Profiles>,
    /// What they can read of a device: the shipped protocols and one's own.
    pub protocols: Arc<Protocols>,
    /// Sites whose pages may read this server and tune it.
    pub origins: Vec<String>,
    /// What the page takes for a guest's press where its reader has not chosen: one of [`PRESSES`].
    pub presses: Option<&'static str>,
    /// The token a tuning needs; "" for none.
    pub token: String,
    /// Whether listening needs a key, and who is here.
    pub entrance: Entrance,
    /// The SHA-256 of the admin key in hex; "" and nobody manages.
    pub admin: String,
    /// The program that prints the devices plugged in, a JSON list of their SoapySDR arguments.
    pub find: Find,
}
/// Makes the command that looks for devices. It runs once for each look, and has 20 s.
pub type Find = Box<dyn Fn() -> Command + Send + Sync>;

/// Why a request got no answer: a status and a sentence.
pub(crate) type No = (u16, String);

/// The server over many radios, without its sockets: [`Site`] gives it those.
pub struct Front {
    set: Settings,
    registry: Registry,
    supervisor: Arc<Supervisor>,
    /// Itself, for what outlives a request: a WebSocket opens streams later.
    me: Weak<Self>,
    streams: Arc<Streams>,
    /// The radios' jobs at work (runner.rs).
    jobs: Runner,
    /// What each radio said of itself last, for when it does not run.
    abouts: Mutex<BTreeMap<String, Value>>,
    /// One look for devices at a time: SoapySDR opens what it looks at.
    looking: Mutex<()>,
    /// One change at a time from the file to the processes.
    applying: Mutex<()>,
    agent: ureq::Agent,
}

/// Whether who reads at this address uses the radio: with `holds=0` they take only what it receives anyway, and no job
/// waits for them.
fn holds(whole: &str) -> bool {
    query(whole, "holds") != "0"
}

/// Whether the blocks are asked for with their heads.
fn numbered(whole: &str) -> bool {
    whole.split_once('?').is_some_and(|(_, query)| heads(query))
}

/// The streams of every radio, and what a job needs to run on one.
struct Streams {
    supervisor: Arc<Supervisor>,
    drivers: Arc<Drivers>,
    hubs: Mutex<BTreeMap<(String, Kind), Hub>>,
    agent: ureq::Agent,
}
impl Streams {
    fn hub(&self, id: &str, kind: Kind) -> Hub {
        lock(&self.hubs).entry((id.to_owned(), kind)).or_insert_with(|| {
            // it asks for the way at each start: a worker that came back has another port and secret
            let (supervisor, id, agent) = (Arc::downgrade(&self.supervisor), id.to_owned(), self.agent.clone());
            Hub::new(kind.bounds(), move |feed| {
                let way = supervisor.upgrade().and_then(|s| s.view(&id)).and_then(|v| v.way);
                if let Some(way) = way {
                    let _ = pump(&agent, &way, kind, feed); // however it ends, its readers are told by the hub
                }
            })
        }).clone()
    }
    /// The readers of these streams of a radio.
    fn readers(&self, id: &str, kinds: &[Kind]) -> usize {
        self.count(id, kinds, Hub::readers)
    }
    fn count(&self, id: &str, kinds: &[Kind], of: fn(&Hub) -> usize) -> usize {
        let hubs = lock(&self.hubs);
        kinds.iter().filter_map(|kind| hubs.get(&(id.to_owned(), *kind))).map(of).sum()
    }
}
impl Reach for Streams {
    fn view(&self, id: &str) -> Option<View> {
        self.supervisor.view(id)
    }
    fn record(&self, radio: &Radio) -> Result<Value, String> {
        self.drivers.record(&radio.driver).map_err(|why| unreadable(radio, &why))
    }
    fn readers(&self, id: &str) -> usize {
        self.count(id, &Kind::ALL, Hub::holders)
    }
    fn listeners(&self, id: &str) -> usize {
        self.readers(id, &[Kind::Audio, Kind::Iq])
    }
    fn read(&self, id: &str) -> Option<Reader> {
        self.hub(id, Kind::Frames).join()
    }
    fn tune(&self, radio: &Radio, tuning: &Value) -> Tuned {
        self.asks(radio, "/api/job", &json!({ "start": radio.start, "tuning": tuning }))
    }
    fn step(&self, radio: &Radio, step: &Value) -> Tuned {
        self.asks(radio, "/api/tune", step)
    }
}
impl Streams {
    /// What the radio's own process made of a tuning of its job.
    fn asks(&self, radio: &Radio, path: &str, tuning: &Value) -> Tuned {
        let Some(way) = self.supervisor.view(&radio.id).and_then(|v| v.way) else { return Tuned::Again("its radio is starting".into()) };
        let sent = self.agent.post(format!("{}{path}", way.base)).config().timeout_global(Some(TUNED)).build()
            .header(SECRET_HEADER, &way.secret).header("Content-Type", JSON).send(tuning.to_string());
        let said = sent.ok().and_then(|mut a| {
            let status = a.status().as_u16();
            Some((status, serde_json::from_str::<Value>(&a.body_mut().read_to_string().ok()?).ok()?))
        });
        began(said)
    }
}
/// What the answer of a radio's process to the tuning of its job means: its status and what it said, if anything.
pub fn began(said: Option<(u16, Value)>) -> Tuned {
    match said {
        Some((200, now)) => Tuned::Band(now["freq"].as_f64().unwrap_or(0.0), now["rate"].as_f64().unwrap_or(0.0), now),
        Some((409, _)) => Tuned::Since,
        Some((400, no)) => Tuned::Refused(no["error"].as_str().unwrap_or("its radio refuses the tuning").to_owned()),
        // another version of the program, replaced while the server ran: never tuned without the reset instead
        Some((404, _)) => Tuned::Refused("its radio runs another version of waveglass, which knows no jobs: restart the server".into()),
        _ => Tuned::Again("its radio does not answer: it is asked again".into()),
    }
}
fn unreadable(radio: &Radio, why: &str) -> String {
    format!("the driver of {} is not readable: {why}", radio.name)
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}
pub(crate) fn say(status: u16, body: &Value) -> Answer {
    Answer::new(status, JSON, body.to_string())
}
pub(crate) fn no((status, why): No) -> Answer {
    say(status, &json!({ "error": why }))
}
/// What a change asks of a radio's job.
#[derive(PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
enum Work {
    /// Now, whoever reads the radio.
    Start,
    Stop,
}

/// Whether two texts are one, in a time that does not say where they part.
pub(crate) fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |all, (x, y)| all | (x ^ y)) == 0
}

/// A value of the query, percent-decoded.
pub(crate) fn query(path: &str, name: &str) -> String {
    let all = path.split_once('?').map_or("", |(_, q)| q);
    let raw = all.split('&').filter_map(|p| p.split_once('=')).find(|(n, _)| *n == name).map_or("", |(_, v)| v);
    let (mut out, mut bytes) = (Vec::new(), raw.bytes());
    while let Some(b) = bytes.next() {
        out.push(match b {
            b'+' => b' ',
            b'%' => {
                let hex: Vec<u8> = bytes.by_ref().take(2).collect();
                std::str::from_utf8(&hex).ok().and_then(|h| u8::from_str_radix(h, 16).ok()).unwrap_or(b'?')
            }
            b => b,
        });
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Whether a page of `origin` is one this server served, asked at `host` (the two agree
/// for a stranger's name too, once it is pointed at this machine, and a certificate rules that out): over plain http the name must be one no stranger can point at this machine.
pub fn own_page(origin: &str, host: &str) -> bool {
    let Some((scheme, at)) = origin.split_once("://") else { return false };
    if !["http", "https"].contains(&scheme) || at.is_empty() || !at.eq_ignore_ascii_case(host) {
        return false;
    }
    let name = match at.strip_prefix('[') {
        Some(six) => six.split_once(']').map_or("..", |(n, _)| n), // ".." is no name at all
        None => at.rsplit_once(':').map_or(at, |(n, _)| n),
    }.to_ascii_lowercase();
    scheme == "https" || !name.contains(['.', ':']) || name.ends_with(".local") || name.ends_with(".ts.net") || name.parse::<IpAddr>().is_ok()
}

pub(crate) fn body(asked: &mut Asked, most: usize) -> Result<Vec<u8>, No> {
    asked.body(most).map_err(|e| match e {
        Unread::TooLarge => (413, format!("a body of at most {most} bytes")),
        Unread::Broken => (400, "the body broke off".into()),
    })
}
fn refused(why: Refused) -> No {
    let status = match why {
        Refused::Stale(_) => 409,
        Refused::Invalid(_) | Refused::Field(..) => 400,
        Refused::Unknown(_) => 404,
        Refused::Storage(_) => 500,
    };
    (status, why.to_string())
}
/// A field of a management body.
fn field<T: serde::de::DeserializeOwned>(body: &mut Map<String, Value>, name: &str) -> Result<Option<T>, Refused> {
    body.remove(name).map(|v| serde_json::from_value(v).map_err(|e| Refused::Invalid(format!("{name}: {e}")))).transpose()
}
fn nothing_else(body: &Map<String, Value>) -> Result<(), Refused> {
    body.keys().next().map_or(Ok(()), |k| Err(Refused::Invalid(format!("{k:?} is nothing a radio has here"))))
}

impl Front {
    /// The radios of the file start at once.
    pub fn new(set: Settings, registry: Registry, supervisor: Supervisor) -> Arc<Self> {
        // the radios are programs of this machine, asked with their secret: no proxy of the environment stands between
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).max_redirects(0).proxy(None).build().into();
        let supervisor = Arc::new(supervisor);
        let streams = Arc::new(Streams { supervisor: supervisor.clone(), drivers: set.drivers.clone(), hubs: Mutex::default(), agent: agent.clone() });
        let jobs = Runner::new(streams.clone(), runner::Times::default());
        let front = Arc::new_cyclic(|me| Self { me: me.clone(), set, registry, supervisor, streams, jobs, abouts: Mutex::default(), looking: Mutex::default(), applying: Mutex::default(), agent });
        if let Ok(all) = front.registry.radios() {
            front.supervisor.apply(&all.radios);
            front.jobs.apply(&all.radios, None);
        }
        front
    }

    /// The answer to a request. With `only`, this address is that one radio and manages nothing: what the
    /// program for internet guests is given.
    pub fn answer(&self, asked: &mut Asked, only: Option<&str>) -> Answer {
        let origin = asked.header("origin").to_owned();
        let named = self.set.origins.contains(&origin);
        let own = origin.is_empty() || own_page(&origin, asked.header("host"));
        // the address of one radio manages nothing, and does not tell its guests who is at the others
        let lacks: &[Needs] = if only.is_some() { &[Needs::Token, Needs::Admin] } else { &[] };
        let routed = self.set.entrance.guard(asked, own, lacks, |asked, place| self.route(asked, &origin, named, only, place));
        let mut answer = routed.unwrap_or_else(no).with("Cache-Control", "no-store");
        if !self.set.origins.is_empty() {
            answer = answer.with("Vary", "Origin");
        }
        if named { answer.with("Access-Control-Allow-Origin", &origin) } else { answer }
    }

    fn route(&self, asked: &mut Asked, origin: &str, named: bool, only: Option<&str>, place: Option<&Place>) -> Result<Answer, No> {
        let whole = asked.path.clone();
        let path = whole.split('?').next().unwrap_or_default();
        let bridge = query(&whole, "bridge");
        let own = origin.is_empty() || own_page(origin, asked.header("host"));
        // a preflight needs no key at a private server, so it asks for none: it would tell a right one from a wrong one
        let preflight = asked.method == "OPTIONS" && self.set.entrance.closed();
        if !preflight && only.is_none() && (path == "/api/radios" || path.starts_with("/api/radios/")) {
            if !own {
                return Err((403, "only this server's own page manages its radios".into()));
            }
            self.admin(asked)?;
            return self.manage(asked, path, &whole);
        }
        if !preflight && only.is_none() && asked.method != "GET" && (path == "/api/profiles" || path.starts_with("/api/profiles/")) {
            if !own {
                return Err((403, "only this server's own page manages its profiles".into()));
            }
            self.admin(asked)?;
            return self.packages(asked, path);
        }
        match (asked.method.as_str(), path) {
            ("OPTIONS", _) if !named => Err((403, "this site may not use this radio: --origins names those that may".into())),
            ("OPTIONS", _) => Ok(Answer::empty(204).with("Access-Control-Allow-Methods", "GET, POST")
                .with("Access-Control-Allow-Headers", "Authorization, Content-Type, Mcp-Protocol-Version").with("Access-Control-Max-Age", "600")),
            ("POST", "/api/tune") => {
                let sent = body(asked, TUNE_MAX)?;
                if !own && !named {
                    return Err((403, "this site may not tune this radio: --origins names those that may".into()));
                }
                self.tune(asked, &self.radio(&bridge, only)?, &sent)
            }
            // neither is held back by a browser's own rule for pages of other sites, so both ask here
            (_, "/api/ws" | "/mcp") if !own && !named => Err((403, "this site may not use this radio: --origins names those that may".into())),
            ("GET", "/api/ws") => self.socket(asked, only, place),
            ("POST", "/mcp") => self.agent(asked, &bridge),
            (_, "/mcp") => Err((405, "an agent posts its messages here, one a request".into())),
            ("GET", "/" | "/index.html") => page(&self.set.page, &query(&whole, "lang"), self.set.presses),
            ("GET", "/rhai.wasm" | "/profile.wasm") => file(&self.set.page.with_file_name(&path[1..]), "application/wasm"),
            ("GET", "/assets/maplibre-gl.js" | "/assets/maplibre-gl.css") =>
                map_asset(&self.set.page, path),
            ("GET", "/healthz") => Ok(say(200, &json!({ "ok": true }))),
            // the one address of a radio for guests does not tell them who is at the others
            ("GET", "/api/connected") if only.is_none() => self.set.entrance.connected(asked),
            // what the page offers as a type of radio; what is wrong with a file stays with who runs the server
            ("GET", "/api/drivers") if only.is_none() => {
                let mut said = json!({ "schema": "waveglass-drivers/1", "drivers": self.drivers(&self.set.drivers.all()) });
                if own && self.admin(asked).is_ok() {
                    said["broken"] = self.broken();
                }
                Ok(say(200, &said))
            }
            ("GET", "/api/bridges") => self.bridges(&bridge, only),
            ("GET", "/api/status") => self.status(&self.radio(&bridge, only)?),
            ("GET", "/api/readings") => {
                let radio = self.radio(&bridge, only)?;
                let most = match query(&whole, "limit") { all if all.is_empty() => usize::MAX, n => n.parse().map_err(|_| (400, "limit takes a whole number".to_owned()))? };
                self.jobs.readings(&radio.id, most).map(|v| say(200, &v)).ok_or_else(|| (404, format!("the radio {} has no job that keeps readings", radio.name)))
            }
            // the questions of native/survey, asked of what a radio's scan remembers
            ("GET", "/api/survey" | "/api/emissions" | "/api/changes" | "/api/explain") => {
                let radio = self.radio(&bridge, only)?;
                let given = whole.split_once('?').map_or("", |(_, q)| q).split('&').filter_map(|p| p.split_once('=')).map(|(name, _)| name).filter(|n| *n != "bridge");
                let asked = given.map(|name| (name.to_owned(), json!(query(&whole, name)))).collect();
                match self.jobs.ask(&radio.id, &path[5..], &asked) {
                    Some(Ok(told)) => Ok(say(200, &told)),
                    Some(Err(why)) => Err((400, why)),
                    None => Err((404, format!("the radio {} has no job that scans", radio.name))),
                }
            }
            ("GET", "/api/profiles") => match self.radio(&bridge, only).and_then(|r| self.ask(&r, path, None)) {
                Ok((status, said)) => Ok(Answer::new(status, JSON, said)),
                Err(_) => Ok(say(200, &self.set.profiles.read().0.shown())), // no radio runs: what the next one starts with
            },
            ("GET", "/api/protocols") => self.set.protocols.shown().map(|all| say(200, &all)).map_err(|why| (500, why)),
            // a plan is only looked at: whoever may see the radio may ask what it would do
            ("POST", "/api/plan") => {
                let sent = body(asked, TUNE_MAX)?;
                let (status, said) = self.ask(&self.radio(&bridge, only)?, path, Some(&sent))?;
                Ok(Answer::new(status, JSON, said))
            }
            ("GET", "/api/params" | "/api/plan" | "/api/spectrum" | "/readyz") => {
                let radio = self.radio(&bridge, only)?;
                if path == "/api/spectrum" && holds(&whole) {
                    self.jobs.read(&radio.id);
                }
                let (status, said) = self.ask(&radio, path, None)?;
                Ok(Answer::new(status, JSON, said))
            }
            ("GET", "/api/stream") => self.stream(&self.radio(&bridge, only), if query(&whole, "smooth") == "1" { Kind::Smooth } else { Kind::Frames }, holds(&whole), false),
            ("GET", "/api/audio") => self.stream(&self.radio(&bridge, only), Kind::Audio, true, numbered(&whole)),
            ("GET", "/api/iq") => self.stream(&self.radio(&bridge, only), Kind::Iq, true, numbered(&whole)),
            // it is listening: whoever may not hear the radio may not ask for this either
            ("GET", "/api/audio/again") => {
                let piece = Piece::asked(whole.split_once('?').map_or("", |(_, q)| q)).ok_or((400, AGAIN.into()))?;
                let (status, said) = self.ask(&self.radio(&bridge, only)?, &piece.path(), None)?;
                // a worker of somebody's own may know no such question: its refusal is no sound
                Ok(Answer::new(status, if status == 200 { sound::MEDIA } else { JSON }, said))
            }
            ("GET", "/api/recording") => self.recording(&self.radio(&bridge, only)?, &query(&whole, "seconds")),
            ("GET", _) => document(&self.set.root, &whole).unwrap_or_else(|| Err((404, "not found".into()))),
            _ => Err((404, "not found".into())),
        }
    }

    // ---- what can be received ---------------------------------------------------------------------

    /// A package of one's own put in, or taken out: every running radio tries it first, and only when none
    /// refuses is it kept and taken. A radio that starts meanwhile reads the files.
    fn packages(&self, asked: &mut Asked, path: &str) -> Result<Answer, No> {
        let id = path.strip_prefix("/api/profiles").unwrap_or_default().trim_start_matches('/').to_owned();
        let all = &self.set.profiles;
        let _turn = lock(&self.applying);
        let next = match (asked.method.as_str(), id.as_str()) {
            ("POST", "") => {
                if !asked.header("content-type").starts_with(JSON) {
                    return Err((415, "a package is sent as application/json".into()));
                }
                let sent: Value = serde_json::from_slice(&body(asked, PACKAGE_MAX)?).map_err(|e| (400, e.to_string()))?;
                all.with(sent["source"].as_str().ok_or((400, "source: the package's script".to_owned()))?, sent["accept_rules"] == true)
            }
            ("DELETE", id) if !id.is_empty() => {
                // a radio that starts with it would never start again
                if let Some(r) = self.registry.radios().map_err(refused)?.radios.iter().find(|r| r.start.get("profile").is_some_and(|p| p == id)) {
                    return Err((409, format!("{} starts with this profile: keep another tuning of it first", r.name)));
                }
                all.without(id)
            }
            _ => return Err((405, "a package is posted here, or deleted by its id".into())),
        };
        let (own, file) = match next { Ok(next) => next, Err(no) => return Ok(say(400, &profiles::told(&no))) };
        let running: Vec<Radio> = self.on(None)?.into_iter().filter(|r| self.way(r).is_ok()).collect();
        for r in &running {
            let (status, said) = self.hand(r, &own, false)?;
            if status != 200 {
                return Ok(Answer::new(status, JSON, said));
            }
        }
        all.keep(&own, &file).map_err(|e| (500, format!("the package is not kept: {e}")))?;
        let behind: Vec<&str> = running.iter().filter(|r| !self.hand(r, &own, true).is_ok_and(|(status, _)| status == 200)).map(|r| r.id.as_str()).collect();
        let mut said = all.read().0.shown();
        said["behind"] = json!(behind); // these go on with what they had until they start again
        Ok(say(200, &said))
    }
    fn hand(&self, radio: &Radio, own: &Own, commit: bool) -> Result<(u16, Vec<u8>), No> {
        self.ask(radio, "/api/profiles", Some(json!({ "authority": self.set.profiles.authority(), "own": own, "commit": commit }).to_string().as_bytes()))
    }

    // ---- the radios as the page sees them ---------------------------------------------------------

    /// The radios switched on, the default one first.
    fn on(&self, only: Option<&str>) -> Result<Vec<Radio>, No> {
        let all = self.registry.radios().map_err(refused)?.radios;
        Ok(all.into_iter().filter(|r| r.enabled && only.is_none_or(|o| o == r.id)).collect())
    }
    fn radio(&self, bridge: &str, only: Option<&str>) -> Result<Radio, No> {
        let on = self.on(only)?;
        let found = on.into_iter().find(|r| bridge.is_empty() || r.id == bridge);
        found.ok_or_else(|| (503, if bridge.is_empty() { "no radio is switched on here".into() } else { format!("no radio bridge {bridge} is known here") }))
    }
    fn way(&self, radio: &Radio) -> Result<Way, No> {
        let view = self.supervisor.view(&radio.id);
        let why = view.as_ref().and_then(|v| v.error.clone());
        view.and_then(|v| v.way).ok_or_else(|| (503, match why {
            Some(why) => format!("the radio bridge {} does not answer: {why}", radio.name),
            None => format!("the radio bridge {} does not answer", radio.name),
        }))
    }

    fn ask(&self, radio: &Radio, path: &str, sent: Option<&[u8]>) -> Result<(u16, Vec<u8>), No> {
        self.ask_at(&self.way(radio)?, radio, path, sent, ASK)
    }

    fn ask_at(&self, way: &Way, radio: &Radio, path: &str, sent: Option<&[u8]>, most: Duration) -> Result<(u16, Vec<u8>), No> {
        let url = format!("{}{path}", way.base);
        let silent = |_| (503, format!("the radio bridge {} does not answer", radio.name));
        let mut answer = match sent {
            None => self.agent.get(&url).config().timeout_global(Some(most)).build().header(SECRET_HEADER, &way.secret).call(),
            Some(b) => self.agent.post(&url).config().timeout_global(Some(most)).build().header(SECRET_HEADER, &way.secret).header("Content-Type", JSON).send(b),
        }.map_err(silent)?;
        let said = answer.body_mut().with_config().limit(ANSWER_MAX).read_to_vec().map_err(silent)?;
        Ok((answer.status().as_u16(), said))
    }

    /// The radio's last seconds as a file, passed on as they come.
    fn recording(&self, radio: &Radio, seconds: &str) -> Result<Answer, No> {
        self.jobs.read(&radio.id);
        let way = self.way(radio)?;
        let asked = self.agent.get(format!("{}{}", way.base, back(seconds))).config().timeout_recv_response(Some(ASK)).build();
        asked.header(SECRET_HEADER, &way.secret).call().map(passed).map_err(|_| (503, format!("the radio bridge {} does not answer", radio.name)))
    }

    fn driver(&self, id: &str) -> Value {
        self.set.drivers.record(id).unwrap_or_default()
    }

    /// Who a radio is: its own words, or what is known while it does not run.
    fn about(&self, radio: &Radio) -> Value {
        if let Some(mut known) = lock(&self.abouts).get(&radio.id).cloned() {
            known["name"] = json!(radio.name);
            return known;
        }
        let asked = self.ask(radio, "/api/bridges", None).ok().and_then(|(_, raw)| serde_json::from_slice::<Value>(&raw).ok());
        let label = self.driver(&radio.driver)["label"].as_str().unwrap_or(&radio.driver).to_owned();
        let mut about = json!({ "id": radio.id, "name": radio.name, "driver": radio.driver, "device": label,
            "simulated": self.set.drivers.hardware(&radio.driver) == "sim", "frame": FRAME, "tune_needs_token": !self.set.token.is_empty() });
        if let Some(said) = asked.as_ref().and_then(|a| a["bridges"].get(0)) {
            for key in ["device", "simulated", "frame"] {
                about[key] = said[key].clone();
            }
            lock(&self.abouts).insert(radio.id.clone(), about.clone());
        }
        about
    }

    fn bridges(&self, bridge: &str, only: Option<&str>) -> Result<Answer, No> {
        let on = self.on(only)?;
        let first = on.first().map(|r| r.id.clone()).unwrap_or_default();
        let chosen = if bridge.is_empty() { first.as_str() } else { bridge };
        let source = if on.len() > 1 { "config" } else { "self" };
        let all: Vec<Value> = on.iter().map(|r| {
            let up = self.supervisor.view(&r.id).is_some_and(|v| v.process == Process::Up);
            let mut b = self.about(r);
            b["source"] = json!(source);
            b["online"] = json!(up);
            b["last_seen_s"] = if up { json!(0.0) } else { Value::Null };
            b["default"] = json!(r.id == first);
            b["chosen"] = json!(r.id == chosen);
            if let Some(job) = self.jobs.shown(r) {
                b["job"] = job;
            }
            b
        }).collect();
        Ok(say(200, &json!({ "schema": "waveglass-bridges/1", "speaks": ["websocket", "mcp"], "now": runner::unix(), "bridges": all })))
    }

    /// The radio's own status with this server's readers: the radio sees one of each kind.
    fn status(&self, radio: &Radio) -> Result<Answer, No> {
        let (status, raw) = self.ask(radio, "/api/status", None)?;
        let mut said: Value = serde_json::from_slice(&raw).map_err(|e| (503, format!("the radio bridge {} said no status: {e}", radio.name)))?;
        if status == 200 {
            for (key, kinds) in [("viewers", &[Kind::Frames, Kind::Smooth][..]), ("listeners", &[Kind::Audio]), ("iq_listeners", &[Kind::Iq])] {
                said["radio"][key] = json!(self.streams.readers(&radio.id, kinds));
            }
            // a job is one of the viewers: without this nobody could tell that the radio is free
            said["radio"]["job_viewers"] = json!(self.jobs.readers(&radio.id).min(self.streams.readers(&radio.id, &[Kind::Frames])));
            if let Some(job) = self.jobs.shown(radio) {
                said["job"] = job;
            }
            said["now"] = json!(runner::unix());
            said["tune_needs_token"] = json!(!self.set.token.is_empty());
        } // untested: a radio that runs refuses its status to nobody
        Ok(say(status, &said))
    }

    fn tune(&self, asked: &Asked, radio: &Radio, sent: &[u8]) -> Result<Answer, No> {
        let admin = self.admin(asked).is_ok();
        if !admin {
            self.set.entrance.tunes(asked)?;
        }
        if !self.set.token.is_empty() && !admin && !same(asked.header("authorization"), &format!("Bearer {}", self.set.token)) {
            return Err((401, "tuning needs the bearer token".into()));
        }
        let mut update: Value = serde_json::from_slice(if sent.is_empty() { b"{}" } else { sent }).map_err(|e| (400, e.to_string()))?;
        let mut word = |name: &str| update.as_object_mut().and_then(|u| u.remove(name)).filter(|v| *v != json!(false));
        let (take, give, judged) = (word("take"), word("give"), word(JUDGED));
        if give.is_some() {
            if give != Some(json!(true)) || take.is_some() || update != json!({}) {
                return Err((400, "give takes true, and nothing beside it".into()));
            }
            self.jobs.give(&radio.id);
            let (status, said) = self.ask(radio, "/api/params", None)?;
            return Ok(Answer::new(status, JSON, said));
        }
        let by = match &take {
            None => None,
            Some(Value::Bool(_)) => Some("program"),
            Some(who) => Some(runner::HOLDERS.into_iter().find(|h| who == h).ok_or_else(|| (400, format!("take is true, or who takes the radio: {}", runner::HOLDERS.join(", "))))?),
        };
        let way = self.way(radio)?; // one run of the radio: another one may have other switches, and does not answer here
        // who may power the antenna needs no answer, unless the radio has a job
        let powers = (judged.is_some() || (may_switch(&update) && (!admin || radio.job.is_some()))) && match self.switches(&way, radio) {
            Ok(said) => {
                judged.map_or(Ok(()), |on| still(&on, &said)).map_err(|why| (409, why))?;
                update = Gate::Many { admin }.judge(&said, &update).map_err(|held| held.answer(401, |label| format!("{label}: only with the admin key, it can damage what is connected")))?;
                powering(&said, &update).map_or(true, |its| !its.is_empty()) // and what nobody can tell is taken for a voltage
            }
            Err(no) if !admin || judged.is_some() => return Err(no),
            Err(_) => true,
        };
        let body = update.to_string();
        let sent = self.jobs.tuned(&radio.id, &update, powers, by, || {
            let said = self.ask_at(&way, radio, "/api/tune", Some(body.as_bytes()), ASK);
            (matches!(said, Ok((200, _))), said)
        });
        let (status, said) = match sent {
            Ok(said) => said?,
            Err(job) => return Ok(say(409, &json!({ "job": job, "error": format!("this radio works for its job {job}: take it over first, with take") }))),
        };
        Ok(Answer::new(status, JSON, said))
    }
    /// What the switches and settings of the radio that runs do, as it says itself.
    fn switches(&self, way: &Way, radio: &Radio) -> Result<Value, No> {
        let (_, raw) = self.ask_at(way, radio, "/api/switches", None, SWITCHES)
            .map_err(|_| (503, format!("the radio {} did not say what its switches do, so nothing was changed", radio.name)))?;
        Ok(serde_json::from_slice(&raw).unwrap_or_default())
    }
    /// Whether a radio's job may be kept: what its driver says of its switches is read now, and again when it runs.
    fn may(&self, radio: &Radio) -> Result<(), Refused> {
        let Some(job) = &radio.job else { return Ok(()) };
        let holds = self.streams.record(radio).map_err(jobs::Wrong::from).and_then(|record| {
            jobs::guard(job, &record)?;
            jobs::fits(job, &radio.start, &record, &self.set.profiles.read().0)
        });
        holds.map_err(|jobs::Wrong { field, why }| Refused::Field(field, format!("radio {}: {why}", radio.id)))
    }

    /// Whether this server has a driver for a radio that is new or is given another one: `was` is the one it had. One
    /// that stays is not asked about, so a radio whose own driver is gone can still be renamed or switched off.
    fn driven(&self, radio: &Radio, was: Option<&str>) -> Result<(), Refused> {
        if was == Some(&*radio.driver) {
            return Ok(());
        }
        self.set.drivers.drives(&radio.driver).map_err(|why| Refused::Invalid(format!("radio {}: {why}", radio.id)))
    }

    /// Takes out of what a radio is kept with whatever may put a voltage on the antenna, by this driver of it or by another
    /// one it is given later: from its start every switch that powers the antenna and every name the driver does not have,
    /// and from what opens its device all that does not tell it from another. `known` stays: this server was told it before,
    /// of the same driver.
    fn unpower(&self, radio: &mut Radio, known: &BTreeMap<String, String>) {
        radio.device.retain(|k, v| TELLS.contains(&k.as_str()) || known.get(k) == Some(v));
        let Ok(record) = self.set.drivers.record(&radio.driver) else {
            radio.start.clear(); // which of it is such a switch, nobody can say
            return;
        };
        radio.start.remove("settings"); // what a radio describes itself stands in no record
        let has = |list: &str, id: &str| record[list].as_array().into_iter().flatten().find(|x| x["id"] == *id);
        let stays = |id: &str| has("switches", id).is_some_and(|s| s["powers_antenna"] != true);
        if let Some(Value::Object(switches)) = radio.start.get_mut("switches") {
            switches.retain(|id, _| stays(id));
        }
        // by itself a name is the tuning's own word, also beside a switch called so, or a switch or gain of this driver. Any
        // other is a setting that a radio describes, or may be one of the next driver's
        radio.start.retain(|id, _| own_word(id) || stays(id) || (SHORT.contains(&id.as_str()) && has("switches", id).is_none() && has("gains", id).is_some()));
    }

    // ---- streams ----------------------------------------------------------------------------------

    fn stream(&self, radio: &Result<Radio, No>, kind: Kind, holds: bool, numbered: bool) -> Result<Answer, No> {
        match radio.clone().and_then(|r| self.join(&r, kind, holds)) {
            Ok(reader) => Ok(Answer::flow(if numbered { sound::MEDIA } else { kind.media() }, move |out| flow(&reader, kind, numbered, QUIET, out)).with("X-Accel-Buffering", "no")),
            // an EventSource gives up on any other answer than a stream: told in one, it asks again
            Err((_, why)) if kind.tells() => Ok(Answer::new(200, kind.media(), said(&why))),
            Err(why) => Err(why),
        }
    }

    /// Several streams on one connection (ws.rs).
    fn socket(&self, asked: &Asked, only: Option<&str>, place: Option<&Place>) -> Result<Answer, No> {
        let key = asked.header("sec-websocket-key");
        if !asked.header("upgrade").eq_ignore_ascii_case("websocket") || asked.header("sec-websocket-version") != "13" || key.is_empty() {
            return Err((400, "this address speaks WebSocket, version 13".into()));
        }
        let (me, only, place) = (self.me.clone(), only.map(str::to_owned), place.cloned());
        let open = move |bridge: &str, stream: &str| {
            let kind = Kind::ALL.into_iter().find(|k| k.name() == stream).ok_or_else(|| format!("no stream {stream:?}: frames, smooth, audio or iq"))?;
            let front = me.upgrade().ok_or("the server ends")?;
            let radio = front.radio(bridge, only.as_deref()).map_err(|(_, why)| why)?;
            let reader = front.join(&radio, kind, true).map_err(|(_, why)| why)?;
            Ok(Opened { reader, bridge: radio.id, rate: kind.rate(), held: place.as_ref().map(|p| p.hold(Some(kind.takes()))) })
        };
        let answer = Answer::talk("websocket", move |stream, rest| speak(stream, rest, &open, QUIET)).with("Sec-WebSocket-Accept", &accept(key));
        let offered = asked.header("sec-websocket-protocol").split(',').any(|p| p.trim() == PROTOCOL);
        Ok(if offered { answer.with("Sec-WebSocket-Protocol", PROTOCOL) } else { answer })
    }

    /// One message of an agent (MCP's Streamable HTTP, without sessions): the tools of `waveglass mcp` over
    /// this very server, with the asker's own token and nothing more.
    fn agent(&self, asked: &mut Asked, bridge: &str) -> Result<Answer, No> {
        let version = asked.header("mcp-protocol-version");
        if !version.is_empty() && !mcp::VERSIONS.contains(&version) {
            return Err((400, format!("this server speaks MCP {}", mcp::VERSIONS.join(", "))));
        }
        if !asked.header("content-type").starts_with(JSON) {
            return Err((415, "a message is application/json".into()));
        }
        let token = asked.header("authorization").strip_prefix("Bearer ").unwrap_or_default().to_owned();
        let here = asked.here().map_err(|e| (500, e.to_string()))?;
        let Ok(msg @ Value::Object(_)) = serde_json::from_slice(&body(asked, TUNE_MAX)?) else {
            return Ok(say(400, &json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "one JSON-RPC message a request" } })));
        };
        // where listening needs a key the tools show the asker's own, which has just opened the entrance
        let api = mcp::Api::new(&format!("http://{here}"), &token, bridge).listening(if self.set.entrance.closed() { &token } else { "" }).direct();
        Ok(mcp::handle(&api, &msg).map_or_else(|| Answer::empty(202), |said| say(200, &said)))
    }

    /// A reader of a radio's stream, who uses the radio or takes only what it receives anyway.
    fn join(&self, radio: &Radio, kind: Kind, holds: bool) -> Result<Reader, No> {
        self.way(radio)?;
        let hub = self.streams.hub(&radio.id, kind);
        let reader = if holds { hub.join() } else { hub.join_passing() };
        reader.ok_or_else(|| (503, format!("{} has as many readers as it takes", radio.name)))
    }

    // ---- management -------------------------------------------------------------------------------

    fn admin(&self, asked: &Asked) -> Result<(), No> {
        let key = asked.header("authorization").strip_prefix("Bearer ").unwrap_or("");
        if !key.is_empty() && !self.set.admin.is_empty() && same(&digest(key), &self.set.admin) { Ok(()) } else { Err(unmanaged(&self.set.admin)) }
    }

    fn manage(&self, asked: &mut Asked, path: &str, whole: &str) -> Result<Answer, No> {
        let id = path.strip_prefix("/api/radios").unwrap_or_default().trim_start_matches('/').to_owned();
        let method = asked.method.clone();
        if method == "GET" && id.is_empty() {
            return Ok(self.listed(&self.registry.radios().map_err(refused)?));
        }
        if method == "GET" && id == "found" {
            return self.found();
        }
        let none = || Err((405, "GET, POST or PUT /api/radios, PATCH or DELETE /api/radios/<id>".into()));
        if needs(&method, path).is_none() {
            return none();
        }
        let mut sent = Map::new();
        if method != "DELETE" {
            // a page of another site cannot send this type without asking first
            if !asked.header("content-type").starts_with(JSON) {
                return Err((415, "a change is application/json".into()));
            }
            sent = serde_json::from_slice(&body(asked, RADIOS_BODY_MAX)?).map_err(|e| (400, format!("a change is a JSON object: {e}")))?;
        }
        let revision = |sent: &mut Map<String, Value>| field::<u64>(sent, "revision").and_then(|r| r.ok_or_else(|| Refused::Invalid("revision: the one this change was made from".into())));
        let mut started = false;
        // the processes follow the file in the order of its revisions
        let _turn = lock(&self.applying);
        let now = match (method.as_str(), id.as_str()) {
            ("POST", "") => self.registry.change(Base::Nothing, |all| {
                sent.remove("revision");
                let new: Radio = serde_json::from_value(Value::Object(sent)).map_err(|e| Refused::Invalid(e.to_string()))?;
                self.driven(&new, None)?;
                self.may(&new)?;
                all.radios.push(new);
                Ok(())
            }),
            ("PUT", "") => revision(&mut sent).and_then(|at| self.registry.change(Base::All(at), |all| {
                sent.remove("schema");
                let mut next: Vec<Radio> = field(&mut sent, "radios")?.ok_or_else(|| Refused::Invalid("radios: the radios to be".into()))?;
                // a file from elsewhere starts nothing here and puts no voltage on an antenna
                for r in &mut next {
                    let was = all.find(&r.id).ok();
                    r.enabled &= was.is_some();
                    // what was meant for one hardware is nothing known of another
                    self.unpower(r, was.filter(|was| was.driver == r.driver).map_or(&BTreeMap::new(), |was| &was.device));
                    self.driven(r, was.map(|was| &*was.driver))?;
                    self.may(r)?;
                    if r.job.is_none() {
                        r.lost = was.and_then(|was| was.lost.clone()); // an export does not say it
                    }
                    let had = was.and_then(|was| was.job.as_ref());
                    if let Some(job) = r.job.as_mut().filter(|job| !had.is_some_and(|h| h.wanted() && h.same(job))) {
                        job.on = Some(false);
                    }
                }
                all.radios = next;
                nothing_else(&sent)
            })),
            ("PATCH", id) if !id.is_empty() => revision(&mut sent).and_then(|at| self.registry.change(Base::One(id, at), |all| {
                let r = all.find_mut(id)?;
                let was = (r.driver.clone(), r.job.clone());
                if let Some(v) = field(&mut sent, "name")? { r.name = v }
                if let Some(v) = field(&mut sent, "driver")? { r.driver = v }
                if r.driver != was.0 { // what was meant for the other hardware; what this change says itself comes after
                    self.unpower(r, &BTreeMap::new());
                }
                if let Some(v) = field(&mut sent, "device")? { r.device = v }
                if let Some(v) = field(&mut sent, "enabled")? { r.enabled = v }
                if let Some(v) = field(&mut sent, "start")? { r.start = v }
                if let Some(v) = field::<Option<Job>>(&mut sent, "job")? { (r.job, r.lost) = (v, None) }
                if let Some(work) = field::<Work>(&mut sent, "work")? {
                    let job = r.job.as_mut().ok_or_else(|| Refused::Invalid(format!("radio {}: it has no job", r.id)))?;
                    started = work == Work::Start;
                    if started != job.wanted() {
                        job.on = (!started).then_some(false);
                    }
                }
                self.driven(r, Some(&was.0))?;
                if was != (r.driver.clone(), r.job.clone()) {
                    self.may(r)?;
                }
                nothing_else(&sent)
            })),
            ("DELETE", id) if !id.is_empty() => {
                let at = query(whole, "revision").parse().map_err(|_| (400, "?revision=: the one this change was made from".to_owned()))?;
                self.registry.change(Base::One(id, at), |all| { all.radios.retain(|r| r.id != id); Ok(()) })
            }
            _ => return none(), // untested: each way of `WAYS` has its arm above
        };
        let now = match now {
            // which field of a job is wrong, for a form to say it there
            Err(Refused::Field(field, why)) => return Ok(say(400, &json!({ "error": why, "field": field }))),
            other => other.map_err(refused)?,
        };
        self.supervisor.apply(&now.radios);
        self.jobs.apply(&now.radios, started.then_some(id.as_str()));
        lock(&self.abouts).clear();
        lock(&self.streams.hubs).retain(|(id, _), _| now.radios.iter().any(|r| r.id == *id));
        Ok(self.listed(&now))
    }

    /// The radios as configured, each with how it fares. No secret is in it.
    fn listed(&self, all: &Radios) -> Answer {
        let radios: Vec<Value> = all.radios.iter().map(|r| {
            let mut v = json!(r);
            // between a change and its being given to the supervisor a radio is on the list and has no process yet
            let view = self.supervisor.view(&r.id).unwrap_or_else(View::off);
            v["state"] = json!({ "process": seen(r.enabled, view.process), "device": view.device, "error": view.error, "starts": view.starts });
            if let Some(job) = self.jobs.told(&r.id).or_else(|| r.lost.as_ref().map(|l| runner::lost(r, &l.why))) {
                v["state"]["job"] = job;
            }
            v
        }).collect();
        say(200, &json!({ "schema": all.schema, "revision": all.revision, "radios": radios, "drivers": self.drivers(&self.set.drivers.ids()), "broken": self.broken() }))
    }

    /// What each driver takes, for who fills in a radio: the records without what only the radio needs. Of
    /// `match` the name of the hardware alone: the rest may be a serial number.
    fn drivers(&self, ids: &[String]) -> Value {
        const TOLD: [&str; 12] = ["kind", "label", "about", "tested", "note", "browser", "rates", "default_rate", "freq", "gains", "switches", "dc_spike"];
        ids.iter().filter_map(|id| {
            let record = self.set.drivers.record(id).ok()?;
            let mut told: Map<_, _> = TOLD.iter().filter(|k| !record[**k].is_null()).map(|k| ((*k).to_owned(), record[*k].clone())).collect();
            if record["match"].is_object() {
                told.insert("match".into(), json!({ "driver": record["match"]["driver"] }));
            }
            Some((id.clone(), Value::Object(told)))
        }).collect::<Map<_, _>>().into()
    }
    /// The drivers of one's own that make no record, each with what is wrong and where.
    fn broken(&self) -> Value {
        self.set.drivers.ids().into_iter().filter_map(|id| Some((id.clone(), json!(self.set.drivers.record(&id).err()?)))).collect::<Map<_, _>>().into()
    }

    /// The devices plugged in that a driver knows, each with the radio that is configured for it.
    fn found(&self) -> Result<Answer, No> {
        let _turn = lock(&self.looking);
        let mut child = (self.set.find)().stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()
            .map_err(|e| (503, format!("the look for devices does not start: {e}")))?;
        let mut out = child.stdout.take().expect("piped");
        let (tell, said) = channel();
        std::thread::spawn(move || {
            let mut text = String::new();
            let _ = out.read_to_string(&mut text);
            let _ = tell.send(text);
        });
        let text = said.recv_timeout(LOOK).unwrap_or_default();
        let _ = child.kill(); // it has answered, or never will
        let _ = child.wait();
        let line = text.lines().last().unwrap_or_default(); // a driver may print above it
        let mut all: Vec<Value> = serde_json::from_str(line).map_err(|_| (503, "the look for devices found no answer: is SoapySDR installed on this machine?".to_owned()))?;
        let radios = self.registry.radios().map_err(refused)?.radios;
        all.retain(|d| d["driver"].as_str().is_some_and(|h| self.set.drivers.of(h).is_some()));
        for d in &mut all {
            let its = |r: &&Radio| d["driver"] == self.set.drivers.hardware(&r.driver).as_str() && r.device.get("serial").is_none_or(|s| d["serial"] == s.as_str());
            let radio = radios.iter().find(its).map(|r| r.id.clone());
            d["driver"] = json!(self.set.drivers.of(d["driver"].as_str().unwrap_or_default()));
            d["radio"] = json!(radio);
        }
        Ok(say(200, &json!({ "devices": all })))
    }
}

/// The page in a language: dist/<lang>/app/index.html beside dist/app/index.html, where the build wrote it;
/// any other language, or none, is the page itself. What the operator chose for the presses of a guest stands in it.
pub(crate) fn page(page: &Path, lang: &str, presses: Option<&str>) -> Result<Answer, No> {
    let other = (lang.len() == 2 && lang.bytes().all(|b| b.is_ascii_lowercase())).then(|| {
        let (name, app) = (page.file_name()?, page.parent()?);
        Some(app.parent()?.join(lang).join(app.file_name()?).join(name))
    }).flatten().filter(|p| p.is_file());
    let at = other.as_deref().unwrap_or(page);
    let kind = "text/html; charset=utf-8";
    let Some(presses) = presses else { return file(at, kind) };
    let text = std::fs::read_to_string(at).map_err(|_| (404, "not found".to_owned()))?;
    Ok(Answer::new(200, kind, text.replacen(PROGRAM, &PROGRAM.replace("{}", &json!({ "guest_presses": presses }).to_string()), 1)))
}
/// Where src/index.html leaves room for what the program that serves it says.
pub const PROGRAM: &str = r#"<script id="program-spec" type="application/json" translate="no">{}</script>"#;
/// A button that a guest presses on a device shared from the page is pressed at once, or its owner confirms each one
/// (ADR 0019). Nothing the server does depends on it: the page of the device's owner reads it, and decides.
pub const PRESSES: [&str; 2] = ["at-once", "confirm"];
/// The one of [`PRESSES`] that a setting names; None where nothing is set. Any other word is refused, for it may have meant "confirm".
pub fn guest_presses(said: &str) -> Result<Option<&'static str>, String> {
    if said.is_empty() {
        return Ok(None);
    }
    PRESSES.into_iter().find(|p| *p == said).map(Some).ok_or_else(|| format!("WAVEGLASS_GUEST_PRESSES: {said} is neither at-once nor confirm"))
}
/// Only the two map files built beside app/. Never join a request path to the filesystem.
pub(crate) fn map_asset(page: &Path, path: &str) -> Result<Answer, No> {
    let dist = page.parent().and_then(Path::parent).ok_or((404, "not found".into()))?;
    if path.ends_with(".css") {
        file(&dist.join("assets/maplibre-gl.css"), "text/css")
    } else {
        file(&dist.join("assets/maplibre-gl.js"), "text/javascript")
    }
}

/// What a server answers from its own files, whatever its radio; None for any other path. `whole` has the query.
pub(crate) fn document(root: &Path, whole: &str) -> Option<Result<Answer, No>> {
    let path = whole.split('?').next().unwrap_or_default();
    if path == "/api/module" {
        return Some(modules::told(query(whole, "mhz").parse().unwrap_or(f64::NAN)).map(|m| say(200, &m)).map_err(|why| (400, why)));
    }
    DOCUMENTS.iter().find(|(p, _)| *p == path).map(|(_, name)| file(&root.join("server").join(name), JSON))
}
pub(crate) fn file(path: &Path, kind: &str) -> Result<Answer, No> {
    std::fs::read(path).map(|raw| Answer::new(200, kind, raw)).map_err(|_| (404, "not found".into()))
}

/// How a process looks to who switched it: its owner may not have come to the last order yet.
fn seen(enabled: bool, process: Process) -> Value {
    match (enabled, process) {
        (false, p) if p != Process::Off => json!("stopping"),
        (true, Process::Off) => json!("starting"),
        (_, p) => json!(p),
    }
}

/// The event that says why no frames come.
pub(crate) fn said(why: &str) -> String {
    format!("data: {}\n\n", json!({ "schema": FRAME, "error": why }))
}

/// A hub's items to one reader, until either leaves. Sound and IQ go without their heads to who did not ask for them.
fn flow(reader: &Reader, kind: Kind, numbered: bool, quiet: Duration, out: &mut dyn Write) -> io::Result<()> {
    let mut any = false;
    loop {
        match reader.next(quiet) {
            Next::Item { item, .. } => {
                any = true;
                out.write_all(if numbered || kind.tells() { &item } else { sound::bare(&item) })?;
            }
            Next::Quiet => match kind {
                Kind::Frames | Kind::Smooth => out.write_all(b": keepalive\n\n")?,
                _ if numbered => out.write_all(&Head::default().bytes())?,
                Kind::Audio => out.write_all(&[0; 200])?,
                Kind::Iq => {} // zeros would be demodulated as signal
            },
            Next::Over if !any && kind.tells() => return out.write_all(said("the radio stopped before its first frame").as_bytes()),
            Next::Over => return Ok(()),
        }
    }
}

/// A worker's stream into its hub, while anybody reads.
fn pump(agent: &ureq::Agent, way: &Way, kind: Kind, feed: &Feed) -> Result<(), Box<dyn std::error::Error>> {
    let answer = agent.get(format!("{}{}", way.base, kind.path())).config().timeout_recv_response(Some(ASK)).build()
        .header(SECRET_HEADER, &way.secret).call()?;
    if answer.status() != 200 {
        return Ok(());
    }
    let media = answer.headers().get("content-type").and_then(|m| m.to_str().ok()).unwrap_or_default().to_owned();
    let mut from = BufReader::with_capacity(1 << 16, answer.into_body().into_reader());
    if kind.tells() {
        let mut line = Vec::new();
        while from.by_ref().take(ANSWER_MAX).read_until(b'\n', &mut line)? > 0 && line.ends_with(b"\n") {
            let stays = if line.starts_with(b"data: ") {
                line.push(b'\n');
                feed.put(line.as_slice())
            } else {
                feed.wanted()
            };
            if !stays {
                break;
            }
            line.clear();
        }
        return Ok(());
    }
    // a worker of somebody's own may send the samples alone: then they are numbered here, and nobody knows what it lost
    let (mut part, mut blocks) = ([0; 1 << 14], Parser::new(&media, 48_000));
    loop {
        let n = from.read(&mut part)?;
        // a head without samples only says that the radio is there
        let whole = blocks.push(&part[..n], 0).ok_or("no numbered sound")?;
        if n == 0 || !whole.into_iter().all(|block| block.len() == sound::HEAD || feed.put(block)) || !feed.wanted() {
            return Ok(());
        }
    }
}

/// A server at its addresses, as its settings say.
pub struct Site {
    front: Arc<Front>,
    /// Each address, and the one radio it is.
    servers: Vec<(Server, Option<String>)>,
}
impl Site {
    /// Every address is taken before the first radio starts: a second server there would fight over the devices.
    pub fn open(env: &dyn Fn(&str) -> String, state: &Path, root: PathBuf) -> Result<Self, String> {
        let or = |name: &str, other: &str| Some(env(name)).filter(|v| !v.is_empty()).unwrap_or_else(|| other.to_owned());
        let words = |name: &str| env(name).split(',').map(str::trim).filter(|w| !w.is_empty()).map(str::to_owned).collect::<Vec<_>>();
        if !root.join("server/openapi.json").is_file() {
            return Err(format!("no waveglass in {:?}: WAVEGLASS_ROOT names its folder", root.display().to_string()));
        }
        let presses = guest_presses(&env("WAVEGLASS_GUEST_PRESSES"))?;
        std::fs::create_dir_all(state).map_err(|e| format!("{}: {e}", state.display()))?;
        let entrance = Entrance::open(&env("WAVEGLASS_LISTEN"), state, &env("WAVEGLASS_TOKEN"), &env("WAVEGLASS_CALLERS"))?;
        let mut ways: Vec<(String, Option<String>)> = or("WAVEGLASS_ADDR", "127.0.0.1").split(',').map(str::trim)
            .map(|a| if a.contains(':') { format!("[{a}]") } else { a.into() })
            .map(|a| (format!("{a}:{}", or("WAVEGLASS_PORT", "8073")), None)).collect();
        for one in words("WAVEGLASS_ONLY") {
            let (id, addr) = one.split_once('=').ok_or("WAVEGLASS_ONLY is <id>=<address>:<port>")?;
            ways.push((addr.into(), Some(id.into())));
        }
        let servers = ways.into_iter().map(|(addr, only)| Server::bind(&addr).map(|s| (s, only)).map_err(|e| format!("{addr}: {e}"))).collect::<Result<_, _>>()?;
        // first of all: a job of the file may name a protocol of one's own
        let protocols = Arc::new(Protocols::new(root.clone(), state.join("protocols")));
        let known = protocols.read()?;
        known.left_out.iter().for_each(|why| crate::complain!("waveglass: a protocol is left out: {why}"));
        jobs::decode::install(known.records);
        let radios = Registry::open(state.join("radios.json"));
        if let Err(why) = radios.radios() {
            crate::complain!("waveglass: {why}"); // it serves, and says so to who asks for a radio
        }
        let admin = std::fs::read_to_string(state.join("admin.sha256")).unwrap_or_default().trim().to_owned();
        let page = or("WAVEGLASS_PAGE", &root.join("dist/app/index.html").display().to_string()).into();
        let program: PathBuf = or("WAVEGLASS_WORKER", &std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default()).into();
        let drivers = Arc::new(Drivers::new(root.join("drivers"), state.join("drivers")));
        let profiles = Arc::new(Profiles::open(state.join("profiles")).map_err(|e| format!("{}: {e}", state.join("profiles").display()))?);
        profiles.read().1.iter().for_each(|r| crate::complain!("waveglass: a profile is left out: {}", r.message));
        let set = Settings { page, root: root.clone(), drivers: drivers.clone(), profiles: profiles.clone(), protocols: protocols.clone(), origins: words("WAVEGLASS_ORIGINS"), presses, token: env("WAVEGLASS_TOKEN"), entrance, admin, find: find(program.clone()) };
        let supervisor = supervised(Default::default(), root, program, drivers, profiles, protocols);
        Ok(Self { front: Front::new(set, radios, supervisor), servers })
    }
    /// Each address it listens on, with the id of the one radio it is there, or the words "every radio".
    pub fn ways(&self) -> impl Iterator<Item = (SocketAddr, &str)> {
        self.servers.iter().map(|(s, only)| (s.addr(), only.as_deref().unwrap_or("every radio")))
    }
    /// Answers at every address until `stop`.
    pub fn run(&self) {
        std::thread::scope(|all| for (server, only) in &self.servers {
            let (front, only) = (self.front.clone(), only.clone());
            all.spawn(move || server.serve(&[], move |asked| front.answer(asked, only.as_deref())));
        });
    }
    /// Ends [`Site::run`]: no further request is taken. Streams that are open go on until their reader leaves.
    pub fn stop(&self) {
        self.servers.iter().for_each(|(s, _)| s.stop());
    }
}

/// A process of this server's own is not told what the server was told for itself, its keys before all.
fn untold(c: &mut Command) {
    for own in ["TOKEN", "LISTEN", "LISTEN_KEY", "ADMIN_KEY", "REMOTE_KEY", "REMOTE_SECRET", "RELAY_KEY", "RELAY_TOKEN", "GATE_SECRET", "DISCOVERY", "BRIDGES", "ORIGINS", "PAGE"] {
        c.env_remove(format!("WAVEGLASS_{own}"));
    }
}

/// The look for devices, by the program that is a radio too.
pub fn find(program: PathBuf) -> Find {
    Box::new(move || {
        let mut c = Command::new(&program);
        c.arg("find");
        untold(&mut c);
        c
    })
}

/// The supervisor of radios that open what their drivers say.
pub fn supervised(times: Times, root: PathBuf, program: PathBuf, drivers: Arc<Drivers>, profiles: Arc<Profiles>, protocols: Arc<Protocols>) -> Supervisor {
    let of = drivers.clone();
    Supervisor::with(times, move |r| of.hardware(&r.driver), worker(root, program, drivers, profiles, protocols))
}

/// A radio as a process: worker.rs, or another program that takes the same words. What the server was told
/// for itself it is not told: it asks nobody for a token and announces itself to nobody.
pub fn worker(root: PathBuf, program: PathBuf, drivers: Arc<Drivers>, profiles: Arc<Profiles>, protocols: Arc<Protocols>) -> impl Fn(&Radio) -> Result<Command, String> + Send + Sync + 'static {
    move |radio| {
        let record = drivers.record(&radio.driver)?;
        jobs::decode::install(protocols.read()?.records); // the radio reads them as it starts
        let mut c = Command::new(&program);
        c.args(["worker", &radio.id, &Drivers::arguments(&record, radio)])
            .env("WAVEGLASS_ROOT", &root).env("WAVEGLASS_STATION", &radio.name).env(crate::worker::RECORD_ENV, record.to_string())
            .env(profiles::DIR_ENV, profiles.dir()).env(profiles::AUTHORITY_ENV, profiles.authority()).env(protocols::DIR_ENV, protocols.dir())
            .env(crate::crystals::DIR_ENV, profiles.dir().with_file_name("crystals"));
        untold(&mut c);
        Ok(c)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Bytes for a reader, and word of each write.
    struct Told(Vec<u8>, std::sync::mpsc::Sender<()>);
    impl Write for Told {
        fn write(&mut self, b: &[u8]) -> io::Result<usize> {
            self.0.extend_from_slice(b);
            let _ = self.1.send(());
            Ok(b.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    /// What a reader of a radio that says nothing gets, then its end: the radio stops when the reader had its
    /// first word, however slow the machine is, or after a second when it gets none.
    fn silent(kind: Kind, numbered: bool) -> Vec<u8> {
        let (tell, told) = std::sync::mpsc::channel();
        let told = Mutex::new(told);
        let hub = Hub::new(kind.bounds(), move |_| {
            let _ = told.lock().unwrap().recv_timeout(Duration::from_secs(1));
        });
        let mut out = Told(Vec::new(), tell);
        flow(&hub.join().unwrap(), kind, numbered, Duration::from_millis(600), &mut out).unwrap();
        out.flush().unwrap();
        out.0
    }

    #[test]
    fn a_silent_radio_keeps_its_readers_and_no_iq_is_made_up() {
        assert_eq!(silent(Kind::Frames, false), [b": keepalive\n\n", said("the radio stopped before its first frame").as_bytes()].concat());
        assert_eq!((silent(Kind::Audio, false), silent(Kind::Audio, true), silent(Kind::Iq, false)), (vec![0; 200], vec![0; sound::HEAD], vec![]));
    }

    #[test]
    fn a_worker_that_refuses_a_stream_ends_it() {
        let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
        let (at, serves) = (server.addr(), server.clone());
        std::thread::spawn(move || serves.serve(&[], |_| (503, None)));
        let way = Way { base: format!("http://{at}"), secret: String::new() };
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).build().into();
        let hub = Hub::new(Kind::Iq.bounds(), move |feed| assert!(pump(&agent, &way, Kind::Iq, feed).is_ok()));
        assert_eq!(hub.join().unwrap().next(Duration::from_secs(5)), Next::Over);
        server.stop();
    }

    #[test]
    fn a_worker_that_sends_the_samples_alone_is_heard_too() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let way = Way { base: format!("http://{}", listener.local_addr().unwrap()), secret: String::new() };
        std::thread::spawn(move || {
            let mut to = listener.accept().unwrap().0;
            assert!(to.read(&mut [0; 4096]).unwrap() > 0);
            to.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: audio/L16; rate=48000; channels=2\r\nConnection: close\r\n\r\nleftmore+").unwrap();
        });
        let agent: ureq::Agent = ureq::Agent::config_builder().build().into();
        let hub = Hub::new(Kind::Audio.bounds(), move |feed| assert!(pump(&agent, &way, Kind::Audio, feed).is_ok()));
        let Next::Item { item, .. } = hub.join().unwrap().next(Duration::from_secs(5)) else { panic!("no sound") };
        let (head, samples) = sound::split(&item).unwrap();
        assert_eq!((head.run, head.first, head.count, samples), (0, 0, 2, &b"leftmore"[..]));
    }

    #[test]
    fn a_switch_shows_before_its_radio_came_to_it() {
        let all = [(false, Process::Up), (false, Process::Off), (true, Process::Off), (true, Process::Up)];
        assert_eq!(all.map(|(on, p)| seen(on, p)), ["stopping", "off", "starting", "up"]);
    }
}
