//! One radio behind its server's API: every answer, each refusal, and its end.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::thread::JoinHandle;
use std::time::Duration;

use serde_json::{json, Value};
use spectrum_core::sound::{Head, Numbers, Piece, HEAD, MEDIA};
use waveglass::worker::{AGAIN, device, flow, found, radio, run, said, snapshot, Host, RECORD_ENV};
use waveglass_radio::engine::Kind;
use waveglass_radio::fan::Fan;
use waveglass_radio::tuning::Record;

/// How many receive profiles are shipped, as the page counts them.
fn shipped() -> usize {
    let all: Value = serde_json::from_str(include_str!("../../../server/profiles.json")).unwrap();
    all["profiles"].as_object().unwrap().len()
}

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap()
}
fn record(name: &str) -> Value {
    serde_json::from_slice(&std::fs::read(root().join(format!("drivers/{name}.json"))).unwrap()).unwrap()
}
/// An input that ends when its sender does.
struct Held(Receiver<()>);
impl Read for Held {
    fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> { let _ = self.0.recv(); Ok(0) }
}
struct Said(Sender<Vec<u8>>);
impl Write for Said {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> { let _ = self.0.send(b.to_vec()); Ok(b.len()) }
    fn flush(&mut self) -> std::io::Result<()> { Ok(()) }
}
struct Worker {
    base: String,
    input: Option<Sender<()>>,
    done: Option<JoinHandle<Result<(), String>>>,
}
fn worker(record: Value, more: &'static [(&str, &str)]) -> Worker {
    let ((input, held), (to, from)) = (channel(), channel());
    let done = std::thread::spawn(move || {
        let env = |name: &str| match name {
            "WAVEGLASS_WORKER_SECRET" => "s3cret".into(),
            RECORD_ENV => record.to_string(),
            _ => more.iter().find(|(n, _)| *n == name).map_or(String::new(), |(_, v)| (*v).into()),
        };
        run("attic", "driver=sim", &env, &root(), Held(held), &mut Said(to))
    });
    let mut line = Vec::new();
    while !line.ends_with(b"\n") { line.extend(from.recv_timeout(Duration::from_secs(10)).expect("it says its port")); }
    let told: Value = serde_json::from_slice(&line).unwrap();
    assert_eq!(told["waveglass"], "worker/1");
    Worker { base: format!("http://127.0.0.1:{}", told["port"]), input: Some(input), done: Some(done) }
}
impl Worker {
    fn send(&self, method: &str, path: &str, body: &str) -> (u16, ureq::Body) {
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).build().into();
        let r = ureq::http::Request::builder().method(method).uri(format!("{}{path}", self.base)).header("X-Waveglass-Worker", "s3cret");
        let r = agent.run(r.body(body.to_owned()).unwrap()).unwrap();
        (r.status().as_u16(), r.into_body())
    }
    fn get(&self, path: &str) -> (u16, Value) {
        let (status, mut body) = self.send("GET", path, "");
        (status, serde_json::from_reader(body.as_reader()).unwrap())
    }
    fn tune(&self, body: &str) -> (u16, Value) {
        let (status, mut b) = self.send("POST", "/api/tune", body);
        (status, serde_json::from_reader(b.as_reader()).unwrap())
    }
    fn end(&mut self) -> Result<(), String> {
        self.input = None;
        self.done.take().unwrap().join().unwrap()
    }
}

#[test]
fn the_server_gets_every_answer_and_a_stranger_none() {
    let mut w = worker(record("sim"), &[("WAVEGLASS_STATION", "Attic"), ("WAVEGLASS_SERVICES", "a,b")]);
    let refused = ureq::get(format!("{}/healthz", w.base)).config().http_status_as_error(false).build().call().unwrap();
    assert_eq!(refused.status(), 401);
    assert_eq!(w.get("/healthz"), (200, json!({ "ok": true, "streaming": false, "error": null })));
    assert_eq!(w.get("/readyz").0, 200);
    let one = &w.get("/api/bridges").1["bridges"][0];
    assert_eq!((&one["id"], &one["name"], &one["source"], &one["default"]), (&json!("attic"), &json!("Attic"), &json!("self"), &json!(true)));
    let s = w.get("/api/status").1;
    assert_eq!((&s["name"], &s["station"], &s["services"], &s["driver"]["id"]), (&json!("waveglass"), &json!("Attic"), &json!({}), &json!("sim")));
    assert!(s["kernel"].as_str().is_some_and(|k| !k.is_empty()) && s["limits"]["ffts"].is_array());

    assert_eq!(w.tune(r#"{"freq":98500000,"rate":2000000,"listen":99100000}"#).1["listen"], 99_100_000);
    assert_eq!(w.tune("").0, 200);
    assert_eq!(w.tune(r#"{"mode":"auto"}"#).1["mode"], "wfm");
    // the receiver of the band comes with a squelch of its own, not with the one set for the receiver before
    let nfm = w.tune(r#"{"mode":"nfm"}"#).1["parameters"]["squelch"].clone();
    assert_eq!(w.tune(r#"{"mode":"am","parameters":{"squelch":9}}"#).1["parameters"]["squelch"], 9);
    let auto = w.tune(r#"{"freq":446000000,"listen":446056250,"mode":"auto"}"#).1;
    assert!(auto["mode"] == "nfm" && nfm.as_f64() > Some(0.0) && auto["parameters"]["squelch"] == nfm, "{auto}");
    assert_eq!(w.tune(r#"{"freq":98500000,"listen":99100000,"mode":"auto"}"#).1["mode"], "wfm");
    assert_eq!(w.tune("{").0, 400);
    assert_eq!(w.tune(&"x".repeat(5000)), (400, json!({ "error": "the body did not come, or is over 4096 bytes" })));
    assert_eq!(w.tune(r#"{"freq":1}"#), (400, json!({ "error": "freq must be within 1000000..6000000000 Hz" })));
    assert_eq!(w.get("/api/params").1["freq"], 98_500_000);
    let (short, all) = (w.get("/api/switches").1, w.get("/api/status").1);
    assert_eq!((&short["driver"]["id"], &short["limits"]["switches"]), (&all["driver"]["id"], &all["limits"]["switches"]));
    assert!(short["limits"]["switches"].as_array().is_some_and(|s| !s.is_empty()), "{short}");
    assert_eq!((w.get("/api/nothing").0, w.send("POST", "/api/params", "").0), (404, 404));

    let f = w.get("/api/spectrum").1;
    assert_eq!((&f["schema"], f["db"].as_array().unwrap().len()), (&json!("frame/1"), 1024));
    for (path, media) in [("/api/stream", "text/event-stream"), ("/api/stream?smooth=1", "text/event-stream"), ("/api/audio", "audio/L16; rate=48000; channels=2"), ("/api/iq", "application/octet-stream"),
        ("/api/audio?numbered=1", MEDIA), ("/api/iq?numbered=1", MEDIA)] {
        let (status, body) = w.send("GET", path, "");
        let of = body.content_length().is_none() && body.mime_type() == media.split(';').next();
        let mut some = [0; 4000];
        body.into_reader().read_exact(&mut some).unwrap();
        assert!(status == 200 && of && some.iter().any(|b| *b != 0), "{path}");
    }
    // a block says which samples it holds, and is given again while somebody listens
    let mut heard = w.send("GET", "/api/audio?numbered=1", "").1.into_reader();
    let mut head = [0; HEAD];
    heard.read_exact(&mut head).unwrap();
    let head = Head::read(&head).unwrap();
    let mut samples = vec![0; head.count as usize * 4];
    heard.read_exact(&mut samples).unwrap();
    let (status, again) = w.send("GET", &Piece { run: head.run, first: head.first, count: head.count }.path(), "");
    let media = again.mime_type().unwrap().to_owned();
    let mut again = again.into_with_config().read_to_vec().unwrap();
    let now = Head::read(&again.split_off(again.len() - HEAD)).unwrap();
    assert_eq!((status, media, again, now.run, now.count), (200, MEDIA.to_owned(), head.with(&samples), head.run, 0));
    assert!(now.first >= head.end() && now.at >= head.at, "{now:?}");
    for query in ["", "?run=1&first=0", "?run=1&first=0&count=48001"] { assert_eq!(w.get(&format!("/api/audio/again{query}")), (400, json!({ "error": AGAIN })), "{query}"); }
    // what is over is still there, as a file any program opens
    let (status, body) = w.send("GET", "/api/recording?seconds=0.05", "");
    let file = body.into_with_config().limit(1 << 20).read_to_vec().unwrap();
    let cut = sigmf::read(&file).unwrap();
    assert_eq!((status, cut.runs.iter().map(|r| r.0.count).sum::<u32>(), cut.runs[0].0.rate), (200, 20_000, 400_000));
    assert_eq!((&cut.meta["global"]["core:recorder"], cut.runs.last().unwrap().0.centre), (&json!("waveglass"), w.get("/api/params").1["listen"].as_i64().unwrap()));
    for seconds in ["0", "-1", "x", "NaN", ""] { assert_eq!(w.get(&format!("/api/recording?seconds={seconds}")).0, 400, "{seconds}"); }
    assert_eq!((0..30).map(|_| w.tune("{}").0).max(), Some(429));
    assert_eq!(w.end(), Ok(()));
}

#[test]
fn a_job_is_begun_by_the_server_that_started_the_radio_and_by_nobody_else() {
    let mut w = worker(record("sim"), &[]);
    assert_eq!(w.tune(r#"{"freq":98500000,"rate":2000000,"listen":99100000}"#).0, 200);
    let job = json!({ "start": { "freq": 90_000_000 }, "tuning": { "rate": 4_000_000 } }).to_string();
    let stranger = |r: ureq::RequestBuilder<ureq::typestate::WithBody>| r.config().http_status_as_error(false).build().send(job.as_str()).unwrap().status().as_u16();
    assert_eq!(stranger(ureq::post(format!("{}/api/job", w.base))), 401);
    assert_eq!(stranger(ureq::post(format!("{}/api/job", w.base)).header("X-Waveglass-Worker", "guess")), 401);
    assert_eq!(w.get("/api/params").1["freq"], 98_500_000, "a stranger changed nothing");
    let (status, mut now) = w.send("POST", "/api/job", &job);
    let now: Value = serde_json::from_reader(now.as_reader()).unwrap();
    assert_eq!((status, &now["freq"], &now["rate"]), (200, &json!(90_000_000), &json!(4_000_000)));
    assert_eq!(w.send("POST", "/api/job", r#"{"start":{},"tuning":{"freq":1}}"#).0, 400);
    assert_eq!(w.get("/api/params").1["listen"], 0, "whom the radio played before is not listened to any more");
    assert_eq!(w.end(), Ok(()));
}

#[test]
fn a_stream_with_nothing_to_say_says_that_and_iq_ends() {
    let (fan, now) = (Fan::default(), Duration::from_millis(1));
    /// Takes `left` writes, then the reader has left.
    struct Few(usize, Vec<u8>);
    impl Write for Few {
        fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
            if self.0 == 0 { return Err(std::io::ErrorKind::BrokenPipe.into()); }
            self.0 -= 1;
            self.1.extend(b);
            Ok(b.len())
        }
        fn flush(&mut self) -> std::io::Result<()> { Ok(()) }
    }
    let block = Numbers::new(48_000, 3).block(b"left", 0);
    // whoever asks for no numbers gets the bytes there always were
    for (kind, numbered, want) in [(Kind::Frames, false, [&block[..], b": keepalive\n\n"].concat()), (Kind::Audio, false, [&b"left"[..], &[0; 200]].concat()), (Kind::Audio, true, [&block[..], &[0; HEAD]].concat())] {
        let (r, mut out) = (fan.join(4), Few(2, Vec::new()));
        fan.put(block.clone());
        assert!(flow(&r, kind, numbered, now, &mut out).is_err());
        assert_eq!(out.1, want);
    }
    for (numbered, want) in [(false, b"left".to_vec()), (true, block.clone())] {
        let (r, mut out) = (fan.join(4), Few(9, Vec::new()));
        fan.put(block.clone());
        assert!(flow(&r, Kind::Iq, numbered, now, &mut out).is_ok() && out.1 == want, "made up samples would be heard");
    }
}

#[test]
fn a_radio_that_is_not_there_is_an_answer() {
    let mut w = worker(record("hackrf"), &[("WAVEGLASS_SOAPYSDR", "/nowhere.so"), ("WAVEGLASS_SERVICES", "waveglass-of-no-machine"), ("WAVEGLASS_SCOUT", "0")]);
    let (status, why) = w.get("/readyz");
    assert!(status == 503 && why["device"]["error"].as_str().unwrap().contains("SoapySDR is not installed"), "{why}");
    let f = w.get("/api/spectrum").1;
    assert!(f["error"].as_str().unwrap().contains("SoapySDR is not installed"), "{f}");
    let s = w.get("/api/status").1;
    assert!(s["versions"]["libhackrf"].is_string() && s["services"]["waveglass-of-no-machine"].is_string() && s["station"] != "");
    assert!(w.get("/healthz").1["error"].is_string());
    assert_eq!(w.end(), Ok(()));
}

#[test]
fn what_the_machine_says_is_read_with_a_bound() {
    let sh = |line: &str| vec!["sh".to_owned(), "-c".into(), line.into()];
    let most = Duration::from_millis(300);
    assert_eq!((said(&sh("echo ' x '"), most), said(&sh("sleep 5; echo x"), most), said(&["/nowhere".into()], most), said(&[], most)), ("x".into(), String::new(), String::new(), String::new()));
    let dir = std::env::temp_dir().join(format!("waveglass-host-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    assert_eq!(Host::of(&|_| String::new(), &dir).revision, "dev");
    std::fs::write(dir.join("REVISION"), "abc\n").unwrap();
    assert_eq!(Host::of(&|_| String::new(), &dir).revision, "abc");
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn no_frame_in_time_is_said() {
    let env = |n: &str| if n == RECORD_ENV { record("sim").to_string() } else { String::new() };
    let (radio, _) = radio("a", "driver=sim", &env, &root()).unwrap();
    let server = std::sync::Arc::new(waveglass::http::Server::bind("127.0.0.1:0").unwrap());
    let (url, serving, of) = (format!("http://{}", server.addr()), server.clone(), radio.clone());
    std::thread::spawn(move || serving.serve(&[], move |_| snapshot(&of, Duration::ZERO)));
    let mut said = ureq::get(url).config().http_status_as_error(false).build().call().unwrap();
    let why: Value = serde_json::from_reader(said.body_mut().as_reader()).unwrap();
    assert_eq!((said.status().as_u16(), &why["error"], why["radio"]["viewers"].is_u64()), (503, &json!("no frame within 0 s"), true));
    server.stop();
    assert!(radio.end(Duration::from_secs(10)));
}

#[test]
fn it_refuses_to_start_without_a_server_or_a_record() {
    let start = |secret: &'static str, record: &'static str| {
        let env = move |n: &str| match n { "WAVEGLASS_WORKER_SECRET" => secret, RECORD_ENV => record, _ => "" }.to_owned();
        run("a", "", &env, &root(), std::io::empty(), &mut Vec::new()).unwrap_err()
    };
    assert!(start("", "").contains("waveglass serve"));
    assert!(start("s", "{").starts_with(RECORD_ENV) && start("s", "{}").starts_with("the driver's record"));
}

/// A device through SoapySDR's C interface, made up for the tests of native/radio.
#[test]
fn a_device_is_opened_and_found_through_the_library() {
    let lib = std::env::temp_dir().join(format!("waveglass-worker-soapy-{}.so", std::process::id()));
    assert!(Command::new("cc").args(["-shared", "-fPIC", "-w", "-o"]).arg(&lib).arg(root().join("native/radio/tests/soapy.c")).arg("-lm").status().unwrap().success());
    let rtl = Record::read(&record("rtlsdr")).unwrap();
    let (open, find) = device(&rtl, "driver=fake", lib.to_str().unwrap());
    assert!(open().is_ok());
    assert_eq!(find().unwrap(), json!([{ "driver": "fake", "label": "Fake :: 1", "serial": "0001" }, { "driver": "fake" }]), "and none of its other words");
    let bin = |args: &[&str], library: &str| Command::new(env!("CARGO_BIN_EXE_waveglass")).args(args).env("WAVEGLASS_SOAPYSDR", library).output().unwrap();
    let out = bin(&["find"], lib.to_str().unwrap());
    assert!(out.status.success() && serde_json::from_slice::<Value>(&out.stdout).unwrap()[0]["serial"] == "0001");
    assert!(!bin(&["find"], "/nowhere.so").status.success() && !bin(&["worker"], "").status.success());
    std::env::set_var("WAVEGLASS_SOAPYSDR", &lib);
    assert_eq!(found().unwrap().as_array().unwrap().len(), 2);
    std::fs::remove_file(lib).unwrap();
}

#[test]
fn the_program_is_a_worker_and_ends_with_its_input() {
    let mut p = Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["worker", "a", "driver=sim"]).env("WAVEGLASS_ROOT", root()).env("WAVEGLASS_WORKER_SECRET", "s").env(RECORD_ENV, record("sim").to_string())
        .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    let mut line = String::new();
    let mut out = BufReader::new(p.stdout.take().unwrap()); // held to the end: a program whose reader left dies of its next line
    out.read_line(&mut line).unwrap();
    assert!(line.starts_with(r#"{"waveglass":"worker/1","port":"#), "{line}");
    drop(p.stdin.take());
    assert!(p.wait().unwrap().success());
}

/// The server asks for the switches before a tuning: a program started for that would hold the tuning up.
#[test]
fn what_the_switches_do_is_said_without_starting_a_program() {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("waveglass-switches-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    // the only program there is to find writes down that it ran
    std::fs::write(dir.join("uname"), "#!/bin/sh\necho ran >> \"$0.log\"\necho kernel\n").unwrap();
    std::fs::set_permissions(dir.join("uname"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let ran = || std::fs::read_to_string(dir.join("uname.log")).unwrap_or_default().lines().count();
    let mut p = Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["worker", "a", "driver=sim"]).env("PATH", &dir)
        .env("WAVEGLASS_WORKER_SECRET", "s3cret").env("WAVEGLASS_STATION", "Attic").env(RECORD_ENV, record("sim").to_string()).env("WAVEGLASS_ROOT", root())
        .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    let (mut line, mut out) = (String::new(), BufReader::new(p.stdout.take().unwrap()));
    out.read_line(&mut line).unwrap();
    let port = serde_json::from_str::<Value>(&line).unwrap()["port"].clone();
    let w = Worker { base: format!("http://127.0.0.1:{port}"), input: None, done: None };
    let before = ran();
    assert_eq!(w.get("/api/switches").1["limits"]["switches"][0]["id"], record("sim")["switches"][0]["id"]);
    assert_eq!(ran(), before);
    assert_eq!((w.get("/api/status").1["kernel"].as_str(), ran()), (Some("kernel"), before + 1), "the look at it works");
    drop(p.stdin.take());
    assert!(p.wait().unwrap().success());
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_recording_is_read_without_a_radio() {
    let dir = std::env::temp_dir().join(format!("waveglass-read-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let read = |name: &str, text: &str, more: &[&str]| {
        let file = dir.join(name);
        std::fs::write(&file, text).unwrap();
        let out = Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("read").env("WAVEGLASS_ROOT", root()).arg(&file).args(more).output().unwrap();
        (out.status.success(), serde_json::from_slice::<Value>(&out.stdout).unwrap_or_default(), String::from_utf8(out.stderr).unwrap())
    };
    let (ok, said, _) = read("a.sub", "Filetype: Flipper SubGhz Key File\nFrequency: 433920000\nProtocol: Princeton\nBit: 24\n", &[]);
    assert!(ok && said["claimed"]["protocol"] == "Princeton", "{said}");
    let (ok, said, _) = read("quiet.bin", &"\0".repeat(40_000), &["--format", "cs8", "--rate", "1000000", "--centre", "433920000"]);
    assert!(ok && said["status"] == "no_match" && said["seconds"] == 0.02, "{said}");
    let (ok, said, why) = read("a.cs8", "abcd", &[]);
    assert!(!ok && said["status"] == "error" && why.contains("say the rate and the centre"), "{said} {why}");
    assert!(read("a", "abcd", &["--format", "wav"]).2.contains("there is no format"));
    // from a pipe, and from a file on the standard input: the same answer, more than one piece of it
    let long = vec![0u8; 3_000_001 * 2];
    std::fs::write(dir.join("long.cs8"), &long).unwrap();
    let of = |file: &str, input: Stdio, write: bool| {
        let args = ["read", file, "--format", "cs8", "--rate", "1000000", "--centre", "433920000"];
        let mut p = Command::new(env!("CARGO_BIN_EXE_waveglass")).args(args).env("WAVEGLASS_ROOT", root()).env("TMPDIR", &dir).current_dir(&dir).stdin(input).stdout(Stdio::piped()).spawn().unwrap();
        if write { p.stdin.take().unwrap().write_all(&long).unwrap(); }
        let out = p.wait_with_output().unwrap();
        assert!(out.status.success());
        serde_json::from_slice::<Value>(&out.stdout).unwrap()
    };
    let whole = of("long.cs8", Stdio::null(), false);
    assert_eq!((&whole["status"], &whole["seconds"]), (&"no_match".into(), &3.0.into()));
    assert_eq!((of("-", Stdio::piped(), true), of("-", std::fs::File::open(dir.join("long.cs8")).unwrap().into(), false)), (whole.clone(), whole));
    assert!(std::fs::read_dir(&dir).unwrap().all(|f| !f.unwrap().file_name().to_string_lossy().starts_with("waveglass-read")), "the copy has no name");
    std::fs::remove_dir_all(&dir).unwrap();
    let gone = Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("read").env("WAVEGLASS_ROOT", root()).arg(dir.join("a.sub")).output().unwrap();
    assert!(!gone.status.success() && String::from_utf8(gone.stderr).unwrap().contains("a.sub"));
}

#[test]
fn a_radio_told_to_keep_nothing_says_so() {
    let mut w = worker(record("sim"), &[("WAVEGLASS_KEEP_S", "0")]);
    assert_eq!(w.get("/api/spectrum").0, 200);
    let (status, said) = w.get("/api/recording");
    assert!(status == 404 && said["error"].as_str().unwrap().starts_with("nothing is kept yet"), "{said}");
    assert_eq!(w.end(), Ok(()));
}

#[test]
fn packages_come_whole_or_are_refused() {
    let w = worker(record("sim"), &[]);
    for body in ["", "{", "{}", r#"{"own":[]}"#, r#"{"own":{"a":1}}"#] {
        assert_eq!(w.send("POST", "/api/profiles", body).0, 400, "{body}");
    }
    assert_eq!(w.get("/api/profiles").1["profiles"].as_array().unwrap().len(), shipped());
}
