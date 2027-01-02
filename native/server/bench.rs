//! What the programs cost: one line a figure, by the module it is of. `--check` refuses a figure past
//! its bound (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss.
#[path = "../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::io::{Read, Write};
use std::net::TcpStream;
use std::process::Command;
use std::sync::Arc;
use std::time::Instant;

use serde_json::json;
use waveglass::drivers::Drivers;
use waveglass_radio::crystal::Kept;
use waveglass_rhai::contract::check;
use waveglass::discovery::{beacon, Table};
use waveglass::gate::passes;
use waveglass::gateway::{self, Gateway};
use waveglass::web::{Own, Radios, Web};
use waveglass::guests::Guests;
use waveglass::http::Server;
use waveglass::rooms::Rooms;
use waveglass::front::{digest, Front, Settings};
use waveglass::hub::{Bounds, Hub, Next};
use waveglass::manage;
use waveglass::mcp::{describe, serve, Api};
use waveglass::registry::{From, Radio, Registry};
use waveglass::supervisor::{self, Process, Supervisor};
use waveglass::remote::{proof, public};
use waveglass::rendezvous::{self, Desk, Times};

/// The fastest of `n` runs, in milliseconds: the others measure the machine's other work.
fn fastest(n: usize, mut run: impl FnMut()) -> f64 {
    (0..n).map(|_| {
        let t = Instant::now();
        run();
        t.elapsed().as_secs_f64() * 1e3
    }).fold(f64::INFINITY, f64::min)
}

fn root_of() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// What a `decode` job costs: the radio's decoder, which runs because the job reads the frames, and the job's own part.
fn decoding(figure: &mut impl FnMut(&str, f64, f64)) {
    use spectrum_core::block::{Block, Format};
    use waveglass_dsp::{devices::Devices, sim::Sim, C32};
    const RATE: u32 = 2_000_000;
    const SECONDS: usize = 5;
    let read = |text: &str| serde_json::from_str::<serde_json::Value>(text).expect("JSON");
    let protocols = read(include_str!("../../server/protocols.json"));
    let mut air = Sim::new(&read(include_str!("../../sim/stations.json")), &protocols, 7).expect("the simulated band");
    air.tune(434_000_000, RATE);
    let mut iq = vec![C32::new(0.0, 0.0); RATE as usize * SECONDS];
    iq.chunks_mut(65_536).for_each(|part| air.read(part));
    let records = protocols["protocols"].as_array().expect("a list").clone();
    let took = fastest(5, || {
        let (mut d, mut heard, mut readings) = (Devices::new(RATE, records.clone()).expect("the rate is taken"), 0, 0);
        for part in iq.chunks(65_536) {
            let block = Block { source: 0, epoch: 0, first: heard as u64, count: part.len() as u32, rate: RATE, centre: 434_000_000, format: Format::F32 };
            heard += part.len();
            readings += d.process(&block, part, heard as f64 / f64::from(RATE));
        }
        assert!(readings > 0, "a device was heard");
    });
    // 80 ms, 8 % of one core, on an M-series Mac at work on other things; past a quarter of a core here, two radios
    // would fill a small computer several times slower
    figure("native/server/jobs/decode.rs: decoding at 2 MS/s, ms of one core for a second (10 ms are 1 %)", took / SECONDS as f64, 250.0);
    // ten times a second a frame brings the whole table: 64 devices with 32 readings each, and 4000 are kept
    let job: waveglass::jobs::Job = serde_json::from_value(json!({ "kind": "decode", "tuning": { "freq": 433_920_000, "rate": RATE }, "keep": { "readings": 4000 } })).expect("a job");
    let mut kept = (waveglass::jobs::decode::KIND.keeper)(&job);
    let table = |t: f64| {
        let trend: Vec<_> = (0..32).map(|n| json!({ "at": t - f64::from(n), "values": { "temperature": 21.5, "humidity": 40, "channel": 2, "battery_ok": true } })).rev().collect();
        let devices: Vec<_> = (1..=64).map(|n| json!({ "device": n, "protocol": "nexus-th", "hz": 433_920_000, "level_db": -35.2, "snr_db": 14.1, "first": 1.0, "last": t, "trend": trend })).collect();
        format!("data: {}\n\n", json!({ "t": t, "freq": 433_920_000, "rate": RATE, "db": vec![-81.2; 1024], "devices": { "devices": devices } }))
    };
    for n in 1..100 { kept.take(waveglass::jobs::Frame::read(table(f64::from(n) * 32.0).as_bytes()).expect("a frame")); }
    let event = table(3_200.0);
    figure("native/server/jobs/decode.rs: a frame with a full table beside 4000 readings", fastest(50, || {
        kept.take(waveglass::jobs::Frame::read(event.as_bytes()).expect("a frame"));
        assert_eq!(kept.last(3_200.0).expect("a frame came")["readings"], 4000);
    }), 30.0);
}

/// What the entrance costs a request where listening needs a key: the same question to a server that asks for none, and
/// with a key, with a session, and beside who tries wrong ones.
fn entrance(figure: &mut impl FnMut(&str, f64, f64), dir: &std::path::Path) {
    use waveglass::entrance::{Entrance, Tries, ADDRESSES};
    let (listen, token) = ("a listening key of the bench", "a tuning token of the bench");
    let serving = |entrance: Entrance| {
        let own = Own::open("driver=sim", "attic", false, &Drivers::new(root_of().join("drivers"), dir.join("drivers")), &|_| String::new(), root_of()).expect("a simulated radio");
        let web = Web { radios: Radios::Own(Box::new(own)), page: None, root: root_of(), origins: Vec::new(), presses: None, entrance };
        let server = Arc::new(Server::bind("127.0.0.1:0").expect("a port"));
        let (url, serving) = (format!("http://{}", server.addr()), server.clone());
        std::thread::spawn(move || serving.serve(&[], move |asked| web.answer(asked)));
        (url, server)
    };
    let (open, first) = serving(Entrance::default());
    let (closed, second) = serving(Entrance::with("key", &digest(listen), token, &digest("key"), Default::default()).expect("an entrance"));
    let sent = json!({ "key": listen }).to_string();
    let entered = ureq::post(format!("{closed}/api/enter")).header("Content-Type", "application/json").send(sent).expect("it answers");
    let cookie = entered.headers()["set-cookie"].to_str().expect("a cookie").split(';').next().expect("its value").to_owned();
    let took = |url: &str, name: &str, value: &str| fastest(300, || {
        let asked = ureq::get(format!("{url}/api/params")).header(name, value).call().expect("it answers");
        assert_eq!(asked.status(), 200);
    });
    let without = took(&open, "X-Nothing", "");
    figure("native/server/entrance.rs: more than an open request, with the listening key", took(&closed, "Authorization", &format!("Bearer {listen}")) - without, 5.0);
    figure("native/server/entrance.rs: more than an open request, with a session", took(&closed, "Cookie", &cookie) - without, 5.0);
    let (began, times) = (Instant::now(), Default::default());
    figure("native/server/entrance.rs: a wrong key from each of as many addresses again as are remembered", fastest(5, || {
        let mut tries = Tries::default();
        for n in 0..2 * ADDRESSES as u32 {
            assert!(tries.look(std::net::Ipv4Addr::from(n).into(), "wrong", began, &times, |_| None::<()>).is_ok());
        }
        assert_eq!(tries.len(), ADDRESSES);
    }), 100.0);
    first.stop();
    second.stop();
}

/// A server whose radios never come up: what is left is the runner's own work.
struct Nowhere;
impl waveglass::runner::Reach for Nowhere {
    fn view(&self, _: &str) -> Option<supervisor::View> {
        None
    }
    fn record(&self, _: &Radio) -> Result<serde_json::Value, String> {
        Err("no driver here".into())
    }
    fn readers(&self, _: &str) -> usize {
        0
    }
    fn listeners(&self, _: &str) -> usize {
        0
    }
    fn read(&self, _: &str) -> Option<waveglass::hub::Reader> {
        None
    }
    fn tune(&self, _: &Radio, _: &serde_json::Value) -> waveglass::runner::Tuned {
        waveglass::runner::Tuned::Again("nobody is there".into())
    }
    fn step(&self, radio: &Radio, step: &serde_json::Value) -> waveglass::runner::Tuned {
        self.tune(radio, step)
    }
}

fn main() {
    let mut wrong = 0;
    let mut figure = |name: &str, ms: f64, bound: f64| {
        println!("{name}: {ms:.3} ms{}", if ms <= bound { "" } else { "  <- past its bound" });
        wrong += usize::from(ms > bound);
    };
    let api = Api::new("", "", "");
    let ask = |method: &str, params| format!("{}\n", json!({ "id": 1, "method": method, "params": params }));
    let say = |text: &str| {
        let mut out = Vec::new();
        serve(&api, text.as_bytes(), &mut out).expect("it answers");
        assert!(out.len() > 50);
    };
    let tools = ask("tools/list", json!({}));
    figure("native/server/mcp.rs: tools/list", fastest(200, || say(&tools)), 5.0);
    let station = ask("tools/call", json!({ "name": "entity", "arguments": { "kind": "station", "id": "99-1-mhz" } }));
    figure("native/server/mcp.rs: entity, one station", fastest(200, || say(&station)), 5.0);
    let audio: Vec<[f32; 2]> = (0..480_000).map(|i| [(i as f32 * 0.1).sin() / 2.0; 2]).collect();
    figure("native/server/mcp.rs: listen, 10 s of audio described", fastest(5, || { describe(&audio).expect("audio"); }), 1000.0);
    let schema = serde_json::from_str(include_str!("../../server/remote-radio.schema.json")).expect("a schema");
    let about = json!({ "schema": "waveglass-remote-radio/1", "id": "attic", "name": "Attic", "driver": "sim", "device": "Simulated radio",
        "simulated": true, "covers": [1, 6000], "modes": ["wfm", "nfm", "am"], "listen": "all", "tune": "key" });
    figure("native/rhai/contract.rs: a radio's record checked", fastest(200, || check(&about, &schema, "the radio").expect("it matches")), 1.0);
    figure("native/server/log.rs: 1000 lines nobody keeps", fastest(50, || (0..1000).for_each(|i| waveglass::log::line(std::io::sink(), format_args!("remote: {i}")))), 5.0);
    // a stranger's request is judged before anything else is done with it
    figure("native/server/gate.rs: 1000 paths judged", fastest(50, || {
        for i in 0..500 {
            assert!(passes("POST", &format!("/radios/attic-{i}/call")).is_some());
            assert!(passes("POST", &format!("/radios/../{i}/call")).is_none());
        }
    }), 5.0);
    let server = Arc::new(Server::bind("127.0.0.1:0").expect("a port"));
    let (at, serving) = (server.addr(), server.clone());
    std::thread::spawn(move || serving.serve(&[], |_| (200, Some("{}".into()))));
    let rooms = Rooms::new(std::time::Duration::ZERO, std::time::Duration::from_secs(90));
    let item = json!({ "after": 0, "say": ["x".repeat(2000)] }).to_string();
    figure("native/server/rooms.rs: a frame said and heard", fastest(200, || {
        for side in [0, 1] {
            assert_eq!(rooms.exchange("0123456789abcdef0123456789abcdef", side, &item, None).0, 200);
        }
    }), 5.0);
    figure("native/server/http.rs: a request and its answer", fastest(100, || {
        let mut to = TcpStream::connect(at).expect("it listens");
        to.write_all(b"GET / HTTP/1.1\r\n\r\n").expect("it reads");
        let mut said = String::new();
        to.read_to_string(&mut said).expect("it answers");
        assert!(said.ends_with("{}"));
    }), 20.0);
    server.stop();
    let desk = Arc::new(Desk::new("", Times::default()).expect("a desk"));
    let server = Arc::new(Server::bind("127.0.0.1:0").expect("a port"));
    let (at, serving) = (server.addr(), server.clone());
    std::thread::spawn(move || rendezvous::serve(&serving, desk));
    figure("native/server/rendezvous.rs: the list of radios", fastest(100, || {
        let mut to = TcpStream::connect(at).expect("it listens");
        to.write_all(b"GET /radios HTTP/1.1\r\n\r\n").expect("it reads");
        let mut said = String::new();
        to.read_to_string(&mut said).expect("it answers");
        assert!(said.contains("radios"));
    }), 20.0);
    server.stop();
    // each beacon of the network, forged ones too
    let table = Table::default();
    let said = json!({ "id": "attic", "name": "Attic", "driver": "sim", "device": "Simulated radio", "simulated": true, "frame": "frame/1", "tune_needs_token": false });
    let raw = beacon(&said, 8073).expect("a beacon");
    figure("native/server/discovery.rs: a beacon heard", fastest(200, || {
        assert!(table.hear(&raw, [127, 0, 0, 1].into(), Instant::now()));
    }), 1.0);
    let gateway = Gateway::new(&["http://127.0.0.1:9"], Arc::new(Table::default()), gateway::Times::default()).expect("a gateway");
    figure("native/server/gateway.rs: the bridges listed", fastest(200, || assert_eq!(gateway.bridges().len(), 1)), 1.0);
    let sdp = format!("v=0\r\na=fingerprint:sha-256 AA\r\n{}", "a=candidate:1 1 udp 9 192.0.2.7 5 typ srflx raddr 192.0.2.8 rport 5\r\n".repeat(20));
    figure("native/server/remote.rs: an answer proven and cleared of addresses", fastest(200, || {
        assert!(proof("correct horse battery", "radio", &sdp).len() == 64 && !public(&sdp).contains("192.0.2.8"));
    }), 5.0);
    let dir = std::env::temp_dir().join(format!("waveglass-bench-profiles-{}", std::process::id()));
    let profiles = waveglass::profiles::Profiles::open(dir.clone()).expect("a folder");
    let package = include_str!("../../docs/examples/profiles/voice-narrow.rhai");
    figure("native/rhai/profile.rs: a package evaluated on the shipped ones", fastest(50, || { waveglass_rhai::profile::registry("here", &waveglass_profile::shipped(), &[("a".to_owned(), package.to_owned())].into()).expect("it holds"); }), 100.0);
    waveglass::modules::told(100.0).expect("a frequency"); // the modules are read once
    figure("native/server/modules.rs: the module of a frequency, a hundred times", fastest(50, || {
        for i in 0..100 {
            assert!(waveglass::modules::told(1.0 + f64::from(i) * 59.0).is_ok());
        }
    }), 20.0);
    let with_own = waveglass_profile::Registry::shipped().profiles().count() + 1;
    figure("native/server/profiles.rs: a package checked, kept and read again", fastest(50, || {
        let (own, file) = profiles.with(package, true).expect("it holds");
        profiles.keep(&own, &file).expect("a disk");
        assert_eq!(profiles.read().0.profiles().count(), with_own);
    }), 300.0);
    let _ = std::fs::remove_dir_all(&dir);
    let file = std::env::temp_dir().join(format!("waveglass-bench-guests-{}.json", std::process::id()));
    let guests = Guests::new(&file.to_string_lossy());
    let last = (0..waveglass::guests::MOST).map(|i| guests.add(&format!("g{i}"), true, None).expect("a guest").key).collect::<Vec<_>>().pop().expect("a guest");
    figure("native/server/guests.rs: a caller looked up on a full list", fastest(200, || assert!(guests.who(|k| k == last).is_some())), 10.0);
    let _ = std::fs::remove_file(&file);
    figure("native/server/main.rs and native/server/lib.rs: the program starts", fastest(10, || {
        assert_eq!(Command::new(env!("CARGO_BIN_EXE_waveglass")).output().expect("it runs").status.code(), Some(2));
    }), 200.0);
    // one frame of 4096 bins to every reader a radio takes
    let bounds = Bounds { readers: 64, queue: 8, patience: 100 };
    let (tell, frames) = std::sync::mpsc::channel::<Vec<u8>>();
    let frames = std::sync::Mutex::new(frames);
    let hub = Hub::new(bounds, move |feed| while frames.lock().expect("the frames").recv().is_ok_and(|f| feed.put(f)) {});
    let readers: Vec<_> = (0..64).map(|_| hub.join().expect("a seat")).collect();
    figure("native/server/hub.rs: a frame to 64 readers", fastest(200, || {
        tell.send(vec![b'x'; 30_000]).expect("the hub");
        readers.iter().for_each(|r| assert!(matches!(r.next(std::time::Duration::from_secs(1)), Next::Item { .. })));
    }), 5.0);
    let dir = std::env::temp_dir().join(format!("waveglass-bench-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("a folder");
    let registry = Registry::open(dir.join("radios.json"));
    let radio = |n: usize| -> Radio { serde_json::from_value(json!({ "id": format!("r-{n}"), "name": "Attic", "driver": "sim", "start": { "freq": 98_000_000 } })).expect("a radio") };
    let all = registry.change(From::Nothing, |all| { all.radios = (0..32).map(radio).collect(); Ok(()) }).expect("it is kept");
    let mut at = all.radios[7].revision;
    figure("native/server/registry.rs: a change of one of 32 radios, on the disk", fastest(20, || {
        let now = registry.change(From::One("r-7", at), |all| { let r = all.find_mut("r-7")?; r.enabled = !r.enabled; Ok(()) }).expect("it is kept");
        at = now.radios[7].revision;
    }), 500.0);
    let shipped = json!({ "hackrf": include_str!("../../drivers/hackrf.json") });
    let source = "compose([base(\"hackrf\"), #{ label: \"Attic\" }])";
    figure("native/rhai/driver.rs: a script on a shipped record, run and checked", fastest(50, || {
        assert_eq!(waveglass_rhai::driver::read("attic.rhai", source, shipped.as_object().expect("records"), &serde_json::Map::new()).expect("a record")["label"], "Attic");
    }), 10.0);
    let drivers = Drivers::new(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../drivers"), dir.join("drivers"));
    let mine = include_str!("../../examples/drivers/hackrf-behind-lna.rhai");
    figure("native/server/drivers.rs: a driver of one's own is read", fastest(50, || {
        assert_eq!(drivers.read("mine.rhai", mine).expect("a record")["switches"], json!([]));
    }), 10.0);
    // a job reads each frame of its radio, ten a second: 16 times the bins a radio sends
    let event = format!("data: {}\n\n", json!({ "t": 1.5, "freq": 433_920_000, "rate": 2_000_000, "floor": -81.2, "peaks": (0..40).map(|i| json!({ "hz": 433_000_000 + i, "db": -20 - i, "name": null })).collect::<Vec<_>>(), "db": vec![-81.2; 16_384] }));
    let watch: waveglass::jobs::Job = serde_json::from_value(json!({ "kind": "watch", "tuning": { "freq": 433_920_000 } })).expect("a job");
    let mut watched = (waveglass::jobs::watch::KIND.keeper)(&watch);
    figure("native/server/jobs/watch.rs: what a job keeps of a frame of 16384 bins", fastest(200, || {
        let frame = waveglass::jobs::Frame::read(event.as_bytes()).expect("a frame");
        watched.take(frame);
        assert_eq!(watched.last(0.0).expect("a look")["strongest"]["dbfs"], -20.0);
    }), 5.0);
    let listen: waveglass::jobs::Job = serde_json::from_value(json!({ "kind": "listen", "tuning": { "listen": 433_920_000, "parameters": { "width": 200_000 } } })).expect("a job");
    let mut heard = (waveglass::jobs::listen::KIND.keeper)(&listen);
    figure("native/server/jobs/listen.rs: how the station is in a frame of 16384 bins", fastest(200, || {
        heard.take(waveglass::jobs::Frame::read(event.as_bytes()).expect("a frame"));
        assert_eq!(heard.last(0.0).expect("a look")["station"]["dbfs"], -81.2);
    }), 5.0);
    decoding(&mut figure);
    // a scan reads as many, each of another window, and answers the list of radios from all it found
    let scan: waveglass::jobs::Job = serde_json::from_value(json!({ "kind": "scan", "tuning": { "rate": 2_000_000 }, "from": 400_000_000, "to": 480_000_000, "look_ms": 200 })).expect("a job");
    let mut scanned = (waveglass::jobs::scan::KIND.keeper)(&scan);
    let mut at = 0.0;
    let mut look = || {
        let freq = scanned.centre().expect("a middle") as f64;
        at += 0.3;
        let event = format!("data: {}\n\n", json!({ "t": at, "freq": freq, "rate": 2_000_000, "floor": -90.0, "db": vec![-90.0; 1024],
            "peaks": (0..40).map(|i| json!({ "hz": freq - 800_000.0 + f64::from(i) * 40_000.0, "db": -50, "name": null })).collect::<Vec<_>>() }));
        scanned.take(waveglass::jobs::Frame::read(event.as_bytes()).expect("a frame"));
    };
    (0..400).for_each(|_| look());
    figure("native/server/jobs/scan.rs: a look while the signals of 80 MHz are known", fastest(50, look), 10.0);
    figure("native/server/jobs/scan.rs: what the list of radios says of it", fastest(50, || assert!(scanned.last(at).expect("a look")["found"].as_u64() > Some(100))), 20.0);
    let levels: Vec<f64> = (0..1024).map(|i| -80.0 - f64::from(i % 7)).collect();
    figure("native/server/jobs/watch.rs: 100 frames of 1024 bins as rows of 64", fastest(100, || (0..100).for_each(|_| assert_eq!(waveglass::jobs::watch::row(std::hint::black_box(&levels), 64).len(), 64))), 5.0);
    let job: waveglass::jobs::Job = serde_json::from_value(json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "switches": { "biastee": false } } })).expect("a job");
    let record = serde_json::from_str(include_str!("../../drivers/rtlsdr.json")).expect("a record");
    figure("native/server/jobs.rs: 1000 jobs judged before they run", fastest(50, || (0..1000).for_each(|_| waveglass::jobs::guard(&job, &record).expect("it may run"))), 20.0);
    let radios: Vec<Radio> = (0..32).map(|n| { let mut r = radio(n); (r.enabled, r.job) = (true, Some(job.clone())); r }).collect();
    let runner = waveglass::runner::Runner::new(Arc::new(Nowhere), waveglass::runner::Times::default());
    figure("native/server/runner.rs: the jobs of 32 radios begin and end", fastest(20, || {
        runner.apply(&radios, None);
        assert_eq!(runner.told("r-31").expect("a job")["state"], "starting");
        runner.apply(&[], None);
    }), 200.0);
    let mut watch = waveglass::watch::Watch::default();
    let peaks: Vec<_> = (0..40).map(|i| json!({ "hz": 97_000_000 + i * 100_000, "db": -20 - i })).collect();
    let frame = json!({ "freq": 100_000_000, "rate": 8_000_000, "rbw": 1000, "floor": -90, "simulated": true, "peaks": peaks });
    figure("native/server/watch.rs: a frame of 40 peaks taken", fastest(200, || watch.take(&frame)), 1.0);
    let block = vec![0u8; 1 << 16];
    figure("native/server/ws.rs: 64 KiB packed for a reader", fastest(200, || assert_eq!(waveglass::ws::packed(2, &[&block]).len(), (1 << 16) + 10)), 1.0);
    // the smallest worker there is (examples/worker.rs), so the figure is the supervisor's own
    let me = std::env::current_exe().expect("this program");
    let target = me.ancestors().nth(3).expect("the folder of the build").to_owned();
    let built = Command::new(env!("CARGO")).args(["build", "--quiet", "--locked", "--example", "worker", "--example", "whole", "--manifest-path"])
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml")).arg("--target-dir").arg(&target).status().expect("cargo");
    assert!(built.success());
    let worker = target.join("debug/examples/worker");
    // one second of sound through two real peers, twice side by side: what is over that second is the connection's and the end's
    figure("native/server/examples/whole.rs: a recording of a second over an easy line", fastest(1, || {
        let said = Command::new(target.join("debug/examples/whole")).args(["seconds=1", "delay=5-15", "loss=0"]).output().expect("it runs");
        assert!(said.status.success() && String::from_utf8_lossy(&said.stdout).contains("\"whole_files\":1"));
    }), 15_000.0);
    let supervisor = Supervisor::new(supervisor::Times::default(), move |_| Command::new(&worker));
    let mut one = radio(0);
    figure("native/server/supervisor.rs and native/server/examples/worker.rs: a radio starts", fastest(5, || {
        for on in [true, false] {
            one.enabled = on;
            supervisor.apply(std::slice::from_ref(&one));
            while supervisor.view("r-0").is_none_or(|v| (v.process == Process::Up) != on) {
                std::thread::sleep(std::time::Duration::from_millis(1));
            }
        }
    }), 2000.0);
    let root = root_of();
    let set = Settings { protocols: Arc::new(waveglass::protocols::Protocols::new(root.clone(), dir.join("protocols"))), profiles: Arc::new(waveglass::profiles::Profiles::open(dir.join("profiles")).expect("a folder")), page: dir.join("index.html"), drivers: Arc::new(Drivers::new(root.join("drivers"), dir.join("drivers"))), root, origins: Vec::new(), presses: None, token: String::new(), entrance: Default::default(), admin: digest("key"), find: Box::new(|| Command::new("true")) };
    let front = Front::new(set, registry, supervisor);
    let server = Arc::new(Server::bind("127.0.0.1:0").expect("a port"));
    let (url, serving) = (format!("http://{}", server.addr()), server.clone());
    std::thread::spawn(move || serving.serve(&[], move |asked| front.answer(asked, None)));
    let desk = manage::Server { url, key: "key".into() };
    figure("native/server/front.rs and native/server/manage.rs: 32 radios listed", fastest(50, || {
        assert_eq!(desk.run(&["list"]).expect("it answers").lines().count(), 32);
    }), 100.0);
    server.stop();
    let crystals = waveglass::crystals::Crystals::new(&dir.join("crystals"), "attic", "sim", "serial=1");
    figure("native/server/crystals.rs: a correction kept and read", fastest(50, || {
        crystals.write("sim 1", -1_500).expect("it is kept");
        assert_eq!(crystals.read("sim 1"), Ok(-1_500));
    }), 100.0);
    let folder = dir.join("protocols/weather/cellar-meter");
    std::fs::create_dir_all(&folder).expect("a folder");
    for name in ["protocol.rhai", "panel.rhai"] {
        std::fs::copy(root_of().join("examples/protocols/weather/cellar-meter").join(name), folder.join(name)).expect("the example");
    }
    let protocols = waveglass::protocols::Protocols::new(root_of(), dir.join("protocols"));
    figure("native/server/protocols.rs, with native/rhai/record.rs and native/rhai/panel.rs: one's own beside the shipped", fastest(5, || {
        let all = protocols.read().expect("they are read");
        assert!(all.left_out.is_empty() && all.records.len() > 30);
    }), 2000.0);
    let own = Own::open("driver=sim", "attic", false, &Drivers::new(root_of().join("drivers"), dir.join("drivers")), &|_| String::new(), root_of()).expect("a simulated radio");
    let web = Arc::new(Web { radios: Radios::Own(Box::new(own)), page: None, root: root_of(), origins: Vec::new(), presses: None, entrance: Default::default() });
    let server = Arc::new(Server::bind("127.0.0.1:0").expect("a port"));
    let (url, serving) = (format!("http://{}/api/params", server.addr()), server.clone());
    std::thread::spawn(move || serving.serve(&[], move |asked| web.answer(asked)));
    figure("native/server/web.rs: a radio's tuning asked", fastest(100, || assert_eq!(ureq::get(&url).call().expect("it answers").status(), 200)), 100.0);
    server.stop();
    entrance(&mut figure, &dir);
    std::fs::remove_dir_all(&dir).expect("the bench's own folder");
    let record = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../drivers/sim.json")).expect("a record");
    figure("native/server/worker.rs: a radio's process starts, says its port and ends", fastest(5, || {
        let mut p = Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["worker", "a", "driver=sim"]).env("WAVEGLASS_ROOT", root_of()).env("WAVEGLASS_WORKER_SECRET", "s").env("WAVEGLASS_DRIVER_RECORD", &record)
            .stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::piped()).spawn().expect("it starts");
        let mut byte = [0];
        p.stdout.take().expect("its output").read_exact(&mut byte).expect("it says its port");
        drop(p.stdin.take());
        assert!(p.wait().expect("it ends").success());
    }), 1000.0);
    if std::env::args().any(|a| a == "--check") && wrong > 0 {
        std::process::exit(1);
    }
}
