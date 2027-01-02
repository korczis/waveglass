//! The MCP server as an agent drives it: the program itself over stdio, against the simulated
//! radio's server, and against a stand-in for the answers a healthy radio never gives.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::collections::BTreeSet;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use spectrum_core::sound::{Numbers, MEDIA};
use waveglass::mcp::{describe, fresh_frame, missing, serve, stereo, tuning, Api, PROTOCOL};

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");

fn read(file: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(format!("{ROOT}/server/{file}")).unwrap()).unwrap()
}

/// A child stopped when the test ends, however it ends.
struct Running(Child);
impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// `waveglass mcp`, one request at a time.
struct Agent {
    child: Running,
    to: Option<ChildStdin>,
    from: BufReader<ChildStdout>,
    id: u64,
}
impl Agent {
    fn new(url: &str, env: &[(&str, &str)]) -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("mcp").env("WAVEGLASS_URL", url)
            .envs(env.iter().copied()).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        let (to, from) = (child.stdin.take(), BufReader::new(child.stdout.take().unwrap()));
        Self { child: Running(child), to, from, id: 0 }
    }
    fn say(&mut self, line: &str) {
        writeln!(self.to.as_mut().unwrap(), "{line}").unwrap();
    }
    fn hear(&mut self) -> Value {
        let mut line = String::new();
        self.from.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    }
    fn ask(&mut self, method: &str, params: Value) -> Value {
        self.id += 1;
        self.say(&json!({ "jsonrpc": "2.0", "id": self.id, "method": method, "params": params }).to_string());
        let told = self.hear();
        assert_eq!(told["id"], self.id);
        told
    }
    fn tool(&mut self, name: &str, args: Value) -> Result<Value, String> {
        let told = self.ask("tools/call", json!({ "name": name, "arguments": args }))["result"].clone();
        let text = told["content"][0]["text"].as_str().unwrap();
        // the value stands beside its text whenever it is an object, and never beside a refusal
        let value = serde_json::from_str::<Value>(text).ok().filter(|v| v.is_object() && told["isError"] == false);
        assert_eq!(told.get("structuredContent"), value.as_ref(), "{name}");
        if told["isError"] == true { Err(text.into()) } else { Ok(serde_json::from_str(text).unwrap()) }
    }
    /// The tool's first answer that `wanted` takes, within `s` seconds.
    fn until(&mut self, s: u64, name: &str, wanted: impl Fn(&Result<Value, String>) -> bool) -> Result<Value, String> {
        let end = Instant::now() + Duration::from_secs(s);
        loop {
            let told = self.tool(name, json!({}));
            if wanted(&told) || Instant::now() > end {
                return told;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
    /// Its input ends: it ends too, and well.
    fn end(mut self) {
        drop(self.to.take());
        assert!(self.child.0.wait().unwrap().success());
    }
}

/// A stand-in radio: what it answers for a path, and the requests it got.
struct Fake {
    url: String,
    got: Arc<Mutex<Vec<String>>>,
}
impl Fake {
    /// `answers(path)` gives the status and the body; `cut` promises more bytes than it sends.
    fn new(cut: bool, answers: impl Fn(&str) -> (u16, Vec<u8>) + Send + 'static) -> Self {
        Self::of("application/json", cut, answers)
    }
    /// One that says what its answers are.
    fn typed(media: &'static str, answers: impl Fn(&str) -> (u16, Vec<u8>) + Send + 'static) -> Self {
        Self::of(media, false, answers)
    }
    fn of(media: &'static str, cut: bool, answers: impl Fn(&str) -> (u16, Vec<u8>) + Send + 'static) -> Self {
        let on = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", on.local_addr().unwrap());
        let got = Arc::new(Mutex::new(Vec::new()));
        let log = got.clone();
        std::thread::spawn(move || {
            for stream in on.incoming() {
                let mut stream = stream.unwrap();
                let mut lines = BufReader::new(stream.try_clone().unwrap());
                let (mut head, mut size) = (String::new(), 0);
                loop {
                    let mut line = String::new();
                    if lines.read_line(&mut line).unwrap() == 0 || line.trim().is_empty() {
                        break;
                    }
                    if let Some(n) = line.to_lowercase().strip_prefix("content-length:") {
                        size = n.trim().parse().unwrap();
                    }
                    head += &line;
                }
                let mut body = vec![0; size];
                lines.read_exact(&mut body).unwrap();
                let path = head.split(' ').nth(1).unwrap_or_default().to_string();
                log.lock().unwrap().push(head + String::from_utf8(body).unwrap().as_str());
                let (status, body) = answers(path.split('?').next().unwrap());
                let length = body.len() + if cut { 100 } else { 0 };
                let _ = write!(stream, "HTTP/1.1 {status} X\r\nContent-Type: {media}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n");
                let _ = stream.write_all(&body);
            }
        });
        Self { url, got }
    }
    fn last(&self) -> String {
        self.got.lock().unwrap().last().unwrap().clone()
    }
}
fn ok(v: Value) -> (u16, Vec<u8>) {
    (200, v.to_string().into_bytes())
}

#[test]
fn an_agent_drives_the_simulated_radio() {
    let state = std::env::temp_dir().join(format!("waveglass-mcp-{}", std::process::id()));
    std::fs::create_dir_all(&state).unwrap();
    std::fs::write(state.join("radios.json"), json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": [{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true }] }).to_string()).unwrap();
    let mut sim = Running(Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("serve").env("WAVEGLASS_ROOT", ROOT).env("WAVEGLASS_STATE", &state).env("WAVEGLASS_PORT", "0")
        .stdout(Stdio::piped()).spawn().unwrap());
    let mut line = String::new();
    let mut out = BufReader::new(sim.0.stdout.take().unwrap()); // held to the end: a program whose reader left dies of its next line
    out.read_line(&mut line).unwrap();
    let url = line.split(' ').find(|w| w.starts_with("http://")).expect("the server says where it listens").to_string();
    let mut a = Agent::new(&format!("{url}/"), &[]);

    // the handshake
    assert_eq!(a.ask("initialize", json!({ "protocolVersion": PROTOCOL }))["result"]["serverInfo"]["name"], "waveglass");
    a.say(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#);
    assert_eq!(a.ask("ping", json!({}))["result"], json!({}));
    assert_eq!(a.ask("tools/list", json!({}))["result"]["tools"], read("mcp.json")["tools"]);

    // tuning: in megahertz, each refusal in the radio's own words
    a.until(20, "status", |s| s.is_ok()).unwrap(); // the radio is a process that starts
    assert_eq!(a.tool("status", json!({})).unwrap()["simulated"], true);
    assert_eq!(a.tool("bridges", json!({})).unwrap()["bridges"].as_array().unwrap().len(), 1);
    let p = a.tool("tune", json!({ "freq_mhz": 98.5, "span_mhz": 8, "lna": 16, "vga": 20, "amp": false, "fft": 4096,
        "deemph": 50, "listen_mhz": 99.1, "blend": false })).unwrap();
    assert_eq!((&p["freq"], &p["listen"], &p["lna"], &p["blend"]), (&json!(98_500_000), &json!(99_100_000), &json!(16), &json!(false)));
    assert!(a.tool("tune", json!({ "freq_mhz": 0.001 })).unwrap_err().contains("freq"));
    let p = a.tool("tune", json!({ "ppm": -1.5 })).unwrap();
    assert_eq!((&p["ppm"], &p["freq"]), (&json!(-1.5), &json!(98_500_000)), "the correction is told, and the frequency stays the true one");
    let p = a.tool("tune", json!({ "mode": "nfm", "width_khz": 8.5 })).unwrap();
    assert_eq!((&p["mode"], &p["width"]), (&json!("nfm"), &json!(8500)));
    assert!(a.tool("tune", json!({ "width_khz": 100 })).unwrap_err().contains("width must be 4000..16000 Hz"), "{:?}", a.tool("tune", json!({ "width_khz": 100 })));

    // what is on the air
    a.tool("tune", json!({ "mode": "wfm", "freq_mhz": 98.8, "span_mhz": 2 })).unwrap();
    let f = a.tool("spectrum", json!({ "points": 100 })).unwrap();
    assert_eq!((f["db"].as_array().unwrap().len(), &f["span_mhz"]), (100, &json!(2.0)));
    let peaks = a.until(20, "peaks", |p| p.as_ref().is_ok_and(|p| !p["peaks"].as_array().unwrap().is_empty())).unwrap();
    assert!(peaks["peaks"].as_array().unwrap().iter().any(|p| (p["mhz"].as_f64().unwrap() - 99.1).abs() < 0.15), "{peaks}");
    // whether a line looks like interference is said once the band was watched long enough
    assert!(f.get("interference").is_some() && peaks["peaks"][0].get("interference").is_some(), "{peaks}");
    let watched = a.tool("watch", json!({ "seconds": 9 })).unwrap();
    assert_eq!(watched["interference"], json!([]), "{watched}");

    // and what was seen is remembered
    let told = a.tool("emissions", json!({ "seconds": 3, "from_mhz": 99, "to_mhz": 99.2 })).unwrap();
    assert_eq!((&told["emissions"][0]["band"], &told["emissions"][0]["state"]), (&json!("FM broadcast"), &json!("active")), "{told}");
    assert_eq!(a.tool("survey", json!({ "seconds": 0, "from_mhz": 200, "to_mhz": 300 })).unwrap()["seen"], 0.0);
    let run = Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["explain", "--mhz", "99.1", "--seconds", "2"]).env("WAVEGLASS_URL", &url).output().unwrap();
    assert!(run.status.success());
    assert!(serde_json::from_slice::<Value>(&run.stdout).unwrap()["emission"]["mhz"].as_f64().is_some_and(|m| (m - 99.1).abs() < 0.15));

    // the station's tone, on the left alone
    let heard = a.tool("listen", json!({ "listen_mhz": 99.1, "seconds": 1.5 })).unwrap();
    assert!((heard["dominant_hz"].as_f64().unwrap() - 880.0).abs() < 15.0, "{heard}");
    assert_eq!((&heard["listen_mhz"], &heard["gaps"]), (&json!(99.1), &json!([])), "nothing of it was lost");
    assert!(heard["stereo"]["right_rms"].as_f64() < heard["stereo"]["left_rms"].as_f64(), "{heard}");

    // somebody else tunes the radio meanwhile: what was heard is of neither station, and is told as neither
    let other = Api::new(&url, "", "");
    let hand = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(2));
        other.post("/api/tune", &json!({ "listen": 98_700_000 })).unwrap();
    });
    let refused = a.tool("listen", json!({ "seconds": 6 })).unwrap_err();
    assert!(refused.contains("was tuned from 99.1 to 98.7 MHz while it was heard"), "{refused}");
    hand.join().unwrap();
    a.tool("tune", json!({ "listen_mhz": 99.1 })).unwrap();

    // the receiver answers while someone listens
    let other = Api::new(&url, "", "");
    let listener = std::thread::spawn(move || other.audio(8.0).unwrap().samples.len() / 4);
    let r = a.until(8, "receiver", |r| r.as_ref().is_ok_and(|r| r["rds"]["ps"].as_str().is_some_and(|n| !n.trim().is_empty()))).unwrap();
    assert_eq!((&r["listen_mhz"], &r["mode"], &r["demodulated_in"]), (&json!(99.1), &json!("wfm"), &json!("server")));
    assert_eq!(r["rds"]["ps"].as_str().unwrap().trim(), "SIM FM 3");
    let got = listener.join().unwrap(); // a loaded machine simulates slower than the air: as much as came
    assert!((1..=8 * 48_000).contains(&got), "{got} frames");
    a.tool("tune", json!({ "listen_mhz": 0 })).unwrap();
    assert!(a.tool("listen", json!({})).unwrap_err().contains("no channel"));
    assert!(a.until(8, "receiver", Result::is_err).unwrap_err().contains("no channel"));

    // devices of a known protocol, where they send; never an address
    assert!(a.until(20, "devices", Result::is_err).unwrap_err().contains("tune freq_mhz 434"));
    a.tool("tune", json!({ "freq_mhz": 434, "span_mhz": 2 })).unwrap();
    // it listens before it answers: one question is enough, unless a loaded machine simulates slower than the air
    let told = (0..6).map(|_| a.tool("devices", json!({ "seconds": 15 })).unwrap())
        .find(|d| !d["devices"].as_array().unwrap().is_empty()).expect("a device within 90 s");
    assert!(["nexus-th", "ev1527"].contains(&told["devices"][0]["protocol"].as_str().unwrap()), "{told}");
    assert!(told["devices"][0]["values"].get("id").is_none());
    // aircraft in view and out of the receiver's reach: where to tune, and there they are
    a.tool("tune", json!({ "freq_mhz": 1090.5, "span_mhz": 2 })).unwrap();
    assert_eq!(a.until(20, "devices", |r| r.as_ref().is_err_and(|e| e.contains("in view"))).unwrap_err(),
        "A device that sends on 1090 MHz is in view and cannot be read from this centre: tune between 1090 and 1090 MHz.");
    a.tool("tune", json!({ "span_mhz": 20 })).unwrap();
    assert!(a.until(20, "devices", |r| r.as_ref().is_err_and(|e| e.contains("rate"))).unwrap_err().ends_with("at this sample rate: choose one from 2 to 10 MS/s."));
    a.tool("tune", json!({ "freq_mhz": 1090, "span_mhz": 2 })).unwrap();
    // A busy machine loses blocks (`lost`), and a pause of three seconds between two questions empties the list.
    // So they are gathered over the questions, by flight: a device's number is only its place in one list.
    // The questions end as soon as all three are there; on a runner that lost 1879 blocks six of them had heard two.
    let (mut flights, mut heard) = (BTreeSet::new(), String::new());
    for k in 1..=18 {
        let told = a.tool("devices", json!({ "seconds": 10 })).unwrap();
        // the devices of 433 MHz may still stand in it: the table outlives a retune
        let devices: Vec<&Value> = told["devices"].as_array().unwrap().iter().filter(|d| d["protocol"] == "mode-s").collect();
        flights.extend(devices.iter().filter_map(|d| d["values"]["callsign"].as_str()).map(str::to_owned));
        heard += &format!("\nquestion {k}: {} devices, bursts {}, read {}, lost {}", devices.len(), told["bursts"], told["read"], told["lost"]);
        if flights.len() == 3 {
            break;
        }
    }
    assert_eq!(flights.iter().map(String::as_str).collect::<Vec<_>>(), ["SIM101", "SIM202", "SIM303"], "{heard}");
    a.end();
}

/// The hint is a promise to every client that runs a reading tool unasked: it sends the radio no tuning.
#[test]
fn a_tool_that_says_it_reads_never_tunes() {
    let radio = Fake::new(false, |_| ok(json!({ "listen": 0, "freq": 98_500_000, "span": 2_000_000 })));
    let mut a = Agent::new(&radio.url, &[]);
    let spec = read("mcp.json");
    let tunes = |radio: &Fake| radio.got.lock().unwrap().iter().filter(|r| r.starts_with("POST /api/tune")).count();
    for t in spec["tools"].as_array().unwrap() {
        let name = t["name"].as_str().unwrap();
        let before = tunes(&radio);
        // refused or answered, what counts is what the radio was asked
        let known = |key: &str| t["inputSchema"]["properties"].get(key).is_some();
        let all = json!({ "seconds": 1, "listen_mhz": 99.1, "freq_mhz": 98.5, "id": "wfm", "profile": "wfm", "mhz": 99.1, "params": {} });
        let args: serde_json::Map<String, Value> = all.as_object().unwrap().clone().into_iter().filter(|(k, _)| known(k)).collect();
        for args in [Value::Object(args), json!({})] {
            let said = a.tool(name, args).err().unwrap_or_default();
            assert!(!said.contains("unknown argument"), "{name} was not really asked: {said}");
        }
        assert!(tunes(&radio) == before || t["annotations"]["readOnlyHint"] == false, "{name} says it reads, and tunes");
    }
    assert!(radio.got.lock().unwrap().iter().any(|r| r.starts_with("POST /api/plan")), "a plan of a profile was asked for");
    a.tool("tune", json!({ "freq_mhz": 98.5 })).unwrap();
    assert!(tunes(&radio) > 0, "the count sees a tuning");
    a.end();
}

#[test]
fn what_the_page_is_built_from_is_answered_without_a_radio() {
    let mut a = Agent::new("http://127.0.0.1:9", &[]);
    let bands = read("bands.json");
    let presets = a.tool("presets", json!({})).unwrap();
    for (p, b) in presets.as_array().unwrap().iter().zip(bands["bands"].as_array().unwrap()) {
        assert_eq!((&p["label"], &p["mhz"], &p["mode"], &p["step"]), (&b["label"], &b["mhz"], &b["mode"], &b["step"]));
    }
    assert_eq!(presets.as_array().unwrap().len(), bands["bands"].as_array().unwrap().len());
    let air = a.tool("module", json!({ "mhz": 121.5 })).unwrap();
    assert_eq!((&air["module"]["id"], &air["module"]["mode"], &air["name"]), (&json!("airband"), &json!("am"), &json!("Emergency")));
    assert_eq!(a.tool("module", json!({})).unwrap_err(), "mhz must be a number from 0.001 to 10000");
    assert_eq!(a.tool("dsp_chain", json!({})).unwrap(), read("algoglyph-plates.json"));
    assert_eq!(a.tool("modulations", json!({})).unwrap(), read("modulations.json"));

    // the kinds, one kind by either name, one entity; an unknown one names what there is
    let index = read("entities.json");
    assert_eq!(a.tool("entity", json!({})).unwrap(), json!({ "site": index["site"], "kinds": index["kinds"] }));
    let stations = a.tool("entity", json!({ "kind": "station" })).unwrap();
    assert_eq!(stations, a.tool("entity", json!({ "kind": "stations" })).unwrap());
    assert_eq!(stations["entities"].as_array().unwrap().len() as u64, stations["count"].as_u64().unwrap());
    let one = a.tool("entity", json!({ "kind": "station", "id": "99-1-mhz" })).unwrap();
    assert!(index["entities"].as_array().unwrap().contains(&one));
    assert_eq!(one["facts"]["frequency_mhz"], 99.1);
    let kinds: Vec<_> = index["kinds"].as_array().unwrap().iter().map(|k| k["plural"].as_str().unwrap()).collect();
    assert!(kinds.contains(&"guides") && kinds.contains(&"stations"), "{kinds:?}");
    assert_eq!(a.tool("entity", json!({ "kind": "planet" })).unwrap_err(), format!("unknown kind: planet (one of {})", kinds.join(", ")));
    let modes: Vec<_> = index["entities"].as_array().unwrap().iter().filter(|e| e["kind"] == "mode").map(|e| e["id"].as_str().unwrap()).collect();
    assert!(modes.contains(&"usb") && modes.contains(&"qpsk"), "{modes:?}");
    assert_eq!(a.tool("entity", json!({ "kind": "mode", "id": "ssb" })).unwrap_err(), format!("no mode ssb (one of {})", modes.join(", ")));

    // what is no request, no tool, no method, no radio
    a.say("\nnot json");
    assert_eq!(a.hear()["error"]["code"], -32700);
    assert_eq!(a.ask("nope", json!({}))["error"]["code"], -32601);
    assert_eq!(a.tool("nonexistent", json!({})).unwrap_err(), "unknown tool: nonexistent");
    assert!(a.tool("status", json!({})).unwrap_err().starts_with("the radio does not answer: "));
    assert!(a.tool("listen", json!({ "listen_mhz": "99.1" })).unwrap_err().contains("listen_mhz must be a number"));
    a.end();
}

#[test]
fn the_token_and_the_bridge_go_where_they_must() {
    let radio = Fake::new(false, |path| match path {
        "/api/params" => ok(json!({ "listen": 99_100_000 })),
        "/api/audio" => (503, br#"{"error": "no radio bridge gone is known here"}"#.to_vec()),
        _ => ok(json!({ "listen": 99_100_000 })),
    });
    let mut a = Agent::new(&radio.url, &[("WAVEGLASS_BRIDGE", "the garden"), ("WAVEGLASS_TOKEN", "secret")]);
    a.tool("tune", json!({ "listen_mhz": 99.1 })).unwrap();
    let sent = radio.last();
    assert!(sent.starts_with("POST /api/tune?bridge=the%20garden "), "{sent}");
    assert!(sent.to_lowercase().contains("authorization: bearer secret") && sent.ends_with(r#"{"listen":99100000}"#), "{sent}");
    a.tool("status", json!({})).unwrap();
    assert!(radio.last().starts_with("GET /api/status?bridge=the%20garden ") && !radio.last().contains("secret"), "reading needs no token");
    assert_eq!(a.tool("listen", json!({})).unwrap_err(), "no radio bridge gone is known here");
    a.end();
}

#[test]
fn a_receiver_of_symbols_has_nothing_to_listen_to_and_says_so_at_once() {
    let radio = Fake::new(false, |path| match path {
        "/api/plan" => ok(json!({ "configuration": 1, "plan": { "gives": ["level", "symbols"] } })),
        other => panic!("{other} is not to be asked: no sound will come"),
    });
    let mut a = Agent::new(&radio.url, &[]);
    assert!(a.tool("listen", json!({})).unwrap_err().contains("gives points and no sound"));
    a.end();
}

#[test]
fn a_radio_that_answers_badly_is_named_never_believed() {
    for (cut, status, body, says) in [
        (false, 502, "<h1>Bad gateway</h1>", "the radio answered 502"),
        (false, 200, "<h1>a login page</h1>", "the radio answered 200"),
        (false, 400, r#"{"error": 7}"#, "refused"),
        (true, 200, "{", "the radio's answer broke off"),
    ] {
        let radio = Fake::new(cut, move |_| (status, body.into()));
        let told = Api::new(&radio.url, "", "").get("/api/status").unwrap_err();
        assert!(told.starts_with(says), "{told}");
    }
    // a stream of frames: the last one counts, a keepalive and a broken line do not
    let radio = Fake::new(false, |_| (200, b": keepalive\n\ndata: {\"n\":1}\n\ndata: {\"n\":2}\n\ndata: {\n\n".into()));
    let mut last = Value::Null;
    assert_eq!(Api::new(&radio.url, "", "").watch(1.0, |f| last = f.clone()), Ok(()));
    assert_eq!(last, json!({ "n": 2 }));
    assert_eq!(Api::new(&Fake::new(false, |_| (200, vec![])).url, "", "").watch(1.0, |_| ()), Err("the radio sent no spectrum".into()));
    let broken = Fake::new(false, |_| (200, b"data: {\"error\": \"the device is gone\"}\n\n".into()));
    assert_eq!(Api::new(&broken.url, "", "").watch(1.0, |_| ()), Err("the device is gone".into()));
    assert!(Api::new("http://127.0.0.1:9", "", "").audio(0.5).unwrap_err().starts_with("the radio does not answer"));
    // a question the radio's scan answers is not worked out here; one with odd words is refused here and never sent
    let radio = Fake::new(false, |_| ok(json!({ "emissions": [] })));
    let ask = |v: Value| Api::new(&radio.url, "", "").ask("emissions", v.as_object().unwrap());
    assert_eq!(ask(json!({ "state": "gone", "limit": 2 })), Ok(json!({ "emissions": [] })));
    assert!(radio.last().starts_with("GET /api/emissions?state=gone&limit=2 "), "{}", radio.last());
    assert!(ask(json!({ "state": "gone&limit=9" })).unwrap_err().contains("state"));
    assert_eq!(radio.got.lock().unwrap().len(), 1);
    // audio that breaks off is described as far as it came: here not far enough
    let radio = Fake::new(true, |path| if path == "/api/audio" { (200, vec![0; 401]) } else { ok(json!({ "listen": 1 })) });
    let heard = Api::new(&radio.url, "", "").audio(0.5).unwrap();
    assert_eq!((heard.samples.len(), missing(&heard)), (400, Value::Null), "a radio without numbers does not say what is lost");
}

#[test]
fn what_an_agent_heard_is_asked_for_again_and_what_is_gone_is_told() {
    // four blocks of half a second: the second and the third were lost on the way, and the radio still has one of them
    let mut numbers = Numbers::new(48_000, 5);
    let blocks: Vec<Vec<u8>> = (1..5u8).map(|n| numbers.block(&vec![n; 96_000], 0)).collect();
    let (live, kept) = ([blocks[0].clone(), blocks[3].clone()].concat(), blocks[1].clone());
    let radio = Fake::typed(MEDIA, move |path| (200, if path == "/api/audio" { live.clone() } else { kept.clone() }));
    let heard = Api::new(&radio.url, "", "attic").audio(2.0).unwrap();
    assert!(radio.last().starts_with("GET /api/audio/again?run=5&first=24000&count=48000&bridge=attic "), "{}", radio.last());
    let want = [&vec![1; 96_000][..], &vec![2; 96_000], &vec![0; 96_000]].concat();
    assert!(heard.samples[..want.len()] == want);
    assert_eq!(missing(&heard), json!([{ "at_s": 1.0, "seconds": 0.5, "about": false }]));
    // more was asked for than came before the stream broke off: the end is missing too
    let short = Api::new(&radio.url, "", "attic").audio(3.0).unwrap();
    assert_eq!(missing(&short), json!([{ "at_s": 1.0, "seconds": 0.5, "about": false }, { "at_s": 2.0, "seconds": 1.0, "about": true }]));
    // a radio that does not answer the first question is not asked the others: each of them would be waited for
    let few = [blocks[0].clone(), numbers.block(&[9; 4], 0), { numbers.pass(200_000, 48_000); numbers.block(&[9; 4], 0) }].concat();
    let radio = Fake::typed(MEDIA, move |path| if path == "/api/audio" { (200, few.clone()) } else { (503, Vec::new()) });
    assert_eq!(missing(&Api::new(&radio.url, "", "").audio(10.0).unwrap()).as_array().unwrap().len(), 3);
    assert_eq!(radio.got.lock().unwrap().len(), 2, "the sound, and one question");
    // another run, and no clock that says for how long
    let runs = [Numbers::new(48_000, 5).block(&vec![1; 96_000], 9), Numbers::new(48_000, 6).block(&vec![1; 96_000], 9)].concat();
    let radio = Fake::typed(MEDIA, move |_| (200, runs.clone()));
    assert_eq!(missing(&Api::new(&radio.url, "", "").audio(1.0).unwrap()), json!([{ "at_s": 0.5, "seconds": null, "about": true }]));
    assert_eq!(stereo(&(-32_768i16).to_le_bytes().repeat(2)), [[-1.0; 2]]);
}

#[test]
fn an_agent_that_only_looks_keeps_no_job_waiting_and_one_that_took_the_radio_keeps_it() {
    for (job, holds) in [(json!(null), false), (json!({ "state": "starting" }), false), (json!({ "state": "paused", "held": { "by": "page" } }), false), (json!({ "state": "paused", "held": { "by": "agent" } }), true)] {
        let asked = std::cell::RefCell::new(Vec::new());
        let frame = fresh_frame(|path| {
            asked.borrow_mut().push(path.to_owned());
            Ok(if path == "/api/status" { json!({ "job": job, "params": { "freq": 1, "rate": 2 } }) } else { json!({ "freq": 1, "rate": 2 }) })
        }, Duration::from_secs(5));
        assert!(frame.is_ok());
        assert_eq!(asked.into_inner()[1], if holds { "/api/spectrum" } else { "/api/spectrum?holds=0" }, "{job}");
        let status = json!({ "job": job }).to_string().into_bytes();
        let radio = Fake::new(false, move |_| (200, status.clone()));
        let _ = Api::new(&radio.url, "", "attic").watch(1.0, |_| ());
        assert!(radio.last().starts_with(if holds { "GET /api/stream?bridge=attic " } else { "GET /api/stream?holds=0&bridge=attic " }), "{}", radio.last());
    }
}

#[test]
fn a_frame_of_the_old_tuning_is_waited_past() {
    let frame = |freq: u64| Ok(json!({ "freq": freq, "rate": 8_000_000 }));
    let radio = |frames: Vec<Result<Value, String>>| {
        let mut left = frames.into_iter();
        move |path: &str| if path == "/api/status" { Ok(json!({ "params": { "freq": 98_000_000, "rate": 8_000_000 } })) } else { left.next().unwrap() }
    };
    let long = Duration::from_secs(5);
    assert_eq!(fresh_frame(radio(vec![frame(99_000_000), frame(98_000_000)]), long), frame(98_000_000));
    // a tuning that never shows up: the newest frame, as it is
    assert_eq!(fresh_frame(radio(vec![frame(99_000_000), frame(99_000_001)]), Duration::from_millis(1)), frame(99_000_001));
    assert_eq!(fresh_frame(radio(vec![Ok(json!({ "error": "no device" }))]), long), Err("no device".into()));
}

#[test]
fn an_argument_the_tool_does_not_know_is_refused_by_name() {
    assert_eq!(tuning(&json!({ "power": 1, "frequency": 99.1 })), Err("unknown argument(s): frequency, power".into()));
    assert_eq!(tuning(&json!({ "span_mhz": 2.4, "gains": { "lna": 8 } })), Ok(json!({ "rate": 2_400_000, "gains": { "lna": 8 } })));
    assert_eq!(tuning(&Value::Null), Ok(json!({})));
}

#[test]
fn audio_is_described_by_channel_and_by_frequency() {
    let tone: Vec<[f32; 2]> = (0..48_000).map(|i| [0.5 * (i as f32 * 440.0 * std::f32::consts::TAU / 48_000.0).sin(), 0.0]).collect();
    let told = describe(&tone).unwrap();
    let near = |v: &Value, want: f64, by: f64| assert!((v.as_f64().unwrap() - want).abs() < by, "{v}, not {want}");
    near(&told["stereo"]["left_rms"], 0.354, 0.01);
    near(&told["stereo"]["right_rms"], 0.0, 1e-9);
    near(&told["stereo"]["difference_rms"], 0.354, 0.01);
    near(&told["dominant_hz"], 440.0, 2.0);
    near(&told["energy_percent"]["300-3000 Hz"], 100.0, 0.2);
    near(&describe(&vec![[0.0; 2]; 48_000]).unwrap()["dominant_hz"], 0.0, 1e-9); // silence has none
    assert_eq!(describe(&tone[..9_000]), Err("no audio arrived".into()));
    assert_eq!(describe(&[]), Err("no audio arrived".into()));
}

#[test]
fn it_says_how_it_is_used_and_when_it_cannot_go_on() {
    let run = |args: &[&str]| Command::new(env!("CARGO_BIN_EXE_waveglass")).args(args).output().unwrap();
    let told = run(&["fly"]);
    assert_eq!(told.status.code(), Some(2));
    assert!(String::from_utf8(told.stderr).unwrap().contains("Usage: waveglass"));
    // input that is no text ends it, with the reason
    let mut child = Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("mcp").stdin(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
    child.stdin.take().unwrap().write_all(b"\xff\xfe\n").unwrap();
    let told = child.wait_with_output().unwrap();
    assert_eq!(told.status.code(), Some(1));
    assert!(String::from_utf8(told.stderr).unwrap().starts_with("waveglass mcp: "));
    // an agent that went away
    struct Gone;
    impl Write for Gone {
        fn write(&mut self, _: &[u8]) -> std::io::Result<usize> { Err(std::io::ErrorKind::BrokenPipe.into()) }
        fn flush(&mut self) -> std::io::Result<()> { Ok(()) }
    }
    assert!(serve(&Api::new("", "", ""), &br#"{"id":1,"method":"ping"}"#[..], Gone).is_err());
    assert!(Gone.flush().is_ok());
}
