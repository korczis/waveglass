//! One radio as a process of its own: native/radio behind the HTTP API, for the server that started it
//! (the contract is in supervisor.rs). It answers nobody else, and lets its device go before it ends.
use std::io::{self, Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Map, Value};
use waveglass_dsp::recording;
pub use waveglass_dsp::recording::Given;
use waveglass_radio::engine::{Find, Kind, No, Open, Radio, Settings};
use waveglass_radio::fan::Reader;
use waveglass_radio::soapy::{self, Soapy};
use waveglass_radio::source::{Air, Source};
use waveglass_radio::tuning::Record;

use crate::http::{Answer, Asked, Server};
use crate::supervisor::{SECRET_ENV, SECRET_HEADER};

/// The driver's record, whole: the server read it, shipped or one's own.
pub const RECORD_ENV: &str = "WAVEGLASS_DRIVER_RECORD";
/// How long a request for one frame waits: opening a device takes about a second.
const SNAPSHOT: Duration = Duration::from_secs(10);
/// A stream with nothing to send says so this often, so that a reader that left is noticed.
const QUIET: Duration = Duration::from_secs(5);
/// No IQ for this long ends its stream: made up samples would be demodulated as signal.
const STALL: Duration = Duration::from_secs(10);
/// A look for a missing device takes SoapySDR this long at most.
const LOOK: Duration = Duration::from_secs(20);
/// For the device to be let go of when the server is gone.
const LEAVE: Duration = Duration::from_secs(3);
const SAID: Duration = Duration::from_secs(5);

/// What `command` prints, or nothing when it is not there or takes longer than `most`.
pub fn said(command: &[String], most: Duration) -> String {
    let [program, args @ ..] = command else { return String::new() };
    let Ok(mut child) = Command::new(program).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else {
        return String::new();
    };
    let (until, mut out) = (Instant::now() + most, String::new());
    while matches!(child.try_wait(), Ok(None)) {
        if Instant::now() > until {
            let _ = child.kill();
            let _ = child.wait();
            return out;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    child.stdout.take().map(|mut o| o.read_to_string(&mut out)); // a few lines: they wait in the pipe
    out.trim().to_owned()
}

/// The machine around the radio, for the station card.
pub struct Host {
    pub revision: String,
    pub station: String,
    pub services: Vec<String>,
}
impl Host {
    /// From the environment, and the revision a deployment wrote beside the program.
    pub fn of(env: &dyn Fn(&str) -> String, root: &Path) -> Self {
        let or = |value: String, other: &str| if value.is_empty() { other.to_owned() } else { value };
        let written = std::fs::read_to_string(root.join("REVISION")).unwrap_or_default();
        Self {
            revision: or(written.trim().to_owned(), &or(env("WAVEGLASS_REVISION"), "dev")),
            station: or(env("WAVEGLASS_STATION"), &said(&["uname".into(), "-n".into()], SAID)),
            services: or(env("WAVEGLASS_SERVICES"), "waveglass").split(',').filter(|s| !s.is_empty()).map(str::to_owned).collect(),
        }
    }
    pub(crate) fn about(&self, record: &Record, simulated: bool) -> Map<String, Value> {
        let active = |s: &String| (s.clone(), Value::from(match said(&["systemctl".into(), "is-active".into(), s.clone()], SAID) { a if a.is_empty() => "unknown".into(), a => a }));
        let version = |l: &waveglass_radio::tuning::Library| {
            let all = said(&l.command, SAID);
            let line = all.lines().take(2).find(|line| line.starts_with(&l.name)).and_then(|line| line.split_once(':'));
            (l.name.clone(), Value::from(line.map_or("", |(_, v)| v.trim())))
        };
        let services: Map<_, _> = if simulated { Map::new() } else { self.services.iter().map(active).collect() };
        let all = json!({ "name": "waveglass", "revision": self.revision, "station": self.station, "kernel": said(&["uname".into(), "-r".into()], SAID),
            "services": services, "versions": record.library.iter().map(version).collect::<Map<_, _>>() });
        all.as_object().cloned().unwrap_or_default()
    }
}

/// How a record's device is opened and looked for. The simulated one needs no library.
pub fn device(record: &Record, arguments: &str, library: &str) -> (Open, Find) {
    if record.driver() == "sim" {
        let label = record.label.clone();
        return (Box::new(|| Ok(Box::new(Air::shipped()?) as Box<dyn Source>)), Box::new(move || Ok(json!([{ "driver": "sim", "label": label }]))));
    }
    let (args, name) = (arguments.to_owned(), library.to_owned());
    let (same, of) = (args.clone(), name.clone());
    let open = move || Ok(Box::new(Soapy::load(&name)?.open(&args)?) as Box<dyn Source>);
    (Box::new(open), Box::new(move || Ok(told(Soapy::load(&of)?.find(&same)?, &["driver", "label", "serial", "version"]))))
}
/// The devices found, each with those of its words that are asked for.
fn told(found: Vec<Vec<(String, String)>>, words: &[&str]) -> Value {
    let one = |d: Vec<(String, String)>| words.iter().filter_map(|w| d.iter().find(|(k, _)| k == w)).map(|(k, v)| (k.clone(), json!(v))).collect::<Map<_, _>>();
    found.into_iter().map(one).collect::<Vec<_>>().into()
}
/// Every device plugged in, for a server that offers them.
pub fn found() -> Result<Value, String> {
    Ok(told(Soapy::load(&std::env::var(soapy::ENV).unwrap_or_default())?.find("")?, &["driver", "label", "serial"]))
}

/// The protocol records, as every reader of devices takes them.
fn protocols() -> Result<Vec<Value>, String> {
    let all: Value = serde_json::from_str(include_str!("../../server/protocols.json")).map_err(|e| e.to_string())?;
    Ok(all["protocols"].as_array().cloned().unwrap_or_default())
}
/// What the recording in `file` holds (native/recording.rs): no radio, no server, nothing leaves the machine.
pub fn recorded(file: &Path, given: Given) -> Result<Value, String> {
    let says = |e: io::Error| format!("{}: {e}", file.display());
    let mut bytes = Vec::new();
    // one byte past the longest is enough for the reader to refuse it
    std::fs::File::open(file).and_then(|f| f.take(recording::LONGEST as u64 + 1).read_to_end(&mut bytes)).map_err(says)?;
    let name = file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    Ok(recording::read(&bytes, &name, given, &protocols()?))
}

/// The radio of `waveglass worker`: `arguments` are SoapySDR's of the device.
pub fn radio(id: &str, arguments: &str, env: &dyn Fn(&str) -> String) -> Result<(Radio, Record), String> {
    let record = serde_json::from_str(&env(RECORD_ENV)).map_err(|e| format!("{RECORD_ENV}: {e}"))?;
    let record = Record::read(&record)?;
    let (open, find) = device(&record, arguments, &env(soapy::ENV));
    let set = Settings {
        id: id.to_owned(), name: env("WAVEGLASS_STATION").chars().take(64).collect(), record: record.clone(), open, find, scout: env("WAVEGLASS_SCOUT") != "0",
        protocols: protocols()?, times: Default::default(),
    };
    Ok((Radio::new(set), record))
}

fn json(status: u16, said: &Value) -> Answer {
    Answer::new(status, "application/json", said.to_string()).with("Cache-Control", "no-store")
}
fn error(status: u16, why: &str) -> Answer {
    json(status, &json!({ "error": why }))
}

/// The answer to one request of the server.
pub fn answer(radio: &Radio, record: &Record, host: &Host, asked: &mut Asked) -> Answer {
    let whole = asked.path.clone();
    let (path, query) = whole.split_once('?').unwrap_or((&whole, ""));
    match (asked.method.as_str(), path) {
        ("GET", "/healthz") => json(200, &radio.health()),
        ("GET", "/readyz") => {
            let (ok, why) = radio.ready(LOOK);
            json(if ok { 200 } else { 503 }, &why)
        }
        ("GET", "/api/bridges") => {
            let mut one = radio.about();
            for (k, v) in [("source", json!("self")), ("online", json!(true)), ("last_seen_s", json!(0.0)), ("default", json!(true)), ("chosen", json!(true))] {
                one[k] = v;
            }
            json(200, &json!({ "schema": "waveglass-bridges/1", "bridges": [one] }))
        }
        ("GET", "/api/status") => {
            let mut said = radio.status();
            let simulated = said["simulated"] == true;
            said.as_object_mut().into_iter().for_each(|s| s.extend(host.about(record, simulated)));
            json(200, &said)
        }
        ("GET", "/api/params") => json(200, &radio.tuning()),
        ("GET", "/api/spectrum") => snapshot(radio, SNAPSHOT),
        ("POST", "/api/tune") => {
            let sent = asked.body(4096).map_err(|_| "the body did not come, or is over 4096 bytes".to_owned());
            let update = sent.and_then(|b| if b.is_empty() { Ok(json!({})) } else { serde_json::from_slice(&b).map_err(|e| e.to_string()) });
            match update.map_err(No::Wrong).and_then(|u| radio.tune(&u)) {
                Ok(now) => json(200, &now),
                Err(No::Wrong(why)) => error(400, &why),
                Err(No::Often) => error(429, "too many tunes: at most 20 per second"),
            }
        }
        ("GET", "/api/stream") => stream(radio, if query.split('&').any(|q| q == "smooth=1") { Kind::Smooth } else { Kind::Frames }),
        ("GET", "/api/audio") => stream(radio, Kind::Audio),
        ("GET", "/api/iq") => stream(radio, Kind::Iq),
        _ => error(404, "not found"),
    }
}
/// The next frame, or how the radio fares when none comes in time.
pub fn snapshot(radio: &Radio, most: Duration) -> Answer {
    match radio.read(Kind::Frames).next(most) {
        Some(frame) => Answer::new(200, "application/json", bare(&frame)).with("Cache-Control", "no-store"),
        None => json(503, &json!({ "error": format!("no frame within {} s", most.as_secs()), "radio": radio.state() })),
    }
}
/// A frame out of its event.
fn bare(event: &[u8]) -> &[u8] {
    event.strip_prefix(b"data: ").unwrap_or(event).trim_ascii_end()
}
fn stream(radio: &Radio, kind: Kind) -> Answer {
    let (reader, media) = (radio.read(kind), match kind {
        Kind::Frames | Kind::Smooth => "text/event-stream",
        Kind::Audio => "audio/L16; rate=48000; channels=2",
        Kind::Iq => "application/octet-stream",
    });
    Answer::flow(media, move |out| flow(&reader, kind, if kind == Kind::Iq { STALL } else { QUIET }, out)).with("Cache-Control", "no-store").with("X-Accel-Buffering", "no")
}
/// A reader's items until it leaves, and between them, after `quiet`, what says that nothing came.
pub fn flow(reader: &Reader, kind: Kind, quiet: Duration, out: &mut dyn Write) -> io::Result<()> {
    loop {
        match (reader.next(quiet), kind) {
            (Some(item), _) => out.write_all(&item)?,
            (None, Kind::Iq) => return Ok(()),
            (None, Kind::Audio) => out.write_all(&[0; 200])?,
            (None, _) => out.write_all(b": keepalive\n\n")?,
        }
    }
}

/// `waveglass worker <id> <SoapySDR arguments>`: serves until its input ends.
pub fn run(id: &str, arguments: &str, env: &dyn Fn(&str) -> String, root: &Path, mut input: impl Read + Send + 'static, out: &mut dyn Write) -> Result<(), String> {
    let secret = env(SECRET_ENV);
    if secret.is_empty() {
        return Err(format!("a worker is started by `waveglass serve`, which gives it {SECRET_ENV}"));
    }
    let ((radio, record), host) = (radio(id, arguments, env)?, Host::of(env, root));
    let server = Arc::new(Server::bind("127.0.0.1:0").map_err(|e| e.to_string())?);
    writeln!(out, "{}", json!({ "waveglass": "worker/1", "port": server.addr().port() })).and_then(|()| out.flush()).map_err(|e| e.to_string())?;
    let (ends, leaves) = (server.clone(), radio.clone());
    std::thread::spawn(move || {
        let _ = io::copy(&mut input, &mut io::sink());
        ends.stop();
    });
    server.serve(&[], move |asked| {
        if !crate::front::same(asked.header(&SECRET_HEADER.to_lowercase()), &secret) {
            return error(401, "this radio answers its own server only");
        }
        answer(&radio, &record, &host, asked)
    });
    // a device let go of is there for whoever opens it next; killed while it streams, some need replugging
    if leaves.end(LEAVE) { Ok(()) } else { Err("the device was not let go of in time".into()) }
}
