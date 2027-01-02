//! `waveglass bridge` and `waveglass web` (web.rs, main.rs): the programs themselves, with the simulated radio.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;
mod volts;

use std::io::{BufRead, BufReader, Read};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use spectrum_core::sound::{split, Head, Piece, HEAD, MEDIA};
use waveglass::drivers::{judged_on, Drivers};
use waveglass::http::{Answer, Asked};
use waveglass::web::{announce, elsewhere, listen, origins, run, Beacons, Own, Radios, Web};

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
const SITE: &str = "https://a.example";

/// A program, its address, and its output.
struct Program(Child, String, #[allow(dead_code)] BufReader<std::process::ChildStdout>);
impl Drop for Program {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}
/// How many receive profiles are shipped, as the page counts them.
fn shipped() -> usize {
    let all: Value = serde_json::from_str(include_str!("../../../server/profiles.json")).unwrap();
    all["profiles"].as_object().unwrap().len()
}

fn command(args: &[&str]) -> Command {
    let mut c = Command::new(env!("CARGO_BIN_EXE_waveglass"));
    c.args(args).env("WAVEGLASS_ROOT", ROOT).env("WAVEGLASS_STATE", std::env::temp_dir().join("waveglass-web-none")).env("WAVEGLASS_BRIDGES", "");
    c
}
/// A program and the address it says.
fn start(args: &[&str], token: &str) -> Program {
    let mut child = command(args).env("WAVEGLASS_TOKEN", token).stdout(Stdio::piped()).spawn().unwrap();
    let mut line = String::new();
    let mut out = BufReader::new(child.stdout.take().unwrap());
    out.read_line(&mut line).unwrap();
    let at = line.split_whitespace().find(|w| w.starts_with("http://")).unwrap_or_else(|| panic!("{line:?}")).to_owned();
    Program(child, at, out)
}
fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().http_status_as_error(false).timeout_global(Some(Duration::from_secs(20))).build().into()
}
fn get(at: &str, path: &str) -> (u16, Value) {
    let mut said = agent().get(format!("{at}{path}")).call().unwrap();
    let status = said.status().as_u16();
    (status, serde_json::from_str(&said.body_mut().read_to_string().unwrap()).unwrap_or_default())
}
fn tune(at: &str, path: &str, body: &str, headers: &[(&str, &str)]) -> (u16, Value) {
    let asked = headers.iter().fold(agent().post(format!("{at}{path}")), |a, (k, v)| a.header(*k, *v));
    let mut said = asked.send(body).unwrap();
    (said.status().as_u16(), serde_json::from_str(&said.body_mut().read_to_string().unwrap()).unwrap_or_default())
}
fn some(at: &str, path: &str, n: usize) -> (String, Vec<u8>) {
    let said = agent().get(format!("{at}{path}")).call().unwrap();
    let kind = said.headers()["content-type"].to_str().unwrap().to_owned();
    let mut raw = vec![0; n];
    said.into_body().into_reader().read_exact(&mut raw).unwrap();
    (kind, raw)
}
/// What `at` lists once `is` holds.
fn listed(at: &str, is: impl Fn(&Value) -> bool) -> Value {
    let until = Instant::now() + Duration::from_secs(30);
    loop {
        let all = get(at, "/api/bridges").1["bridges"].clone();
        if is(&all) {
            return all;
        }
        assert!(Instant::now() < until, "{all}");
        std::thread::sleep(Duration::from_millis(100));
    }
}
/// The last samples of a radio, as a file with a name.
fn kept(at: &str, path: &str) {
    let answer = agent().get(format!("{at}{path}")).call().unwrap();
    let name = answer.headers()["content-disposition"].to_str().unwrap().to_owned();
    assert!(answer.status() == 200 && name.starts_with("attachment; filename=\"waveglass-99100000-20") && name.ends_with(".sigmf\""), "{name}");
    let file = answer.into_body().read_to_vec().unwrap();
    assert_eq!(sigmf::read(&file).unwrap().runs.iter().map(|r| r.0.count).sum::<u32>(), 8_000);
}
/// Everything a page asks of a radio, and what only its token changes.
fn answers_as_a_radio(at: &str, token: &[(&str, &str)]) {
    let (code, reads) = get(at, "/api/protocols");
    assert!(code == 200 && reads["protocols"].as_array().unwrap().iter().any(|p| p["id"] == "mode-s") && reads["left_out"] == json!([]), "{}", reads["left_out"]);
    assert_eq!(get(at, "/healthz"), (200, json!({ "ok": true })));
    assert_eq!(get(at, "/readyz").1["ok"], true);
    let status = get(at, "/api/status").1;
    assert_eq!((&status["simulated"], &status["tune_needs_token"], &status["name"]), (&json!(true), &json!(true), &json!("waveglass")));
    assert_eq!(get(at, "/api/spectrum").1["schema"], "frame/1");
    assert_eq!(get(at, "/api/bands").0, 200);
    assert_eq!(get(at, "/api/module?mhz=433.92").1["module"]["id"], "433-mhz-ism");
    for (path, kind) in [("/api/stream", "text/event-stream"), ("/api/stream?smooth=1", "text/event-stream")] {
        let (said, raw) = some(at, path, 24);
        assert_eq!((said.as_str(), &raw[..7]), (kind, &b"data: {"[..]), "{path}");
    }
    assert_eq!(tune(at, "/api/tune", r#"{"freq":98.4e6}"#, &[]), (401, json!({ "error": "tuning needs the bearer token" })));
    let (status, now) = tune(at, "/api/tune", r#"{"freq":98.4e6,"listen":99.1e6}"#, token);
    assert_eq!((status, now["freq"].as_f64()), (200, Some(98.4e6)), "{now}");
    // a station is chosen: until then there is no sound to send
    assert_eq!(some(at, "/api/audio", 4096).0, "audio/L16; rate=48000; channels=2");
    assert_eq!(some(at, "/api/iq", 4096).0, "application/octet-stream");
    // with their numbers for who asks, and a piece of it again
    assert_eq!(some(at, "/api/iq?numbered=1", 4096).0, MEDIA);
    let mut heard = agent().get(format!("{at}/api/audio?numbered=1")).call().unwrap().into_body().into_reader();
    let mut head = [0; HEAD];
    heard.read_exact(&mut head).unwrap();
    let head = Head::read(&head).unwrap();
    let piece = Piece { run: head.run, first: head.first, count: 1 };
    let again = agent().get(format!("{at}{}", piece.path())).call().unwrap().into_body().read_to_vec().unwrap();
    let (one, now) = again.split_at(HEAD + 4);
    assert_eq!(split(one).map(|(h, _)| (h.run, h.first, h.count)), Some((piece.run, piece.first, 1)));
    assert!(Head::read(now).is_some_and(|n| n.run == head.run && n.count == 0 && n.first >= head.end()));
    assert_eq!(get(at, "/api/audio/again?run=1").0, 400);
    drop(heard);
    kept(at, "/api/recording?seconds=0.02");
    assert_eq!(get(at, "/api/recording?seconds=a%26b").0, 400);
    assert_eq!(get(at, "/api/params").1["freq"].as_f64(), Some(98.4e6));
    assert_eq!(tune(at, "/api/tune", "{", token).0, 400);
    assert_eq!(tune(at, "/api/tune", r#"{"freq":1}"#, token).0, 400);
    // what a tuning would come to is asked with no token: it changes nothing
    let (status, next) = tune(at, "/api/plan", r#"{"profile":"am"}"#, &[]);
    assert_eq!((status, &next["plan"]["profile"], &next["restarts"]), (200, &json!("waveglass.profile.analog.am.voice"), &json!(true)), "{next}");
    assert_eq!((tune(at, "/api/plan", "{", &[]).0, tune(at, "/api/plan", r#"{"profile":"ssb"}"#, &[]).0), (400, 400));
    assert_eq!(get(at, "/api/plan").1["plan"]["profile"], "waveglass.profile.analog.fm.broadcast");
    assert_eq!(get(at, "/api/profiles").1["profiles"].as_array().unwrap().len(), shipped());
    for path in ["/api/nothing", "/api/radios", "/api/switches"] {
        assert_eq!(get(at, path).0, 404, "{path}");
    }
    assert_eq!(tune(at, "/api/status", "", token).0, 404);
    assert_eq!(tune(at, "/api/job", r#"{"start":{},"tuning":{}}"#, token).0, 404, "whoever has the token begins no job here");
    assert_eq!(get(at, "/api/status?bridge=nobody"), (503, json!({ "error": "no radio bridge nobody is known here" })));
}

#[test]
fn a_bridge_and_a_web_server_are_two_programs() {
    let token = [("Authorization", "Bearer hush")];
    let bridge = start(&["bridge", "--device", "driver=sim", "--id", "attic", "--port", "0", "--origins", SITE], "hush");
    answers_as_a_radio(&bridge.1, &token);
    let one = &get(&bridge.1, "/api/bridges").1["bridges"][0];
    assert_eq!((&one["id"], &one["source"], &one["default"], &one["chosen"]), (&json!("attic"), &json!("self"), &json!(true), &json!(true)));
    assert_eq!(get(&bridge.1, "/").0, 404, "a bridge has no page");

    let page = std::env::temp_dir().join(format!("waveglass-web-{}", std::process::id()));
    for (dir, text) in [("dist/app", "the page"), ("dist/cs/app", "stránka")] {
        std::fs::create_dir_all(page.join(dir)).unwrap();
        std::fs::write(page.join(dir).join("index.html"), text).unwrap();
    }
    std::fs::create_dir_all(page.join("dist/assets")).unwrap();
    std::fs::write(page.join("dist/assets/maplibre-gl.js"), "map").unwrap();
    std::fs::write(page.join("dist/assets/maplibre-gl.css"), "style").unwrap();
    std::fs::write(page.join("dist/app/rhai.wasm"), "wasm").unwrap();
    std::fs::write(page.join("dist/app/profile.wasm"), "profiles").unwrap();
    let web = start(&["web", "--bridges", &format!(" {},", bridge.1), "--port", "0", "--page", page.join("dist/app/index.html").to_str().unwrap()], "");
    let all = listed(&web.1, |all| all[0]["online"] == true);
    assert_eq!((&all[0]["id"], &all[0]["source"], all.as_array().unwrap().len()), (&json!("configured-1"), &json!("config"), 1));
    answers_as_a_radio(&web.1, &token);
    let text = |path: &str| agent().get(format!("{}{path}", web.1)).call().unwrap().body_mut().read_to_string().unwrap();
    assert_eq!([text("/"), text("/?lang=cs"), text("/?lang=xx"), text("/rhai.wasm"), text("/profile.wasm")], ["the page", "stránka", "the page", "wasm", "profiles"]);
    assert_eq!(text("/assets/maplibre-gl.js"), "map");
    assert_eq!(text("/assets/maplibre-gl.css"), "style");
    assert_eq!(get(&bridge.1, "/assets/maplibre-gl.js").0, 404);
    std::fs::remove_dir_all(page).unwrap();

    // the bridge is gone: a stream says so in the stream, and the rest with 503
    drop(bridge);
    let (kind, raw) = some(&web.1, "/api/stream", 85);
    assert!(kind == "text/event-stream" && String::from_utf8_lossy(&raw).contains("does not answer"), "{}", String::from_utf8_lossy(&raw));
    for path in ["/api/audio", "/api/iq", "/api/audio/again?run=1&first=0&count=1", "/api/recording", "/api/status", "/readyz"] {
        assert_eq!(get(&web.1, path).0, 503, "{path}");
    }
}

#[test]
fn a_bridge_that_announces_itself_is_found() {
    let udp = std::net::UdpSocket::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port().to_string();
    let web = start(&["web", "--discover", "--discovery-port", &udp, "--port", "0"], "");
    assert_eq!(get(&web.1, "/api/status"), (503, json!({ "error": "no radio bridge is known yet" })));
    let _bridge = start(&["bridge", "--device", "driver=sim", "--id", "cellar", "--port", "0", "--discover", "--discovery-port", &udp, "--discovery-addr", "127.0.0.1"], "");
    let all = listed(&web.1, |all| all[0]["id"] == "cellar");
    assert_eq!((&all[0]["source"], &all[0]["online"]), (&json!("beacon"), &json!(true)));
    assert_eq!(get(&web.1, "/api/params?bridge=cellar").0, 200);
}

#[test]
fn only_a_named_site_or_its_own_page_tunes() {
    let bridge = start(&["bridge", "--device", "driver=sim", "--port", "0", "--origins", SITE], "");
    asks_who_may_tune(&bridge.1);
}
fn asks_who_may_tune(at: &str) {
    let origin = |o: &'static str| tune(at, "/api/tune", "{}", &[("Origin", o)]).0;
    assert_eq!([origin(SITE), origin("https://b.example"), origin("http://rebound.example")], [200, 403, 403]);
    assert_eq!(tune(at, "/api/tune", "{}", &[("Origin", at)]).0, 200);
    preflights(at);
}
fn preflights(at: &str) {
    let ask = |o: &str| {
        let said = agent().run(ureq::http::Request::builder().method("OPTIONS").uri(format!("{at}/api/tune")).header("Origin", o).body(()).unwrap()).unwrap();
        (said.status().as_u16(), said.headers().get("access-control-allow-origin").map(|v| v.to_str().unwrap().to_owned()), said.headers()["vary"].to_str().unwrap().to_owned())
    };
    assert_eq!(ask(SITE), (204, Some(SITE.into()), "Origin".into()));
    assert_eq!(ask("https://b.example"), (403, None, "Origin".into()));
}

/// What the operator chose for the presses of a guest is written into the page, in each language, by the option or the
/// environment; not chosen is not said, and a word nobody knows starts nothing.
#[test]
fn the_page_says_what_its_program_does_with_the_presses_of_a_guest() {
    use waveglass::front::{PRESSES, PROGRAM, guest_presses};
    let real = std::fs::read_to_string(Path::new(ROOT).join("src/index.html")).unwrap();
    assert_eq!(real.matches(PROGRAM).count(), 1, "src/index.html leaves room for it once");
    let dir = std::env::temp_dir().join(format!("waveglass-presses-{}", std::process::id()));
    for (at, word) in [("app", "page"), ("cs/app", "stránka")] {
        std::fs::create_dir_all(dir.join(at)).unwrap();
        std::fs::write(dir.join(at).join("index.html"), format!("{word} {PROGRAM} {word}")).unwrap();
    }
    std::fs::write(dir.join("radios.json"), json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": [] }).to_string()).unwrap();
    let page = dir.join("app/index.html").to_str().unwrap().to_owned();
    let state = dir.to_str().unwrap();
    let read = |at: &str, path: &str| agent().get(format!("{at}{path}")).call().unwrap().body_mut().read_to_string().unwrap();
    let web = ["web", "--bridges", "http://127.0.0.1:9", "--port", "0", "--page", &page];
    assert_eq!(read(&start(&web, "").1, "/"), format!("page {PROGRAM} page"));
    for word in PRESSES {
        assert_eq!(guest_presses(word), Ok(Some(word)));
        let says = PROGRAM.replace("{}", &format!("{{\"guest_presses\":\"{word}\"}}"));
        for all in [web.to_vec(), vec!["serve", "--state", state, "--port", "0", "--page", &page]] {
            let server = start(&[&all[..], &["--guest-presses", word]].concat(), "");
            assert_eq!([read(&server.1, "/"), read(&server.1, "/?lang=cs")], [format!("page {says} page"), format!("stránka {says} stránka")], "{all:?}");
        }
    }
    // the environment says the same, the option goes over it, and both refuse what they do not know
    let with = |args: &[&str], word: &str| {
        let out = command(args).env("WAVEGLASS_GUEST_PRESSES", word).output().unwrap();
        (out.status.code(), String::from_utf8(out.stderr).unwrap())
    };
    for word in ["Confirm", "yes"] {
        let (code, told) = with(&["web"], word);
        assert!(code == Some(2) && told.contains("at-once") && told.contains("confirm"), "{word}: {told}");
        assert!(guest_presses(word).unwrap_err().contains("neither at-once nor confirm"));
    }
    assert_eq!(guest_presses(""), Ok(None));
    // a setting that stands is found by what is wrong after it
    assert!(with(&["web", "--guest-presses", "confirm"], "yes").1.contains("a web server needs radios"));
    for word in ["confirm", ""] {
        assert!(with(&["web"], word).1.contains("a web server needs radios"), "{word}: empty is not set, as with the other settings");
    }
    std::fs::remove_dir_all(dir).unwrap();
}

/// The same in this process, where the coverage reading sees it: a page that is not there is not found.
#[test]
fn a_page_that_is_not_there_is_not_found_whatever_the_presses_are() {
    use waveglass::front::PROGRAM;
    let dir = std::env::temp_dir().join(format!("waveglass-presses-here-{}", std::process::id()));
    std::fs::create_dir_all(dir.join("app")).unwrap();
    let (radios, _) = elsewhere(&["http://127.0.0.1:9".into()], None, Default::default(), "").unwrap();
    let web = Arc::new(Web { radios, page: Some(dir.join("app/index.html")), root: ROOT.into(), origins: Vec::new(), presses: Some("confirm"), entrance: Default::default() });
    let servers = Arc::new(listen("127.0.0.1", 0).unwrap());
    let at = format!("http://{}", servers[0].addr());
    let its = servers.clone();
    let runs = std::thread::spawn(move || run(web, &its));
    assert_eq!(get(&at, "/").0, 404);
    std::fs::write(dir.join("app/index.html"), format!("page {PROGRAM}")).unwrap();
    let says = PROGRAM.replace("{}", r#"{"guest_presses":"confirm"}"#);
    assert_eq!(some(&at, "/", 5 + says.len()), ("text/html; charset=utf-8".into(), format!("page {says}").into_bytes()));
    servers.iter().for_each(|s| s.stop());
    runs.join().unwrap();
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_setting_that_cannot_be_is_said_in_one_line() {
    let said = |args: &[&str]| {
        let out = command(args).output().unwrap();
        (out.status.code(), String::from_utf8(out.stderr).unwrap())
    };
    for (args, why) in [
        (&["web"][..], "waveglass web: a web server needs radios"),
        (&["web", "--bridges", "attic"], "a bridge is http://host:port, not attic"),
        (&["web", "--bridges", "http://a:1", "--origins", "a.example"], "--origins: a.example is no origin"),
        (&["bridge", "--device", "driver=nobody", "--port", "0"], "no driver record reads driver=nobody"),
        (&["bridge", "--device", "driver=sim", "--id", "The Attic", "--port", "0"], "waveglass bridge: "),
        (&["bridge", "--device", "driver=sim", "--addr", " , "], "names no address"),
        (&["bridge", "--device", "driver=sim", "--addr", "192.0.2.1", "--port", "0"], "192.0.2.1:0: "),
    ] {
        let (code, told) = said(args);
        assert!(code == Some(1) && told.contains(why) && told.lines().count() == 1, "{args:?}: {told}");
    }
    for args in [&[][..], &["nothing"], &["bridge", "--port", "many"], &["serve", "--role", "all"]] {
        assert_eq!(said(args).0, Some(2), "{args:?}");
    }
    assert!(said(&["nothing"]).1.contains("there is no \"nothing\""));
    let help = String::from_utf8(command(&["--help"]).output().unwrap().stdout).unwrap();
    assert!(["serve", "bridge", "web", "waveglass survey"].iter().all(|w| help.contains(w)), "{help}");
    for args in [&["emissions", "--help"][..], &["emissions", "--limit", "3", "-h"]] {
        let out = command(args).output().unwrap();
        let help = String::from_utf8(out.stdout).unwrap();
        assert_eq!(out.status.code(), Some(0), "{args:?}");
        assert!(["The signals found", "--from_mhz", "--state", "WAVEGLASS_URL"].iter().all(|w| help.contains(w)), "{help}");
    }
}

/// The same in this process, where the coverage reading sees it end.
#[test]
fn a_radio_and_its_web_server_end_when_they_are_told() {
    let drivers = Drivers::new(Path::new(ROOT).join("drivers"), "/nowhere".into());
    let own = Own::open("driver=sim", "", false, &drivers, &|name| if name == "WAVEGLASS_TOKEN" { "hush".into() } else { String::new() }, ROOT.into()).unwrap();
    let id = own.about()["id"].as_str().unwrap().to_owned();
    assert_eq!(id.len(), 12);
    let near = Arc::new(listen("127.0.0.1, ::1", 0).unwrap());
    let at: Vec<_> = near.iter().map(|s| s.addr()).collect();
    assert!(at[1].is_ipv6());
    let udp = std::net::UdpSocket::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let beacons = Beacons { port: udp, to: std::net::Ipv4Addr::LOCALHOST };
    let (far, hears) = elsewhere(&[], Some(beacons), Default::default(), "").unwrap();
    let web = |radios, page| Arc::new(Web { radios, page, root: ROOT.into(), origins: origins(SITE).unwrap(), presses: None, entrance: Default::default() });
    // a token goes to a bridge of the settings alone, never to one that was only heard
    let (known, _) = elsewhere(&[format!("http://{}", at[0])], None, Default::default(), "").unwrap();
    let (there, set) = (Arc::new(listen("127.0.0.1", 0).unwrap()), Arc::new(listen("127.0.0.1", 0).unwrap()));
    let dist = std::env::temp_dir().join(format!("waveglass-map-{}", std::process::id()));
    std::fs::create_dir(&dist).unwrap();
    std::fs::create_dir(dist.join("assets")).unwrap();
    std::fs::write(dist.join("assets/maplibre-gl.js"), "map").unwrap();
    let threads = [
        (set.clone(), web(known, None)),
        (near.clone(), web(Radios::Own(Box::new(own)), None)),
        (there.clone(), web(far, Some(dist.join("app/index.html")))),
    ]
        .map(|(servers, web)| std::thread::spawn(move || run(web, &servers)));
    let says = announce(&json!({ "id": id, "name": "n", "driver": "sim", "device": "d", "simulated": true, "frame": "frame/1", "tune_needs_token": false }), &at, beacons).unwrap();
    assert!(!says.is_empty());
    let far = format!("http://{}", there[0].addr());
    listed(&far, |all| all[0]["id"] == id.as_str());
    assert_eq!((get(&far, "/api/params").0, get(&far, "/").0), (200, 404));
    assert_eq!(some(&far, "/assets/maplibre-gl.js", 3), ("text/javascript".into(), b"map".to_vec()));
    assert_eq!(get(&far, "/assets/maplibre-gl.css").0, 404);
    std::fs::remove_dir_all(dist).unwrap();
    let set_far = format!("http://{}", set[0].addr());
    listed(&set_far, |all| all[0]["online"] == true);
    for at in [&format!("http://{}", at[0]), &set_far] {
        answers_as_a_radio(at, &[("Authorization", "Bearer hush")]);
        preflights(at);
        assert_eq!(tune(at, "/api/tune", "{}", &[("Origin", "https://b.example")]).0, 403);
    }
    drop((says, hears));
    near.iter().chain(there.iter()).chain(set.iter()).for_each(|s| s.stop());
    threads.into_iter().for_each(|t| t.join().unwrap());
}

/// A switch that puts a voltage on the antenna is turned on only where the program was started to allow it: a caller
/// from this machine, with no header at all, may be the end of somebody's tunnel.
#[test]
fn a_bridge_turns_the_antennas_voltage_on_only_when_it_was_started_to() {
    let shipped = std::env::temp_dir().join(format!("waveglass-volts-{}", std::process::id()));
    std::fs::create_dir_all(&shipped).unwrap();
    let mut record: Value = serde_json::from_str(&std::fs::read_to_string(Path::new(ROOT).join("drivers/sim.json")).unwrap()).unwrap();
    record["switches"][0]["powers_antenna"] = json!(true);
    std::fs::write(shipped.join("sim.json"), record.to_string()).unwrap();
    let drivers = Drivers::new(shipped.clone(), "/nowhere".into());
    let mut at = Vec::new();
    let mut ends = Vec::new();
    for allowed in [false, true] {
        let own = Own::open("driver=sim", "", allowed, &drivers, &|name| if name == "WAVEGLASS_TOKEN" { "hush".into() } else { String::new() }, ROOT.into()).unwrap();
        let servers = Arc::new(listen("127.0.0.1", 0).unwrap());
        at.push(format!("http://{}", servers[0].addr()));
        let web = Arc::new(Web { radios: Radios::Own(Box::new(own)), page: None, root: ROOT.into(), origins: Vec::new(), presses: None, entrance: Default::default() });
        let runs = servers.clone();
        ends.push((servers, std::thread::spawn(move || run(web, &runs))));
    }
    let ask = |at: &str, body: Value| tune(at, "/api/tune", &body.to_string(), &[("Authorization", "Bearer hush")]);
    let now = |at: &str| { let p = get(at, "/api/params").1; (p["switches"]["amp"].clone(), p["freq"].clone()) };
    for body in [json!({ "freq": 98_000_000, "switches": { "amp": true } }), json!({ "freq": 98_000_000, "mode": "auto", "amp": 1 })] {
        let (status, why) = ask(&at[0], body);
        assert_eq!((status, now(&at[0]).0), (403, json!(false)), "{why}");
        assert!(why["error"].as_str().unwrap().contains("started with --antenna-power"), "{why}");
    }
    // a setting this radio does not describe is stopped before the radio
    assert_eq!(ask(&at[0], json!({ "settings": { "feed": true } })), (403, json!({ "error": "this radio has no setting feed" })));
    assert_eq!((ask(&at[0], json!({ "freq": 98_000_000, "switches": { "amp": false } })).0, now(&at[0])), (200, (json!(false), json!(98_000_000))));
    // the receiver of the frequency comes along, whether a switch is asked for or not
    for (hz, body) in [(121_500_000, json!({ "freq": 121_500_000, "mode": "auto" })), (98_000_000, json!({ "freq": 98_000_000, "mode": "auto", "amp": false }))] {
        let (status, now) = ask(&at[0], body);
        assert_eq!((status, &now["freq"], &now["mode"]), (200, &json!(hz), &json!(if hz == 98_000_000 { "wfm" } else { "am" })), "{now}");
    }
    // a tuning that was judged for another radio is refused here too, and one judged for this radio is taken
    let judged = judged_on(&get(&at[1], "/api/status").1);
    let other = json!({ "error": "another radio answers here than the one this tuning was judged for: read its state again" });
    for (word, on, status) in [("another", true, 409), (&*judged, true, 200), ("another", false, 409), (&*judged, false, 200)] {
        let (code, why) = ask(&at[1], json!({ "switches": { "amp": on }, "judged": word }));
        assert_eq!((code, now(&at[1]).0), (status, json!((status == 200) == on)), "{why}");
        assert!(code == 200 || why == other, "{why}");
    }
    // started to allow it: who may tune turns it on and off, and nobody else
    assert_eq!((tune(&at[1], "/api/tune", r#"{"amp":true}"#, &[]).0, now(&at[1]).0), (401, json!(false)));
    for on in [true, false] {
        assert_eq!((ask(&at[1], json!({ "switches": { "amp": on } })).0, now(&at[1]).0), (200, json!(on)));
    }
    for at in &at {
        assert_eq!(tune(at, "/api/tune", "{", &[("Authorization", "Bearer hush")]).0, 400);
    }
    for (servers, thread) in ends {
        servers.iter().for_each(|s| s.stop());
        thread.join().unwrap();
    }
    std::fs::remove_dir_all(shipped).unwrap();
}

/// What a web server passes on of a bridge made up here: a word of silence, a refusal with its radio, and no answer.
#[test]
fn what_a_bridge_says_goes_on_as_it_came() {
    let bridge = Arc::new(listen("127.0.0.1", 0).unwrap().remove(0));
    let at = format!("http://{}", bridge.addr());
    let made_up = bridge.clone();
    let there = std::thread::spawn(move || made_up.serve(&[], |asked: &mut Asked| match asked.path.as_str() {
        "/api/stream" => Answer::new(200, "text/event-stream", ": keepalive\n\ndata: {\"n\":1}\n\n"),
        "/api/tune" => Answer::new(503, "application/json", r#"{"error":"gone","radio":{"device":"busy"}}"#),
        _ => Answer::new(404, "application/json", r#"{"error":"not found"}"#),
    }));
    let servers = Arc::new(listen("127.0.0.1", 0).unwrap());
    let far = format!("http://{}", servers[0].addr());
    let (radios, _) = elsewhere(&[at], None, Default::default(), "").unwrap();
    let web = Arc::new(Web { radios, page: None, root: ROOT.into(), origins: origins(SITE).unwrap(), presses: None, entrance: Default::default() });
    let threads = { let servers = servers.clone(); std::thread::spawn(move || run(web, &servers)) };
    let (_, raw) = some(&far, "/api/stream", 28);
    assert_eq!(String::from_utf8(raw).unwrap(), ": keepalive\n\ndata: {\"n\":1}\n\n");
    assert_eq!(tune(&far, "/api/tune", "{}", &[]), (503, json!({ "error": "gone", "radio": { "device": "busy" } })));
    assert_eq!(get(&far, "/readyz").0, 503);
    bridge.stop();
    there.join().unwrap();
    drop(bridge); // its port is closed, so the next question is refused at once
    assert_eq!(get(&far, "/api/audio").0, 503);
    let (kind, _) = some(&far, "/api/stream", 20);
    assert_eq!(kind, "text/event-stream", "a page asks again only a stream");
    servers.iter().for_each(|s| s.stop());
    threads.join().unwrap();
}

#[test]
fn a_word_the_radios_commands_do_not_know_is_told_how_they_go() {
    let server = waveglass::manage::Server { url: "http://127.0.0.1:1".into(), key: String::new() };
    assert!(server.run(&["dance"]).unwrap_err().starts_with("usage: "));
}

/// Whatever a tuning calls the switch and however it says "on": a bridge that was not started for it turns none on,
/// and the page of another site is not heard at all.
#[test]
fn no_words_of_a_tuning_power_the_antenna_at_a_bridge() {
    let root = volts::root("bridge", &volts::record());
    let bridge = |root: &Path, args: &[&str]| {
        let mut child = command(&[&["bridge", "--device", "driver=sim", "--port", "0"], args].concat()).env("WAVEGLASS_ROOT", root).env("WAVEGLASS_TOKEN", if args.is_empty() { "" } else { "hush" }).stdout(Stdio::piped()).spawn().unwrap();
        let (mut line, mut out) = (String::new(), BufReader::new(child.stdout.take().unwrap()));
        out.read_line(&mut line).unwrap();
        let at = line.split_whitespace().find(|w| w.starts_with("http://")).unwrap_or_else(|| panic!("{line:?}")).to_owned();
        Program(child, at, out)
    };
    // from a radio that has all of them on, everybody who may tune turns them off
    for (name, record) in [("lit", volts::lit(&volts::NAMES)), ("lit-odd", volts::lit(&["switches"]))] {
        let root = volts::root(name, &record);
        let lit = bridge(&root, &[]);
        let (ask, params) = (|body: &str| tune(&lit.1, "/api/tune", body, &[]), || get(&lit.1, "/api/params").1);
        if name == "lit" {
            volts::off_gets_through(ask, params);
        } else {
            assert_eq!((volts::on(&params()), ask(r#"{"switches":{"switches":false}}"#).0, volts::on(&params())), (vec!["switches".to_owned()], 200, vec![]));
        }
        std::fs::remove_dir_all(root).unwrap();
    }
    let shut = bridge(&root, &[]);
    volts::none_gets_through(|body| tune(&shut.1, "/api/tune", body, &[]), || get(&shut.1, "/api/params").1);
    let named = volts::root("named", &volts::of(&["switches"]));
    let odd = bridge(&named, &[]);
    volts::none_gets_through(|body| tune(&odd.1, "/api/tune", body, &[]), || get(&odd.1, "/api/params").1);
    std::fs::remove_dir_all(named).unwrap();
    // a plan is looked at, and nothing else
    assert_eq!(tune(&shut.1, "/api/plan", r#"{"switches":{"volts":true}}"#, &[]).0, 200);
    assert_eq!(volts::on(&get(&shut.1, "/api/params").1), Vec::<String>::new());

    // one that was started for it: whoever has its token may, no other site's page, and nobody without that token
    let open = bridge(&root, &["--antenna-power"]);
    let port = open.1.rsplit(':').next().unwrap();
    let evil = format!("evil.example:{port}");
    let ask = |headers: &[(&str, &str)]| tune(&open.1, "/api/tune", r#"{"switches":{"volts":true}}"#, headers).0;
    for (origin, host) in [("https://evil.example", ""), ("null", ""), (&*format!("http://{evil}"), &*evil), ("http://evil.example", "evil.example"), (&*format!("http://{evil}."), &*format!("{evil}."))] {
        let host = if host.is_empty() { vec![] } else { vec![("Host", host)] };
        let status = ask(&[&[("Origin", origin)][..], &host].concat());
        assert_eq!((status, volts::on(&get(&open.1, "/api/params").1)), (403, vec![]), "{origin} at {host:?}");
    }
    // no browser leaves the site out of a POST: who names none is a program, whatever it calls this one
    assert_eq!(tune(&shut.1, "/api/tune", r#"{"switches":{"volts":true}}"#, &[("Host", &evil)]).0, 403);
    assert_eq!((ask(&[("Host", &evil)]), volts::on(&get(&open.1, "/api/params").1)), (401, vec![]));
    assert_eq!((ask(&[("Authorization", "Bearer hush")]), volts::on(&get(&open.1, "/api/params").1)), (200, vec!["volts".to_owned()]), "that switch works");
    std::fs::remove_dir_all(root).unwrap();
}

/// The token that is checked at the start is the one that guards the radio then: it is read once.
#[test]
fn the_token_is_read_once() {
    let root = volts::root("once", &volts::record());
    let reads = std::cell::Cell::new(0);
    let env = |name: &str| {
        if name != "WAVEGLASS_TOKEN" { return String::new(); }
        reads.set(reads.get() + 1);
        if reads.get() == 1 { "hush".into() } else { String::new() }
    };
    let own = Own::open("driver=sim", "once", true, &Drivers::new(root.join("drivers"), root.join("none")), &env, root.clone()).unwrap();
    assert_eq!((own.about()["tune_needs_token"].clone(), reads.get()), (json!(true), 1));
    std::fs::remove_dir_all(root).unwrap();
}

/// The option that lets a tuning put a voltage on the antenna starts nothing without a token, on this machine alone
/// either, and says so before any radio is opened: this one's library is nowhere.
#[test]
fn a_program_that_may_power_the_antenna_does_not_start_without_a_token() {
    let said = |args: &[&str], env: &[(&str, &str)]| {
        let mut c = command(&[&["bridge", "--port", "0"], args].concat());
        c.env_remove("WAVEGLASS_TOKEN").envs(env.iter().copied());
        let out = c.output().unwrap();
        (out.status.code(), String::from_utf8(out.stdout).unwrap(), String::from_utf8(out.stderr).unwrap())
    };
    let (option, variable) = (["--antenna-power"], [("WAVEGLASS_ANTENNA_POWER", "1")]);
    for device in ["driver=sim", "driver=rtlsdr"] {
        for (args, env) in [(&option[..], &[][..]), (&[], &variable)] {
            for token in [None, Some(""), Some("  \t ")] {
                let env: Vec<_> = env.iter().copied().chain(token.map(|t| ("WAVEGLASS_TOKEN", t))).collect();
                let (code, out, why) = said(&[&["--device", device, "--addr", "127.0.0.1"], args].concat(), &env);
                assert_eq!((code, &*out, why.lines().count()), (Some(1), "", 1), "{device} {env:?}: {why}");
                assert!(why.contains("--antenna-power needs a token") && why.contains("WAVEGLASS_TOKEN"), "{why}");
            }
        }
    }
    let help = String::from_utf8(command(&["bridge", "--help"]).output().unwrap().stdout).unwrap();
    assert!(help.contains("--antenna-power does not start without one"), "{help}");
    // no other command takes the option: a server of many radios asks for its admin key
    assert_eq!(command(&["serve", "--antenna-power"]).output().unwrap().status.code(), Some(2));
}
