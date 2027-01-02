//! One program's page and API over the radios it is given: one of its own, or bridges elsewhere.
//!
//! `waveglass bridge` answers for one radio that it opens itself, with a page or without one. `waveglass web`
//! has no radio: it finds bridges by their beacon (discovery.rs) or by their address, and passes on what they
//! say (gateway.rs). `waveglass serve` (front.rs) is the third way, the server that keeps several radios and
//! manages them; what the three have in common, the page and who may ask, is front.rs's.
use std::io::{self, Write};
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4};
use std::path::PathBuf;
use std::sync::Arc;

use serde_json::{json, Value};
use spectrum_core::sound::{Piece, MEDIA};
use waveglass_radio::engine::Radio;
use waveglass_radio::tuning::Record;

use crate::discovery::{beacon, routes, Announcer, Listener, Table, EVERY, HERE};
use crate::drivers::{still, Drivers, Gate, JUDGED};
use crate::entrance::{Entrance, Needs};
use crate::front::{body, document, no, own_page, page, query, said, same, say, No, TUNE_MAX};
use crate::gateway::{self, Bridge, Gateway, Kind, Refused, Stream};
use crate::http::{Answer, Asked, Server};
use crate::protocols::{self, Protocols};
use crate::worker::{self, Host};

/// One radio of this process.
pub struct Own {
    radio: Radio,
    record: Record,
    host: Host,
    token: String,
    protocols: Protocols,
    antenna_power: bool,
}
impl Own {
    /// The radio of `device`, SoapySDR's arguments with the driver first; an empty `id` is one for this start.
    /// `antenna_power`: whether who may tune may also turn on a switch that puts a voltage on the antenna. Whoever starts
    /// the program says so, and only with a token (`starts` in proofs/Waveglass/Drivers.lean): without one that would be
    /// whoever reaches it, from this machine too, where a tunnel, a proxy or another program calls from. No radio is
    /// opened before that is settled.
    pub fn open(device: &str, id: &str, antenna_power: bool, drivers: &Drivers, env: &dyn Fn(&str) -> String, root: PathBuf) -> Result<Self, String> {
        let token = env("WAVEGLASS_TOKEN"); // read once: what is checked is what then guards the radio
        if antenna_power && token.trim().is_empty() {
            return Err("--antenna-power needs a token: without one, whoever reaches this program could put a voltage on the antenna. Set one of your own in WAVEGLASS_TOKEN, such as the output of openssl rand -hex 16".into());
        }
        let hardware = device.split(',').filter_map(|p| p.split_once('=')).find(|(k, _)| k.trim() == "driver").map_or("", |(_, v)| v.trim());
        let known = drivers.of(hardware).ok_or_else(|| format!("no driver record reads driver={hardware}: `waveglass driver list` names those there are"))?;
        let record = drivers.record(&known)?.to_string();
        let id = if id.is_empty() { crate::supervisor::secret().map_err(|e| e.to_string())?[..12].to_owned() } else { id.to_owned() };
        let (radio, record) = worker::radio(&id, device, &|name| if name == worker::RECORD_ENV { record.clone() } else { env(name) }, &root)?;
        let own = Self { radio, record, host: Host::of(env, &root), token, protocols: Protocols::new(root, env(protocols::DIR_ENV).into()), antenna_power };
        beacon(&own.about(), 8073)?; // an id or a name no web server would take is refused here, not there
        Ok(own)
    }
    /// Who it is, as a beacon says it. `tune_needs_token` is this program's own rule.
    pub fn about(&self) -> Value {
        let mut about = self.radio.about();
        about["tune_needs_token"] = json!(!self.token.is_empty());
        about
    }
    fn answer(&self, asked: &mut Asked) -> Result<Answer, No> {
        if asked.method == "POST" && !asked.path.starts_with("/api/plan") && !self.token.is_empty() && !same(asked.header("authorization"), &format!("Bearer {}", self.token)) {
            return Err((401, "tuning needs the bearer token".into()));
        }
        let gate = Gate::Bridge { allowed: self.antenna_power };
        match (asked.method.as_str(), asked.path.split('?').next().unwrap_or_default()) {
            (_, "/api/status") => Ok(say(200, &self.status())),
            (_, "/api/protocols") => self.protocols.shown().map(|all| say(200, &all)).map_err(|why| (500, why)),
            // between a server of many radios and its radio; the status says it here
            (_, "/api/switches") => Err((404, "not found".into())),
            ("POST", "/api/tune") => match worker::wish(asked, worker::BODY) {
                // who asks cannot be told: a tunnel or a proxy beside this program calls from this machine too
                Ok(mut update) if gate.asks(&update) || update.get(JUDGED).is_some() => {
                    let why = |label: &str| format!("{label}: off until this radio's program is started with --antenna-power, it can damage what is connected");
                    let said = self.radio.switches(); // not the status: that one starts other programs
                    if let Some(on) = update.as_object_mut().and_then(|u| u.remove(JUDGED)) {
                        still(&on, &said).map_err(|why| (409, why))?;
                    }
                    let update = gate.judge(&said, &update).map_err(|held| held.answer(403, why))?;
                    Ok(worker::tune(&self.radio, update))
                }
                Ok(update) => Ok(worker::tune(&self.radio, update)),
                Err(no) => Ok(worker::refused(no)),
            },
            _ => Ok(worker::answer(&self.radio, &self.record, &self.host, asked)),
        }
    }
    fn status(&self) -> Value {
        let mut status = self.radio.status();
        let simulated = status["simulated"] == true;
        status.as_object_mut().into_iter().for_each(|s| s.extend(self.host.about(&self.record, simulated)));
        status["tune_needs_token"] = json!(!self.token.is_empty());
        status
    }
}

/// Where the radios are.
pub enum Radios {
    /// One, opened by this process.
    Own(Box<Own>),
    /// Others, behind bridges.
    Far(Gateway),
}
impl Radios {
    fn bridges(&self) -> Vec<Value> {
        match self {
            Self::Far(far) => far.bridges(),
            Self::Own(own) => {
                let mut one = own.about();
                (one["source"], one["online"], one["last_seen_s"]) = (json!("self"), json!(true), json!(0.0));
                vec![one]
            }
        }
    }
}

/// What the program serves.
pub struct Web {
    /// The radios it answers for.
    pub radios: Radios,
    /// None for a bridge: its page is a web server's.
    pub page: Option<PathBuf>,
    /// The repository's root: the documents are read from its `server/`.
    pub root: PathBuf,
    /// The sites whose pages may read this server's answers and tune from a browser.
    pub origins: Vec<String>,
    /// Whether listening needs a key, and who is here.
    pub entrance: Entrance,
    /// What the page takes for a guest's press where its reader has not chosen (`front::PRESSES`).
    pub presses: Option<&'static str>,
}

fn refuse(why: &Refused) -> Answer {
    let mut told = json!({ "error": why.error });
    if let Some(radio) = &why.radio {
        told["radio"] = radio.clone();
    }
    say(why.status, &told)
}
fn asked_of(answer: Result<Value, Refused>) -> Answer {
    answer.map_or_else(|why| refuse(&why), |told| say(200, &told))
}
/// What a bridge streams, item by item; its word of silence goes on, so that a reader who left is noticed.
fn relay(from: Stream, kind: Kind, out: &mut dyn Write) -> io::Result<()> {
    let events = matches!(kind, Kind::Frames | Kind::Smooth);
    for item in from {
        match item {
            None => out.write_all(b": keepalive\n\n")?,
            Some(frame) if events => out.write_all(&[b"data: ", &frame[..], b"\n\n"].concat())?,
            Some(block) => out.write_all(&block)?,
        }
    }
    Ok(())
}
fn stream(bridge: Result<Bridge, Refused>, kind: Kind, numbered: bool) -> Answer {
    match bridge.and_then(|b| if numbered { b.numbered(kind) } else { b.stream(kind) }) {
        // a bridge from before the numbers sends none, and the answer is called what it is
        Ok(from) => Answer::flow(from.media(), move |out| relay(from, kind, out)).with("X-Accel-Buffering", "no"),
        // an EventSource gives up on any other answer than a stream: told in one, it asks again
        Err(why) if matches!(kind, Kind::Frames | Kind::Smooth) => Answer::new(200, "text/event-stream", said(&why.error)),
        Err(why) => refuse(&why),
    }
}
fn numbered(asked: &Asked) -> bool {
    query(&asked.path, "numbered") == "1"
}
fn far(gateway: &Gateway, asked: &Asked, path: &str, id: &str, sent: &[u8]) -> Result<Answer, No> {
    let bridge = gateway.find(id);
    Ok(match path {
        "/api/tune" => {
            let update: Value = serde_json::from_slice(if sent.is_empty() { b"{}" } else { sent }).map_err(|e| (400, e.to_string()))?;
            asked_of(bridge.and_then(|b| b.tune(&update, asked.header("authorization"))))
        }
        "/api/status" => asked_of(bridge.and_then(|b| b.status())),
        "/api/params" => asked_of(bridge.and_then(|b| b.tuning())),
        "/api/plan" if asked.method == "POST" => asked_of(serde_json::from_slice(sent).map_err(|e| Refused::new(400, e.to_string())).and_then(|u| bridge?.plan(&u))),
        "/api/profiles" | "/api/plan" | "/api/protocols" => asked_of(bridge.and_then(|b| b.read(path))),
        // only a number goes on: this server asks for nothing in somebody else's words
        "/api/readings" => asked_of(bridge.and_then(|b| b.read(&query(&asked.path, "limit").parse::<u32>().map_or(path.to_owned(), |n| format!("{path}?limit={n}"))))),
        "/api/spectrum" => asked_of(bridge.and_then(|b| b.snapshot())),
        "/readyz" => match bridge.and_then(|b| b.ready()) {
            Ok((ok, why)) => say(if ok { 200 } else { 503 }, &why),
            Err(why) => refuse(&why),
        },
        "/api/stream" => stream(bridge, if query(&asked.path, "smooth") == "1" { Kind::Smooth } else { Kind::Frames }, false),
        "/api/audio" => stream(bridge, Kind::Audio, numbered(asked)),
        "/api/iq" => stream(bridge, Kind::Iq, numbered(asked)),
        "/api/audio/again" => match Piece::asked(asked.path.split_once('?').map_or("", |(_, q)| q)) {
            Some(piece) => bridge.and_then(|b| b.again(piece)).map_or_else(|why| refuse(&why), |blocks| Answer::new(200, MEDIA, blocks)),
            None => return Err((400, worker::AGAIN.into())),
        },
        "/api/recording" => bridge.and_then(|b| b.recording(&query(&asked.path, "seconds"))).unwrap_or_else(|why| refuse(&why)),
        _ => return Err((404, "not found".into())),
    })
}

impl Web {
    /// The answer to one request. It blocks while a bridge is asked; a stream runs after it, as the answer is sent.
    pub fn answer(&self, asked: &mut Asked) -> Answer {
        let origin = asked.header("origin").to_owned();
        let named = self.origins.contains(&origin);
        let own = origin.is_empty() || own_page(&origin, asked.header("host"));
        let mut answer = self.entrance.guard(asked, own, &[Needs::Admin], |asked, _| self.route(asked, &origin, named)).unwrap_or_else(no).with("Cache-Control", "no-store");
        if !self.origins.is_empty() {
            answer = answer.with("Vary", "Origin");
        }
        if named { answer.with("Access-Control-Allow-Origin", &origin) } else { answer }
    }

    fn route(&self, asked: &mut Asked, origin: &str, named: bool) -> Result<Answer, No> {
        let whole = asked.path.clone();
        let path = whole.split('?').next().unwrap_or_default();
        let id = query(&whole, "bridge");
        match (asked.method.as_str(), path) {
            ("OPTIONS", _) if !named => return Err((403, "this site may not use this radio: --origins names those that may".into())),
            ("OPTIONS", _) => return Ok(Answer::empty(204).with("Access-Control-Allow-Methods", "GET, POST")
                .with("Access-Control-Allow-Headers", "Authorization, Content-Type").with("Access-Control-Max-Age", "600")),
            // a browser sends a plain POST for any site without asking first, and names the site; a program names none
            ("POST", "/api/tune") if !origin.is_empty() && !named && !own_page(origin, asked.header("host")) =>
                return Err((403, "this site may not tune this radio: --origins names those that may".into())),
            // who listens here does not tune, whatever a bridge behind this server would let them
            ("POST", "/api/tune") => self.entrance.tunes(asked)?,
            // a plan is only looked at, so a site that may not tune may still ask
            ("POST", "/api/plan") | ("GET", _) => {}
            _ => return Err((404, "not found".into())),
        }
        match (path, &self.page) {
            ("/" | "/index.html", Some(at)) => return page(at, &query(&whole, "lang"), self.presses),
            ("/rhai.wasm" | "/profile.wasm", Some(at)) => return crate::front::file(&at.with_file_name(&path[1..]), "application/wasm"),
            ("/assets/maplibre-gl.js" | "/assets/maplibre-gl.css", Some(at)) =>
                return crate::front::map_asset(at, path),
            // what needs no key says nothing of the radio, also not whether an id is its own
            ("/" | "/index.html" | "/rhai.wasm" | "/profile.wasm" | "/assets/maplibre-gl.js" | "/assets/maplibre-gl.css", None) if self.entrance.closed() =>
                return Err((404, "not found".into())),
            ("/healthz", _) => return Ok(say(200, &json!({ "ok": true }))),
            ("/api/bridges", _) => return Ok(self.bridges(&id)),
            ("/api/connected", _) if asked.method == "GET" => return self.entrance.connected(asked),
            _ => {}
        }
        // the radio's program may read protocols of one's own beside the shipped ones: it says which, here or elsewhere
        if let Some(told) = document(&self.root, &whole).filter(|_| path != "/api/protocols") {
            return told;
        }
        match &self.radios {
            Radios::Own(own) if !id.is_empty() && own.about()["id"] != id => Err((503, format!("no radio bridge {id} is known here"))),
            Radios::Own(own) => own.answer(asked),
            Radios::Far(gateway) => {
                let sent = if asked.method == "POST" { body(asked, TUNE_MAX)? } else { Vec::new() };
                far(gateway, asked, path, &id, &sent)
            }
        }
    }

    fn bridges(&self, id: &str) -> Answer {
        let mut all = self.radios.bridges();
        let first = all.first().map_or(Value::Null, |b| b["id"].clone());
        let chosen = if id.is_empty() { first.clone() } else { json!(id) };
        for b in &mut all {
            (b["default"], b["chosen"]) = (json!(b["id"] == first), json!(b["id"] == chosen));
        }
        say(200, &json!({ "schema": "waveglass-bridges/1", "bridges": all }))
    }
}

/// How a radio is announced, or bridges are heard: the port of the beacons and where they go.
#[derive(Clone, Copy)]
pub struct Beacons {
    /// The UDP port, [`crate::discovery::PORT`] by default.
    pub port: u16,
    /// Where they are sent: a broadcast address or one web server. Who only listens does not use it.
    pub to: Ipv4Addr,
}

/// The bridges of a web server, and what hears them. `key` is shown to those of the settings: "" for none.
pub fn elsewhere(bridges: &[String], beacons: Option<Beacons>, times: gateway::Times, key: &str) -> Result<(Radios, Option<Listener>), String> {
    if bridges.is_empty() && beacons.is_none() {
        return Err("a web server needs radios: --discover, --bridges, or both".into());
    }
    let table = Arc::new(Table::default());
    let hears = beacons.map(|b| Listener::new(table.clone(), SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, b.port), HERE).map_err(|e| format!("the beacons' port {}: {e}", b.port))).transpose()?;
    let named: Vec<&str> = bridges.iter().map(String::as_str).collect();
    Ok((Radios::Far(Gateway::listening(&named, table, times, key)?), hears))
}

/// Says that a radio is here, from every address its servers answer on, until what it returns is dropped.
pub fn announce(about: &Value, at: &[SocketAddr], beacons: Beacons) -> Result<Vec<Announcer>, String> {
    let to = SocketAddrV4::new(beacons.to, beacons.port);
    let mut ways: Vec<_> = at.iter().filter_map(|a| match a { SocketAddr::V4(a) => Some(*a), SocketAddr::V6(_) => None })
        .flat_map(|a| routes(*a.ip(), to).into_iter().map(move |way| (way, a.port()))).collect();
    ways.sort_unstable();
    ways.dedup();
    ways.into_iter().map(|((from, to), port)| Announcer::new(beacon(about, port)?, from, to, EVERY).map_err(|e| format!("the beacon to {}: {e}", to.ip()))).collect()
}

/// The addresses of a comma-separated list, bound.
pub fn listen(addrs: &str, port: u16) -> Result<Vec<Server>, String> {
    let at = |a: &str| if a.contains(':') { format!("[{a}]:{port}") } else { format!("{a}:{port}") };
    let addrs: Vec<&str> = addrs.split(',').map(str::trim).filter(|a| !a.is_empty()).collect();
    if addrs.is_empty() {
        return Err("--addr names no address to listen on".into());
    }
    addrs.into_iter().map(|a| Server::bind(&at(a)).map_err(|e| format!("{}: {e}", at(a)))).collect()
}
/// The sites of a comma-separated list: each a scheme and a host, and nothing behind it.
pub fn origins(words: &str) -> Result<Vec<String>, String> {
    let is = |o: &str| o.strip_prefix("https://").or_else(|| o.strip_prefix("http://")).is_some_and(|h| !h.is_empty() && !h.contains(['/', '*']) && !h.contains(char::is_whitespace));
    words.split(',').map(str::trim).filter(|o| !o.is_empty())
        .map(|o| if is(o) { Ok(o.to_owned()) } else { Err(format!("--origins: {o} is no origin, such as https://korczis.github.io")) }).collect()
}

/// Answers at every address until each server is stopped.
pub fn run(web: Arc<Web>, servers: &[Server]) {
    std::thread::scope(|all| for server in servers {
        let web = web.clone();
        all.spawn(move || server.serve(&[], move |asked| web.answer(asked)));
    });
}
