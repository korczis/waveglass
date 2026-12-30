//! One radio as a process of its own: native/radio behind the HTTP API, for the server that started it
//! (the contract is in supervisor.rs). It answers nobody else, and lets its device go before it ends.
use std::collections::BTreeMap;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Map, Value};
pub use waveglass_dsp::recording::Given;
use waveglass_dsp::recording::Reading;
use sigmf::About;
use spectrum_core::sound::{self, Head, Piece};
use waveglass_radio::crystal::{self, Kept, Nowhere};
use waveglass_radio::engine::{Answers, CHANNEL_BYTES, Find, Kind, No, Open, Radio, Settings};
use waveglass_radio::fan::Reader;
use waveglass_rhai::rules::Rules;
use waveglass_radio::soapy::{self, Soapy};
use waveglass_radio::source::{Air, Source};
use waveglass_profile::Registry;
use waveglass_radio::tuning::{inside, Record, Wrong, TUNES_PER_SECOND};

use crate::crystals::{self, Crystals};
use crate::http::{Answer, Asked, Server};
use crate::modules::automatic;
use crate::profiles::{self, told as refusals, Own, Profiles};
use crate::protocols::{self, Protocols};
use crate::supervisor::{SECRET_ENV, SECRET_HEADER};

/// The driver's record, whole: the server read it, shipped or one's own.
pub const RECORD_ENV: &str = "WAVEGLASS_DRIVER_RECORD";
/// How long a request for one frame waits: opening a device takes about a second.
/// All packages of a server together.
const PACKAGES_MAX: usize = 1 << 20;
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

/// The receiver a radio of this record would have after it began a job of this tuning, or why it would not begin it.
/// It opens no device: the server asks before it saves a job.
pub fn begins(record: &Value, start: &Value, job: &Value, all: &Registry) -> Result<String, Wrong> {
    Ok(Record::read(record)?.begins(start, job, all)?.choice.profile)
}

/// The machine around the radio, for the station card.
pub struct Host {
    /// The commit it was built from, or `dev`.
    pub revision: String,
    /// The name it is shown by: `WAVEGLASS_STATION`, else this machine's own.
    pub station: String,
    /// The systemd units whose state the station card shows.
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

/// The protocol records a radio starts with: the installation's, and one's own where the server says they are.
fn protocols(env: &dyn Fn(&str) -> String, root: &Path) -> Result<Vec<Value>, String> {
    let all = Protocols::new(root.into(), env(protocols::DIR_ENV).into()).read()?;
    all.left_out.iter().for_each(|why| crate::complain!("waveglass: a protocol is left out: {why}"));
    Ok(all.records)
}
/// Bytes of a recording read at once.
const PIECE: usize = 1 << 20;
/// A file that can be gone through twice: the one named, or a copy of what a pipe gives, which has no name and is
/// gone with this program. `-` is what the program is given on its standard input.
fn twice(file: &Path) -> io::Result<std::fs::File> {
    use std::os::unix::fs::OpenOptionsExt;
    let mut given = std::fs::File::open(if file == Path::new("-") { Path::new("/dev/stdin") } else { file })?;
    if given.metadata()?.is_file() {
        return Ok(given);
    }
    let at = std::env::temp_dir().join(format!("waveglass-read-{}-{:?}", std::process::id(), std::thread::current().id()));
    let mut copy = std::fs::OpenOptions::new().read(true).write(true).create_new(true).mode(0o600).open(&at)?;
    std::fs::remove_file(&at)?;
    io::copy(&mut given, &mut copy)?;
    Ok(copy)
}
/// What the recording in `file` holds (native/recording.rs), read piece by piece, so it may be of any length: no
/// radio, no server, nothing leaves the machine.
pub fn recorded(file: &Path, given: Given, with: &Protocols) -> Result<Value, String> {
    let says = |e: io::Error| format!("{}: {e}", file.display());
    let mut from = twice(file).map_err(says)?;
    let len = from.metadata().map_err(says)?.len(); // of a file that still grows, what it has now
    let name = file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let (mut reading, mut piece) = (Reading::new(len, &name, given, with.read()?.records), vec![0; PIECE]);
    while let Some(at) = reading.wants() {
        let n = from.seek(SeekFrom::Start(at)).and_then(|_| from.read(&mut piece)).map_err(says)?;
        reading.take(&piece[..n]);
    }
    Ok(reading.answer())
}

/// Seconds of the channel kept, so that what is over can still be cut out: 1.6 MB each.
const KEEP_S: f64 = 30.0;
/// The bytes of so many seconds of the channel, in words from the environment.
fn room(said: &str) -> usize {
    (said.parse().unwrap_or(KEEP_S).clamp(0.0, 600.0) * CHANNEL_BYTES as f64) as usize
}

/// The profiles this radio starts with: its server's, or the shipped ones where no server says.
fn installed(env: &dyn Fn(&str) -> String) -> Registry {
    let (dir, authority) = (env(profiles::DIR_ENV), env(profiles::AUTHORITY_ENV));
    if dir.is_empty() {
        return Registry::shipped();
    }
    let (all, out) = Profiles::at(Path::new(&dir), if authority.is_empty() { "local" } else { &authority }).read();
    out.iter().for_each(|r| crate::complain!("waveglass: a profile is left out: {}", r.message));
    all
}

/// The rules of a profile, asked of the interpreter.
fn ruled(texts: &BTreeMap<String, String>) -> Option<Answers> {
    let rules = Rules::new(texts.iter().map(|(name, text)| (name.as_str(), text.as_str()))).ok()?;
    Some(Box::new(move |name, given| rules.has(name).then(|| rules.ask(name, given)).map(|d| (d.value, d.wrong))))
}

impl Kept for Crystals {
    fn which(&self, look: &dyn Fn() -> Value) -> String {
        self.device(look)
    }
    fn read(&self, which: &str) -> Result<i64, String> {
        self.kept(which, &|ppm| crystal::read(ppm).map_err(|no| no.why))
    }
    fn write(&self, which: &str, by: i64) -> Result<(), String> {
        self.keep(which, &crystal::told(by))
    }
}

/// The radio of `waveglass worker`: `arguments` are SoapySDR's of the device.
pub fn radio(id: &str, arguments: &str, env: &dyn Fn(&str) -> String, root: &Path) -> Result<(Radio, Record), String> {
    let record = serde_json::from_str(&env(RECORD_ENV)).map_err(|e| format!("{RECORD_ENV}: {e}"))?;
    let record = Record::read(&record)?;
    let (open, find) = device(&record, arguments, &env(soapy::ENV));
    let folder = env(crystals::DIR_ENV);
    let kept: Box<dyn Kept> = if folder.is_empty() { Box::new(Nowhere) } else { Box::new(Crystals::new(Path::new(&folder), id, record.driver(), arguments)) };
    let set = Settings {
        id: id.to_owned(), name: env("WAVEGLASS_STATION").chars().take(64).collect(), record: record.clone(), profiles: installed(env), open, find, crystals: kept, scout: env("WAVEGLASS_SCOUT") != "0",
        rules: ruled, protocols: protocols(env, root)?, keep: room(&env("WAVEGLASS_KEEP_S")), times: Default::default(),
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
        // for the server's look at a tuning: the status runs other programs, and a busy machine keeps those waiting
        ("GET", "/api/switches") => json(200, &radio.switches()),
        ("GET", "/api/params") => json(200, &radio.tuning()),
        ("GET", "/api/plan") => json(200, &radio.plan()),
        ("GET", "/api/profiles") => json(200, &radio.profiles().shown()),
        ("POST", "/api/profiles") => install(radio, asked),
        ("GET", "/api/spectrum") => snapshot(radio, SNAPSHOT),
        ("POST", "/api/tune") => wish(asked, BODY).map_or_else(refused, |u| tune(radio, u)),
        ("POST", "/api/plan") => match wish(asked, BODY).and_then(|u| radio.preview(&u)) {
            Ok(plan) => json(200, &plan),
            Err(no) => refused(no),
        },
        ("GET", "/api/stream") => stream(radio, if query.split('&').any(|q| q == "smooth=1") { Kind::Smooth } else { Kind::Frames }, false),
        ("GET", "/api/audio") => stream(radio, Kind::Audio, numbered(query)),
        ("GET", "/api/iq") => stream(radio, Kind::Iq, numbered(query)),
        ("GET", "/api/audio/again") => match Piece::asked(query) {
            Some(piece) => Answer::new(200, sound::MEDIA, radio.again(piece)).with("Cache-Control", "no-store"),
            None => error(400, AGAIN),
        },
        ("GET", "/api/recording") => recording(radio, query),
        _ => error(404, "not found"),
    }
}
/// Tunes the radio; the mode `auto` is the receiver of the frequency it goes to.
pub fn tune(radio: &Radio, update: Value) -> Answer {
    radio.tune(&automatic(update, &radio.tuning(), inside)).map_or_else(refused, |now| json(200, &now))
}
/// The longest tuning; a job's holds two, and the words around them.
pub const BODY: usize = 4096;
/// What a tuning or a plan asks for, in at most `most` bytes.
pub fn wish(asked: &mut Asked, most: usize) -> Result<Value, No> {
    let sent = asked.body(most).map_err(|_| format!("the body did not come, or is over {most} bytes"));
    sent.and_then(|b| if b.is_empty() { Ok(json!({})) } else { serde_json::from_slice(&b).map_err(|e| e.to_string()) }).map_err(|why| No::Wrong(Wrong::from(why)))
}
/// Why a tuning is refused that came too soon: the page waits for these words and asks again.
fn often() -> String {
    format!("too many tunes: at most {TUNES_PER_SECOND} per second")
}
/// A refusal of this program's as the answer to who asked: its status and its words.
pub fn refused(no: No) -> Answer {
    match no {
        No::Wrong(no) if no.refusals.is_empty() => error(400, &no.why),
        No::Wrong(no) => json(400, &json!({ "error": no.why, "refusals": no.refusals })),
        No::Often => error(429, &often()),
        No::Stale(now) => json(409, &json!({ "error": "somebody tuned the radio since: read its state again", "configuration": now })),
    }
}
/// The packages the server has: tried, and with `commit` taken. Only the server that started this radio reaches it.
fn install(radio: &Radio, asked: &mut Asked) -> Answer {
    let sent: Option<Value> = asked.body(PACKAGES_MAX).ok().and_then(|b| serde_json::from_slice(&b).ok());
    let Some((sent, own)) = sent.and_then(|s| Some((s.clone(), serde_json::from_value::<Own>(s["own"].clone()).ok()?))) else {
        return error(400, "own is the packages by their file, and there is a limit to them");
    };
    let made = Profiles::at(Path::new(""), sent["authority"].as_str().unwrap_or("local")).made(&own);
    let done = made.and_then(|all| {
        let said = all.shown();
        if sent["commit"] == true { radio.install(all) } else { radio.takes(&all) }.map(|()| said).map_err(|no| no.refusals)
    });
    done.map_or_else(|no| json(409, &refusals(&no)), |said| json(200, &said))
}
/// The last seconds of the channel as one SigMF archive: what is over is still there.
fn recording(radio: &Radio, query: &str) -> Answer {
    let asked = query.split('&').find_map(|q| q.strip_prefix("seconds="));
    let Some(seconds) = asked.map_or(Some(f64::MAX), |s| s.parse().ok()).filter(|s: &f64| *s > 0.0) else {
        return error(400, "seconds is how far back to go, more than 0");
    };
    let (cut, ended) = radio.last(seconds);
    let Some(last) = cut.last() else {
        return error(404, "nothing is kept yet: a radio keeps the channel listened to while somebody watches or hears it");
    };
    let when: String = sigmf::when(ended).chars().filter(|c| c.is_ascii_digit()).take(14).collect();
    let name = format!("waveglass-{}-{when}", last.block.centre);
    let hardware = radio.about()["device"].as_str().unwrap_or_default().to_owned();
    let file = format!("attachment; filename=\"{name}.sigmf\"");
    Answer::flow("application/octet-stream", move |out| sigmf::write(out, &cut, &About { name: &name, recorder: "waveglass", hardware: &hardware, ended }))
        .with("Content-Disposition", &file).with("Cache-Control", "no-store").with("X-Accel-Buffering", "no")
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
/// Whether the query asks for the blocks with their heads (spectrum_core::sound).
pub fn numbered(query: &str) -> bool {
    query.split('&').any(|q| q == "numbered=1")
}
/// Why a piece of the sound is not looked for.
pub const AGAIN: &str = "run, first and count say which samples, a second of them at most";
fn stream(radio: &Radio, kind: Kind, numbered: bool) -> Answer {
    let (reader, media) = (radio.read(kind), match kind {
        _ if numbered => sound::MEDIA,
        Kind::Frames | Kind::Smooth => "text/event-stream",
        Kind::Audio => "audio/L16; rate=48000; channels=2",
        Kind::Iq => "application/octet-stream",
    });
    Answer::flow(media, move |out| flow(&reader, kind, numbered, if kind == Kind::Iq { STALL } else { QUIET }, out)).with("Cache-Control", "no-store").with("X-Accel-Buffering", "no")
}
/// A reader's items until it leaves, and between them, after `quiet`, what says that nothing came. Sound and IQ go
/// without their heads to who did not ask for them.
pub fn flow(reader: &Reader, kind: Kind, numbered: bool, quiet: Duration, out: &mut dyn Write) -> io::Result<()> {
    loop {
        match (reader.next(quiet), kind) {
            (Some(item), Kind::Audio | Kind::Iq) if !numbered => out.write_all(sound::bare(&item))?,
            (Some(item), _) => out.write_all(&item)?,
            (None, Kind::Iq) => return Ok(()),
            (None, Kind::Audio) if numbered => out.write_all(&Head::default().bytes())?,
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
    let ((radio, record), host) = (radio(id, arguments, env, root)?, Host::of(env, root));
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
        // here and not in `answer`, which `waveglass bridge` gives to everybody: only the server that keeps the
        // radio begins its job
        if (asked.method.as_str(), asked.path.as_str()) == ("POST", "/api/job") {
            return match wish(asked, 4 * BODY).and_then(|u| radio.begin(&u["start"], &u["tuning"])) {
                Ok(now) => json(200, &now),
                Err(no) => refused(no),
            };
        }
        answer(&radio, &record, &host, asked)
    });
    // a device let go of is there for whoever opens it next; killed while it streams, some need replugging
    if leaves.end(LEAVE) { Ok(()) } else { Err("the device was not let go of in time".into()) }
}

#[cfg(test)]
mod tests {
    use super::{often, refused, room, ruled, No};
    use serde_json::json;

    #[test]
    fn a_profiles_rules_are_asked_of_the_interpreter() {
        let texts = |rule: &str| [("squelch".to_owned(), rule.to_owned())].into();
        let given = |tone: f64| json!({ "open": false, "noise_db": -14, "level_db": -50, "tone_hz": tone, "off_hz": 0, "open_db": 6, "close_db": 4 });
        let ask = ruled(&texts("tone_hz == 88.5")).unwrap();
        assert_eq!([88.5, 0.0].map(|t| ask("squelch", &given(t))), [true, false].map(|v| Some((json!(v), None))));
        assert_eq!(ask("floor", &json!({})), None, "what the profile does not decide is left alone");
        assert!(ruled(&texts("nobody")).is_none());
    }

    #[test]
    fn the_seconds_kept_have_a_default_and_a_bound() {
        assert_eq!(["", "x", "0", "1", "-3", "1e9"].map(room), [48_000_000, 48_000_000, 0, 1_600_000, 0, 960_000_000]);
    }

    #[test]
    fn a_tuning_too_soon_is_told_the_limit_the_radio_keeps() {
        assert_eq!(often(), "too many tunes: at most 20 per second");
        assert_eq!(refused(No::Often).status, 429);
    }
}
