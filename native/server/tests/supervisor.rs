//! Radios as processes: switched on and off at any moment, killed, broken, two at one device, and none left over.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::registry::Radio;
use waveglass::supervisor::{Device, Process, Supervisor, Times, View, Way, SECRET_HEADER};

const fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}
/// Until a test gives up: an end to a hang, and no measure of how fast anything is.
const LONG: Duration = ms(60_000);
/// Quick where a test waits for the time itself. A worker's start and its answers are events, waited for however busy
/// this computer is: a worker given up for a late answer is started again, and the test then judges the computer.
const QUICK: Times = Times { start: LONG, look: ms(20), answer: LONG, end: ms(300), pause: (ms(20), ms(200)) };

/// examples/worker.rs, built here: `cargo llvm-cov` and `cargo test --test` do not build it.
fn worker() -> PathBuf {
    static BUILT: OnceLock<PathBuf> = OnceLock::new();
    BUILT.get_or_init(|| {
        let me = std::env::current_exe().unwrap(); // <target>/debug/deps/supervisor-<hash>
        let target = me.ancestors().nth(3).unwrap();
        let built = Command::new(env!("CARGO")).args(["build", "--quiet", "--locked", "--example", "worker", "--manifest-path"])
            .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml")).arg("--target-dir").arg(target).status().unwrap();
        assert!(built.success());
        target.join("debug/examples/worker")
    }).clone()
}
fn radio(id: &str, more: Value) -> Radio {
    let mut r = json!({ "id": id, "name": id, "driver": "sim", "enabled": true });
    more.as_object().unwrap().iter().for_each(|(k, v)| r[k] = v.clone());
    serde_json::from_value(r).unwrap()
}
fn real() -> Supervisor {
    let program = worker(); // before the test's clock runs: a cold build takes longer than any wait here
    Supervisor::new(QUICK, move |_| Command::new(&program))
}
fn shell(script: &'static str) -> Supervisor {
    Supervisor::new(QUICK, move |_| { let mut c = Command::new("sh"); c.args(["-c", script]); c })
}
fn until(s: &Supervisor, id: &str, what: impl Fn(&View) -> bool) -> View {
    let end = Instant::now() + LONG;
    loop {
        let v = s.view(id).unwrap();
        if what(&v) { return v; }
        assert!(Instant::now() < end, "{id} stays {v:?}");
        std::thread::sleep(ms(5));
    }
}
fn up(s: &Supervisor, id: &str) -> View {
    until(s, id, |v| v.process == Process::Up)
}
fn get(v: &View, path: &str, secret: Option<&str>) -> (u16, Value) {
    let way = v.way.as_ref().unwrap();
    let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).build().into();
    let mut a = agent.get(format!("{}{path}", way.base)).header(SECRET_HEADER, secret.unwrap_or(&way.secret)).call().unwrap();
    (a.status().as_u16(), serde_json::from_str(&a.body_mut().read_to_string().unwrap()).unwrap())
}
fn answers(v: &View) -> bool {
    std::net::TcpStream::connect(v.way.as_ref().unwrap().base.trim_start_matches("http://")).is_ok()
}
fn pids(mark: &str) -> Vec<String> {
    let out = Command::new("pgrep").args(["-f", mark]).output().unwrap();
    String::from_utf8(out.stdout).unwrap().lines().map(str::to_owned).collect()
}

#[test]
fn the_way_to_a_worker_that_is_printed_says_no_secret() {
    let way = Way { base: "http://127.0.0.1:1".into(), secret: "an invented secret".into() };
    assert_eq!(format!("{way:?}"), "Way { base: \"http://127.0.0.1:1\", .. }");
}

#[test]
fn each_radio_has_its_own_process_tuning_and_secret() {
    let s = real();
    s.apply(&[radio("a", json!({ "start": { "freq": 1 } })), radio("b", json!({})), radio("c", json!({ "enabled": false }))]);
    let (a, b) = (up(&s, "a"), up(&s, "b"));
    assert_eq!((get(&a, "/api/params", None).1["freq"].clone(), get(&b, "/api/params", None).1["freq"].clone()), (json!(1), json!(98_000_000)));
    assert_ne!(a.way, b.way);
    assert_eq!(get(&a, "/api/params", Some(&b.way.as_ref().unwrap().secret)).0, 401);
    assert_eq!((a.device, a.starts, s.view("c").unwrap().process), (Device::Idle, 1, Process::Off));
    assert!(s.view("d").is_none());
    assert!(!serde_json::to_string(&a).unwrap().contains(&a.way.as_ref().unwrap().secret));
}

#[test]
fn a_change_to_one_radio_leaves_the_other_running() {
    let s = real();
    let (a, b) = (radio("a", json!({})), radio("b", json!({})));
    s.apply(&[a.clone(), b.clone()]);
    let (was_a, was_b) = (up(&s, "a"), up(&s, "b"));
    // a tuning kept for later, and a new revision, leave the radio as it runs
    s.apply(&[radio("a", json!({ "start": { "freq": 5 }, "revision": 2 })), b.clone()]);
    std::thread::sleep(ms(100));
    assert_eq!(s.view("a").unwrap().way, was_a.way);
    s.apply(&[radio("a", json!({ "start": { "freq": 5 }, "name": "Attic" })), b.clone()]);
    let now = until(&s, "a", |v| v.process == Process::Up && v.way != was_a.way);
    assert_eq!(get(&now, "/api/params", None).1["freq"], 5);
    assert_eq!(s.view("b").unwrap().way, was_b.way);
    assert!(!answers(&was_a));
    s.apply(&[b]); // a is removed: gone when apply returns
    assert!(s.view("a").is_none() && !answers(&now) && answers(&was_b));
    drop(s);
    assert!(!answers(&was_b));
}

#[test]
fn a_worker_that_is_killed_comes_back_with_its_tuning() {
    let s = real();
    s.apply(&[radio("a", json!({ "start": { "freq": 7 } }))]);
    let was = up(&s, "a");
    let port = was.way.as_ref().unwrap().base.rsplit(':').next().unwrap().to_owned();
    let out = Command::new("lsof").args(["-t", "-sTCP:LISTEN", "-i", &format!("tcp:{port}")]).output().unwrap();
    let pid = String::from_utf8(out.stdout).unwrap().trim().to_owned();
    assert!(Command::new("kill").args(["-9", &pid]).status().unwrap().success());
    let now = until(&s, "a", |v| v.process == Process::Up && v.starts == 2);
    assert_eq!(get(&now, "/api/params", None).1["freq"], 7);
    assert_ne!(now.way, was.way);
}

#[test]
fn a_radio_switched_off_while_it_starts_stays_off_and_leaves_no_process() {
    let s = shell("exec sleep 47.11");
    s.apply(&[radio("a", json!({}))]);
    until(&s, "a", |v| v.process == Process::Starting);
    s.apply(&[radio("a", json!({ "enabled": false }))]);
    assert_eq!(until(&s, "a", |v| v.process == Process::Off).way, None);
    assert_eq!(pids("sleep 47.1[1]"), Vec::<String>::new()); // killed: it does not heed its input
    let s = real();
    for i in 0..40 {
        s.apply(&[radio("a", json!({ "enabled": i % 2 == 0 }))]);
        std::thread::sleep(ms(i % 7));
    }
    until(&s, "a", |v| v.process == Process::Off);
    std::thread::sleep(ms(100));
    assert_eq!(s.view("a").unwrap().process, Process::Off);
}

#[test]
fn a_worker_that_breaks_says_why_and_is_tried_less_and_less_often() {
    let failed = |s: &Supervisor, more: Value| { s.apply(&[radio("a", more)]); until(s, "a", |v| v.process == Process::Failed && v.error.is_some()).error.unwrap() };
    let says = |s: &Supervisor, more: Value, what: &str| { let why = failed(s, more); assert!(why.contains(what), "{why}"); };
    let (s, began) = (shell("echo first >&2; echo 'no such device' >&2; exit 3"), Instant::now());
    let why = failed(&s, json!({}));
    assert!(why.contains("exit status: 3") && why.ends_with("no such device"), "{why}");
    // It is tried again, however slow this computer is, and the pauses grow: 20, 40, 80, 160, 200 ms ... A run
    // longer than the last pause starts them anew, so 500 ms never hold more than 5 starts; 20 ms alone give 25.
    std::thread::sleep(ms(700));
    let starts = until(&s, "a", |v| v.starts >= 3).starts;
    let most = 5 + began.elapsed().as_millis() / 100;
    assert!(u128::from(starts) <= most, "{starts} starts, at most {most}");
    let long = shell("i=0; while [ $i -lt 300 ]; do echo \"žluťoučký kůň $i\" >&2; i=$((i+1)); done; exit 1");
    assert!(failed(&long, json!({})).ends_with("kůň 299"));
    says(&shell("echo hello; sleep 5"), json!({}), "\"hello\" where its port was due");
    says(&shell("echo '{\"waveglass\":\"worker/1\",\"port\":70000}'; sleep 5"), json!({}), "where its port was due");
    says(&real(), json!({ "start": { "volume": 11 } }), "start-up tuning was refused: a tuning is an object");
    let missing = Supervisor::new(QUICK, |_| Command::new("/no/such/worker"));
    says(&missing, json!({}), "does not start");
    let silent = Supervisor::new(Times { start: ms(100), ..QUICK }, |_| { let mut c = Command::new("sleep"); c.arg("5"); c });
    says(&silent, json!({}), "did not say its port in time");
    let closed = shell("exec >&-; exec sleep 5");
    says(&closed, json!({}), "its output closed");
    // it runs and its device does not: said, and the worker stays
    s.apply(&[]);
    let real = real();
    real.apply(&[radio("a", json!({ "start": { "freq": 0 } }))]);
    let v = until(&real, "a", |v| v.device == Device::Failing);
    assert_eq!((v.process, v.error.as_deref()), (Process::Up, Some("there is nothing at 0 Hz")));
    // a port nobody answers at: the worker lives and is deaf
    let deaf = shell("echo '{\"waveglass\":\"worker/1\",\"port\":1}'; exec sleep 5");
    says(&deaf, json!({}), "does not answer");
    // and one that takes the connection and says nothing: nobody waits for it for ever
    let mute = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let script = format!("echo '{{\"waveglass\":\"worker/1\",\"port\":{}}}'; exec sleep 60", mute.local_addr().unwrap().port());
    let mute = Supervisor::new(Times { answer: ms(100), ..QUICK }, move |_| { let mut c = Command::new("sh"); c.args(["-c", &script]); c });
    says(&mute, json!({}), "does not answer: timeout");
}

#[test]
fn one_device_is_one_radios_until_that_one_is_switched_off() {
    let s = real();
    let rtl = |id: &str, on: bool, serial: Option<&str>| {
        let device = serial.map_or(json!({}), |n| json!({ "serial": n }));
        radio(id, json!({ "driver": "rtlsdr", "enabled": on, "device": device }))
    };
    s.apply(&[rtl("a", true, Some("1"))]);
    up(&s, "a");
    s.apply(&[rtl("a", true, Some("1")), rtl("b", true, Some("2")), rtl("c", true, Some("1")), rtl("d", true, None)]);
    up(&s, "b");
    let c = until(&s, "c", |v| v.device == Device::Taken);
    assert!(c.error.unwrap().starts_with("a has this device"));
    until(&s, "d", |v| v.device == Device::Taken); // any of them: it may be a's
    s.apply(&[rtl("a", false, Some("1")), rtl("b", true, Some("2")), rtl("c", true, Some("1")), rtl("d", false, None)]);
    up(&s, "c"); // by itself, once a's process is gone
}

#[test]
fn a_radio_that_waits_for_a_device_or_has_an_order_unread_ends_at_once() {
    let s = real();
    let rtl = |id: &str, name: &str| radio(id, json!({ "driver": "rtlsdr", "name": name }));
    s.apply(&[rtl("a", "A")]);
    up(&s, "a");
    s.apply(&[rtl("a", "A"), rtl("b", "B")]);
    until(&s, "b", |v| v.device == Device::Taken);
    s.apply(&[rtl("a", "A")]);
    assert!(s.view("b").is_none() && up(&s, "a").starts == 1);
    for i in 0..5 {
        s.apply(&[rtl("a", &format!("A{i}"))]);
        s.apply(&[]); // the change before is not worked on first
        assert!(s.view("a").is_none());
    }
}

/// The owner of "a" is held where it asks for its hardware, so the change and the end wait unread together on any
/// machine. "b" is told to end after "a", so once b is gone a has been told too.
#[test]
fn an_end_after_a_change_nobody_read_is_the_last_word() {
    let program = worker();
    let (asked, go) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)));
    let (says, may) = (asked.clone(), go.clone());
    let s = Supervisor::with(QUICK, move |r| {
        while r.id == "a" && !may.load(SeqCst) {
            says.store(true, SeqCst);
            std::thread::sleep(ms(1));
        }
        r.id.clone()
    }, move |_| Ok(Command::new(&program)));
    s.apply(&[radio("a", json!({})), radio("b", json!({}))]);
    let b = up(&s, "b");
    until(&s, "a", |_| asked.load(SeqCst));
    s.apply(&[radio("a", json!({ "name": "changed" })), radio("b", json!({}))]);
    let gone = std::thread::spawn(move || {
        let end = Instant::now() + LONG;
        while answers(&b) && Instant::now() < end {
            std::thread::sleep(ms(5));
        }
        go.store(true, SeqCst);
        !answers(&b)
    });
    s.apply(&[]);
    assert!(gone.join().unwrap(), "b ended while a was still held");
    assert!(s.view("a").is_none());
}

#[test]
fn two_drivers_for_one_hardware_do_not_share_its_device() {
    let program = worker(); // before the test's clock runs, as in `real`
    let s = Supervisor::with(QUICK, |_| "rtlsdr".into(), move |r| if r.driver == "bad" { Err("no record".into()) } else { Ok(Command::new(&program)) });
    let one = |id: &str, driver: &str| -> Radio { serde_json::from_value(json!({ "id": id, "name": id, "driver": driver, "enabled": true })).unwrap() };
    let says = |id: &str, what: &str| {
        let until = Instant::now() + LONG;
        while !s.view(id).unwrap().error.is_some_and(|e| e.contains(what)) {
            assert!(Instant::now() < until, "{:?}", s.view(id));
            std::thread::sleep(ms(10));
        }
    };
    s.apply(&[one("bad", "bad")]);
    says("bad", "no record");
    s.apply(&[one("a", "mine")]);
    up(&s, "a");
    s.apply(&[one("a", "mine"), one("b", "rtlsdr")]);
    says("b", "a has this device");
}
