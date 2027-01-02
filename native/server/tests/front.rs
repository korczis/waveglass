//! The server of many radios over real sockets, each radio a real process of the simulated one.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;
mod volts;

use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use spectrum_core::sound::{holes, split, Head, Parser, Piece, HEAD, MEDIA};
use waveglass::front::{began, digest, find, own_page, supervised, Front, Settings, Site as Program};
use waveglass::gateway::{Bridge, Kind};
use waveglass::http::Server;
use waveglass::registry::Registry;
use waveglass::drivers::Drivers;
use waveglass::profiles::Profiles;
use waveglass::supervisor::Times;

const KEY: &str = "the admin key";
const TOKEN: &str = "opensesame";
const SITE: &str = "https://site.example";

struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
struct Site { base: String, only: String, servers: Vec<Arc<Server>>, front: Option<Arc<Front>>, dir: Dir }
impl Drop for Site {
    fn drop(&mut self) {
        self.servers.iter().for_each(|s| s.stop());
        drop(self.front.take());
    }
}

/// A server with the radios of `radios`; `only` is its address that is the radio "b" alone.
fn site(name: &str, radios: Value, token: &str, admin: &str) -> Site {
    rooted(name, radios, token, admin, Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap())
}
fn rooted(name: &str, radios: Value, token: &str, admin: &str, root: PathBuf) -> Site {
    run_by(env!("CARGO_BIN_EXE_waveglass").into(), name, radios, token, admin, root)
}
/// The same, where `program` is started for each radio.
fn run_by(program: PathBuf, name: &str, radios: Value, token: &str, admin: &str, root: PathBuf) -> Site {
    let dir = Dir(std::env::temp_dir().join(format!("waveglass-front-{name}-{}", std::process::id())));
    for (path, text) in [("app/index.html", "the page"), ("cs/app/index.html", "stránka"), ("app/rhai.wasm", "\0asm"),
                         ("assets/maplibre-gl.js", "script"), ("assets/maplibre-gl.css", "styles"),
                         ("assets/other.js", "not for the page")] {
        let path = dir.0.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let file = dir.0.join("radios.json");
    std::fs::write(&file, json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": radios }).to_string()).unwrap();
    let times = Times { look: Duration::from_millis(100), pause: (Duration::from_millis(100), Duration::from_secs(1)), ..Times::default() };
    let drivers = Arc::new(Drivers::new(root.join("drivers"), dir.0.join("drivers")));
    let profiles = Arc::new(Profiles::open(dir.0.join("profiles")).unwrap());
    let protocols = Arc::new(waveglass::protocols::Protocols::new(root.clone(), dir.0.join("protocols")));
    let set = Settings { protocols: protocols.clone(), profiles: profiles.clone(), page: dir.0.join("app/index.html"), root: root.clone(), drivers: drivers.clone(), origins: vec![SITE.into()], presses: None, token: token.into(), entrance: Default::default(), admin: admin.into(), find: looks(dir.0.join("found")) };
    let front = Front::new(set, Registry::open(file), supervised(times, root, program, drivers, profiles, protocols));
    let servers: Vec<_> = [None, Some("b")].into_iter().map(|only| {
        let (server, front) = (Arc::new(Server::bind("127.0.0.1:0").unwrap()), front.clone());
        let s = server.clone();
        std::thread::spawn(move || s.serve(&[], move |asked| front.answer(asked, only)));
        server
    }).collect();
    let at = |i: usize| format!("http://{}", servers[i].addr());
    Site { base: at(0), only: at(1), front: Some(front), dir, servers }
}
/// The look for devices as a program that prints what the test wrote.
fn looks(file: PathBuf) -> waveglass::front::Find {
    Box::new(move || {
        let mut c = std::process::Command::new("cat");
        c.arg(&file);
        c
    })
}
fn two() -> Value {
    json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "start": { "freq": 98_000_000, "listen": 98_800_000 } },
           { "id": "b", "name": "Garden", "driver": "sim", "enabled": true, "start": { "freq": 99_600_000 } },
           { "id": "off", "name": "Shelf", "driver": "sim" }])
}

type Heads = Vec<(String, String)>;
fn send(method: &str, url: &str, headers: &[(&str, &str)], body: &str) -> (u16, Heads, ureq::Body) {
    let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).allow_non_standard_methods(true).build().into();
    let mut b = ureq::http::Request::builder().method(method).uri(url);
    for (n, v) in headers { b = b.header(*n, *v); }
    let (parts, body) = agent.run(b.body(body.to_owned()).unwrap()).unwrap().into_parts();
    (parts.status.as_u16(), parts.headers.iter().map(|(n, v)| (n.to_string(), v.to_str().unwrap().into())).collect(), body)
}
fn said(answer: (u16, Heads, ureq::Body)) -> (u16, Value) {
    let (status, _, mut body) = answer;
    let text = body.read_to_string().unwrap();
    (status, serde_json::from_str(&text).unwrap_or(Value::String(text)))
}
fn get(url: &str) -> (u16, Value) {
    said(send("GET", url, &[], ""))
}
fn post(url: &str, headers: &[(&str, &str)], body: Value) -> (u16, Value) {
    said(send("POST", url, headers, &body.to_string()))
}
fn manage(s: &Site, method: &str, path: &str, body: Value) -> (u16, Value) {
    let key = format!("Bearer {KEY}");
    said(send(method, &format!("{}/api/radios{path}", s.base), &[("Authorization", &key), ("Content-Type", "application/json")], &if body.is_null() { String::new() } else { body.to_string() }))
}
fn until(what: &str, mut holds: impl FnMut() -> bool) {
    let end = Instant::now() + Duration::from_secs(20);
    while !holds() {
        assert!(Instant::now() < end, "{what}");
        std::thread::sleep(Duration::from_millis(20));
    }
}
fn up(s: &Site, ids: &[&str]) {
    until("the radios come up", || {
        let all = get(&format!("{}/api/bridges", s.base)).1;
        ids.iter().all(|id| all["bridges"].as_array().unwrap().iter().any(|b| b["id"] == *id && b["online"] == true))
    });
}
/// The first frame of a radio's stream.
fn frame(url: &str) -> Value {
    for line in BufReader::new(send("GET", url, &[], "").2.into_reader()).lines() {
        if let Some(text) = line.unwrap().strip_prefix("data: ") {
            return serde_json::from_str(text).unwrap();
        }
    }
    panic!("the stream ended without a frame")
}

#[test]
fn two_radios_are_one_server_and_each_answers_for_itself() {
    let s = site("two", two(), "", "");
    up(&s, &["a", "b"]);
    let all = get(&format!("{}/api/bridges?bridge=b", s.base)).1;
    let of = |k: &str| all["bridges"].as_array().unwrap().iter().map(|b| b[k].clone()).collect::<Vec<_>>();
    assert_eq!((of("id"), of("name")), (vec![json!("a"), json!("b")], vec![json!("Attic"), json!("Garden")]));
    assert_eq!((of("default"), of("chosen")), (vec![json!(true), json!(false)], vec![json!(false), json!(true)]));
    assert_eq!((of("source"), of("frame"), of("simulated")), (vec![json!("config"); 2], vec![json!("frame/1"); 2], vec![json!(true); 2]));

    // each keeps its own tuning, the default is the first, and one is tuned without the other
    let params = |q: &str| get(&format!("{}/api/params{q}", s.base)).1["freq"].clone();
    assert_eq!((params(""), params("?bridge=a"), params("?bridge=b")), (json!(98_000_000), json!(98_000_000), json!(99_600_000)));
    assert_eq!(post(&format!("{}/api/tune?bridge=b", s.base), &[], json!({ "freq": 101_000_000 })).0, 200);
    assert_eq!((params("?bridge=a"), params("?bridge=b")), (json!(98_000_000), json!(101_000_000)));
    assert_eq!(post(&format!("{}/api/tune", s.base), &[], json!({ "freq": 1 })).0, 400);
    assert_eq!(said(send("POST", &format!("{}/api/tune", s.base), &[], "{")).0, 400);
    assert_eq!(send("POST", &format!("{}/api/tune", s.base), &[], &"x".repeat(5000)).0, 413);

    // frames, the snapshot, audio and IQ; two readers of a radio are one of the radio's own
    assert_eq!(frame(&format!("{}/api/stream?bridge=b", s.base))["freq"], 101_000_000);
    assert_eq!(frame(&format!("{}/api/stream?smooth=1&bridge=b", s.base))["freq"], 101_000_000);
    assert_eq!(frame(&format!("{}/api/stream?smooth=1&bridge=nowhere", s.base))["error"], "no radio bridge nowhere is known here");
    assert_eq!(get(&format!("{}/api/spectrum?bridge=a", s.base)).1["schema"], "frame/1");
    assert_eq!(get(&format!("{}/readyz?bridge=a", s.base)).0, 200);
    let mut readers: Vec<_> = (0..2).map(|_| {
        let (status, heads, body) = send("GET", &format!("{}/api/audio?bridge=a", s.base), &[], "");
        assert_eq!(status, 200);
        assert!(heads.contains(&("content-type".into(), "audio/L16; rate=48000; channels=2".into())));
        body.into_reader()
    }).collect();
    for r in &mut readers { r.read_exact(&mut [0; 40_000]).unwrap(); }
    let radio = get(&format!("{}/api/status?bridge=a", s.base)).1["radio"].clone();
    assert_eq!((&radio["listeners"], &radio["iq_listeners"], &radio["streaming"]), (&json!(2), &json!(0), &json!(true)));
    send("GET", &format!("{}/api/iq?bridge=a", s.base), &[], "").2.into_reader().read_exact(&mut [0; 40_000]).unwrap();
    // with their numbers for who asks: the blocks follow one another, and one is given again as it was
    let (_, heads, body) = send("GET", &format!("{}/api/audio?bridge=a&numbered=1", s.base), &[], "");
    assert!(heads.contains(&("content-type".into(), MEDIA.into())));
    let (mut raw, mut blocks) = (vec![0; 40_000], Parser::new(MEDIA, 48_000));
    body.into_reader().read_exact(&mut raw).unwrap();
    let blocks = blocks.push(&raw, 0).unwrap();
    assert!(blocks.len() > 1 && holes(&blocks, 9).is_empty());
    let one = split(&blocks[1]).unwrap().0;
    let (status, _, body) = send("GET", &format!("{}{}&bridge=a", s.base, Piece { run: one.run, first: one.first, count: one.count }.path()), &[], "");
    let mut again = Vec::new();
    body.into_reader().read_to_end(&mut again).unwrap();
    let now = Head::read(&again.split_off(again.len() - HEAD)).unwrap();
    assert!(status == 200 && again == blocks[1] && now.run == one.run && now.first >= one.end(), "{now:?}");
    assert_eq!(get(&format!("{}/api/audio/again?bridge=a&run=1", s.base)).0, 400);
    let (status, heads, body) = send("GET", &format!("{}/api/recording?bridge=a&seconds=0.02", s.base), &[], "");
    assert!(status == 200 && heads.iter().any(|(n, v)| n == "content-disposition" && v.contains(".sigmf")), "{heads:?}");
    let mut file = Vec::new();
    body.into_reader().read_to_end(&mut file).unwrap();
    assert_eq!(sigmf::read(&file).unwrap().runs.iter().map(|r| r.0.count).sum::<u32>(), 8_000);
    assert_eq!(get(&format!("{}/api/recording?bridge=nowhere", s.base)).0, 503);
    drop(readers);
    until("a reader that left is not counted", || get(&format!("{}/api/status?bridge=a", s.base)).1["radio"]["listeners"] == 0);

    // the address for internet guests is one radio and has no management
    let (_, one) = get(&format!("{}/api/bridges", s.only));
    assert_eq!((one["bridges"].as_array().unwrap().len(), &one["bridges"][0]["id"], &one["bridges"][0]["source"]), (1, &json!("b"), &json!("self")));
    assert_eq!(get(&format!("{}/api/params?bridge=a", s.only)).0, 503);
    assert_eq!(get(&format!("{}/api/radios", s.only)).0, 404);

    // no such radio, or one switched off: a stream says so in itself, so that a page asks again
    for id in ["none", "off"] {
        assert_eq!(get(&format!("{}/api/status?bridge={id}", s.base)), (503, json!({ "error": format!("no radio bridge {id} is known here") })));
        assert_eq!(get(&format!("{}/api/audio?bridge={id}", s.base)).0, 503);
        assert_eq!(frame(&format!("{}/api/stream?bridge={id}", s.base))["error"], format!("no radio bridge {id} is known here"));
    }
    // without a key nobody manages
    assert_eq!(get(&format!("{}/api/radios", s.base)).0, 403);
}

#[test]
fn the_page_and_the_documents_are_served_and_other_sites_only_as_named() {
    let s = site("page", json!([]), "", "");
    let page = |q: &str| get(&format!("{}/{q}", s.base));
    assert_eq!((page("").1, page("index.html?lang=cs").1), (json!("the page"), json!("stránka")));
    for lang in ["?lang=de", "?lang=..", "?lang=%2e%2E", "?lang=%", "?lang=c+s"] {
        assert_eq!(page(lang).1, "the page");
    }
    let (_, heads, mut wasm) = send("GET", &format!("{}/rhai.wasm", s.base), &[], "");
    assert!(heads.contains(&("content-type".into(), "application/wasm".into())) && heads.contains(&("cache-control".into(), "no-store".into())));
    assert_eq!(wasm.read_to_vec().unwrap(), b"\0asm");
    for (ext, mime, body) in [("js", "text/javascript", "script"), ("css", "text/css", "styles")] {
        let url = format!("{}/assets/maplibre-gl.{ext}", s.base);
        let (code, heads, mut reply) = send("GET", &url, &[], "");
        assert_eq!(code, 200);
        assert!(heads.contains(&("content-type".into(), mime.into())));
        assert_eq!(reply.read_to_vec().unwrap(), body.as_bytes());
    }
    // Only the two map assets are served, and a missing bundle is still a 404.
    std::fs::remove_file(s.dir.0.join("assets/maplibre-gl.css")).unwrap();
    for path in ["assets/maplibre-gl.css", "assets/other.js", "assets/site.css", "assets/../app/index.html"] {
        assert_eq!(page(path).0, 404, "{path}");
    }
    for (path, key) in [("openapi.json", "paths"), ("api/bands", "bands"), ("api/modules", "modules"), ("api/module?mhz=121.5", "module"), ("api/protocols", "protocols"), ("api/jobs", "kinds"), ("api/entities", "kinds")] {
        assert!(!page(path).1[key].is_null(), "{path}");
    }
    for wrong in ["api/module", "api/module?mhz=", "api/module?mhz=air", "api/module?mhz=0"] {
        assert_eq!(page(wrong), (400, json!({ "error": "mhz must be a number from 0.001 to 10000" })), "{wrong}");
    }
    assert_eq!((page("healthz").1, page("nowhere").0, send("PUT", &format!("{}/healthz", s.base), &[], "").0), (json!({ "ok": true }), 404, 404));
    assert_eq!(page("api/bridges").1["bridges"], json!([]));
    assert_eq!(page("api/status"), (503, json!({ "error": "no radio is switched on here" })));

    let ask = |method: &str, origin: &str| {
        let (status, heads, _) = send(method, &format!("{}/api/tune", s.base), &[("Origin", origin)], "");
        (status, heads.iter().find(|(n, _)| n == "access-control-allow-origin").map(|(_, v)| v.clone()))
    };
    assert_eq!((ask("OPTIONS", SITE), ask("OPTIONS", "https://other.example")), ((204, Some(SITE.into())), (403, None)));
    // named and the server's own page get as far as the radio, which is not there; another site does not
    assert_eq!((ask("POST", SITE).0, ask("POST", &s.base).0, ask("POST", "https://other.example").0), (503, 503, 403));
}

#[test]
fn a_radio_that_cannot_begin_a_job_says_so_and_is_not_tuned_without_it() {
    use waveglass::runner::Tuned;
    assert!(matches!(began(Some((200, json!({ "freq": 1e8, "rate": 2e6 })))), Tuned::Band(f, r, _) if (f, r) == (1e8, 2e6)));
    assert!(matches!(began(Some((400, json!({ "error": "no" })))), Tuned::Refused(why) if why == "no"));
    assert!(matches!(began(Some((400, json!({})))), Tuned::Refused(why) if why == "its radio refuses the tuning"));
    assert!(matches!(began(Some((404, json!({ "error": "not found" })))), Tuned::Refused(why) if why.contains("another version")));
    assert!(matches!(began(Some((409, json!({ "configuration": 2 })))), Tuned::Since), "somebody tuned it since");
    for said in [None, Some((503, json!({})))] {
        assert!(matches!(began(said), Tuned::Again(_)));
    }
}

#[test]
fn a_page_is_the_servers_own_only_under_a_name_no_stranger_can_own() {
    for (origin, host, own) in [
        ("http://192.0.2.5:8073", "192.0.2.5:8073", true), ("http://[2001:db8::1]:8073", "[2001:db8::1]:8073", true),
        ("http://localhost:8073", "localhost:8073", true), ("http://attic", "attic", true), ("http://attic.local:8073", "Attic.local:8073", true),
        ("http://attic.tail1.ts.net", "attic.tail1.ts.net", true), ("https://radio.example:8443", "radio.example:8443", true),
        ("http://stranger.example:8073", "stranger.example:8073", false), ("http://192.0.2.5.example", "192.0.2.5.example", false),
        ("https://other.example", "radio.example", false), ("http://192.0.2.5:8080", "192.0.2.5:8073", false), ("http://192.0.2.5", "", false),
        ("null", "null", false), ("ftp://attic", "attic", false), ("http://", "", false), ("http://[::1", "[::1", false),
    ] {
        assert_eq!(own_page(origin, host), own, "{origin} at {host}");
    }
}

#[test]
fn a_token_guards_the_tuning_and_the_admin_key_the_antennas_voltage() {
    let radios = json!([{ "id": "a", "name": "A", "driver": "sim", "enabled": true }, { "id": "r", "name": "R", "driver": "rtlsdr", "enabled": true }]);
    let s = site("token", radios, TOKEN, &digest(KEY));
    up(&s, &["a"]);
    // the other one has no device and never comes up, but its program says what its switches do
    until("the program of r runs", || manage(&s, "GET", "", Value::Null).1["radios"][1]["state"]["process"] == "up");
    let tune = |q: &str, key: &str, body: Value| post(&format!("{}/api/tune?bridge={q}", s.base), &[("Authorization", &format!("Bearer {key}"))], body);
    assert_eq!(post(&format!("{}/api/tune", s.base), &[], json!({})).0, 401);
    assert_eq!((tune("a", "opensesamo", json!({})).0, tune("a", TOKEN, json!({ "freq": 98_800_000 })).0, tune("a", KEY, json!({})).0), (401, 200, 200));
    let bridges = get(&format!("{}/api/bridges", s.base)).1;
    assert_eq!((&bridges["bridges"][0]["tune_needs_token"], &get(&format!("{}/api/status", s.base)).1["tune_needs_token"]), (&json!(true), &json!(true)));
    // the switch by itself or among the others; off is anybody's
    for body in [json!({ "biastee": true }), json!({ "switches": { "biastee": true } }), json!({ "switches": { "biastee": 1 } }), json!({ "take": true, "biastee": true }), json!({ "take": "page", "switches": { "biastee": true } })] {
        let (status, why) = tune("r", TOKEN, body);
        assert_eq!(status, 401);
        assert!(why["error"].as_str().unwrap().contains("only with the admin key"), "{why}");
    }
    assert_ne!(tune("r", TOKEN, json!({ "switches": { "biastee": false } })).0, 401);
    assert_ne!(tune("r", KEY, json!({ "switches": { "biastee": true } })).0, 401); // the key may ask for it; no library is in reach (no_radio), so no antenna is
}

#[test]
fn radios_are_added_changed_switched_and_removed_while_the_others_play_and_a_restart_remembers() {
    let s = site("manage", two(), "", &digest(KEY));
    up(&s, &["a", "b"]);
    let list = manage(&s, "GET", "", Value::Null).1;
    assert_eq!((&list["revision"], &list["radios"][2]["state"]["process"], &list["radios"][0]["state"]["process"]), (&json!(1), &json!("off"), &json!("up")));

    // who may not: no key, a wrong one, another site's page (a named one too), a body no page may send unasked
    let url = format!("{}/api/radios", s.base);
    let key = format!("Bearer {KEY}");
    let json_kind = ("Content-Type", "application/json");
    assert_eq!((get(&url).0, said(send("GET", &url, &[("Authorization", "Bearer no")], "")).0), (401, 401));
    assert_eq!((send("GET", &url, &[("Authorization", &key), ("Origin", SITE)], "").0, send("GET", &url, &[("Authorization", &key), ("Origin", &s.base)], "").0), (403, 200));
    assert_eq!(send("POST", &url, &[("Authorization", &key), ("Content-Type", "text/plain")], "{}").0, 415);
    assert_eq!(send("POST", &url, &[("Authorization", &key), json_kind], "[]").0, 400);

    // one stream of a plays through every change to the others
    let mut playing = send("GET", &format!("{}/api/audio?bridge=a", s.base), &[], "").2.into_reader();
    let mut plays = || playing.read_exact(&mut [0; 20_000]).unwrap();
    plays();
    let (status, now) = manage(&s, "POST", "", json!({ "id": "c", "name": "Cellar", "driver": "sim", "enabled": true, "start": { "freq": 105_000_000 } }));
    assert_eq!((status, &now["revision"]), (200, &json!(2)));
    up(&s, &["c"]);
    assert_eq!(manage(&s, "POST", "", json!({ "id": "c", "name": "Again", "driver": "sim" })).0, 400);
    assert_eq!(manage(&s, "PATCH", "/c", json!({ "revision": 1, "name": "Late" })).0, 409);
    assert_eq!(manage(&s, "PATCH", "/c", json!({ "name": "No revision" })).0, 400);
    assert_eq!(manage(&s, "PATCH", "/c", json!({ "revision": 2, "volume": 3 })).0, 400);
    assert_eq!(manage(&s, "PATCH", "/c", json!({ "revision": 2, "enabled": "yes" })).0, 400);
    assert_eq!(manage(&s, "PATCH", "/none", json!({ "revision": 2 })).0, 404);
    let all = json!({ "revision": 2, "name": "Vault", "driver": "sim", "device": { "serial": "7" }, "start": { "freq": 104_000_000 }, "enabled": true });
    assert_eq!(manage(&s, "PATCH", "/c", all).1["radios"][3]["name"], "Vault");
    until("the changed radio starts with its new tuning", || get(&format!("{}/api/params?bridge=c", s.base)).1["freq"] == 104_000_000);
    assert_eq!(manage(&s, "PATCH", "/b", json!({ "revision": 0, "enabled": false })).0, 200);
    assert_eq!(get(&format!("{}/api/params?bridge=b", s.base)).0, 503);
    assert_eq!((manage(&s, "DELETE", "/c", Value::Null).0, manage(&s, "DELETE", "/c?revision=1", Value::Null).0, manage(&s, "DELETE", "/c?revision=3", Value::Null).0), (400, 409, 200));
    assert_eq!((manage(&s, "DELETE", "", Value::Null).0, manage(&s, "PUT", "", json!({ "revision": 5 })).0), (405, 400));
    plays();

    // what an export gives, an import takes back
    let mut now = manage(&s, "GET", "", Value::Null).1;
    now.as_object_mut().unwrap().remove("drivers");
    now.as_object_mut().unwrap().remove("broken");
    now["radios"].as_array_mut().unwrap().iter_mut().for_each(|r| { r.as_object_mut().unwrap().remove("state"); });
    assert_eq!(manage(&s, "PUT", "", now.clone()).0, 200);
    let kept = Registry::open(s.dir.0.join("radios.json")).radios().unwrap();
    assert_eq!(kept.radios.iter().map(|r| (r.id.as_str(), r.enabled)).collect::<Vec<_>>(), [("a", true), ("b", false), ("off", false)]);
    plays();
}

#[test]
fn found_devices_name_their_radio_and_what_each_driver_takes_is_told() {
    let radios = json!([{ "id": "a", "name": "Attic", "driver": "hackrf", "device": { "serial": "1" } }, { "id": "b", "name": "Any", "driver": "rtlsdr" }]);
    let s = site("found", radios, "", &digest(KEY));
    assert_eq!(manage(&s, "GET", "/found", Value::Null).0, 503, "nothing answered");
    let devices = json!([{ "driver": "hackrf", "serial": "1" }, { "driver": "hackrf", "serial": "2" }, { "driver": "rtlsdr", "serial": "3" }]);
    std::fs::write(s.dir.0.join("found"), format!("a driver's own words\n{devices}\n")).unwrap();
    let (status, found) = manage(&s, "GET", "/found", Value::Null);
    assert_eq!((status, found["devices"].as_array().unwrap().iter().map(|d| d["radio"].clone()).collect::<Vec<_>>()), (200, vec![json!("a"), Value::Null, json!("b")]));
    assert_eq!(get(&format!("{}/api/radios/found", s.base)).0, 401, "only with the key");

    let c = find("/srv/waveglass".into())();
    assert_eq!((c.get_program(), c.get_args().collect::<Vec<_>>()), ("/srv/waveglass".as_ref(), vec!["find".as_ref()]));

    let all = manage(&s, "GET", "", Value::Null).1;
    assert_eq!(all["drivers"].as_object().unwrap().keys().collect::<Vec<_>>(), ["hackrf", "rtlsdr", "sim"]);
    assert_eq!((&all["drivers"]["rtlsdr"]["switches"][0]["powers_antenna"], &all["drivers"]["hackrf"]["library"]), (&json!(true), &Value::Null));
}

#[test]
fn a_job_of_a_newer_server_stops_no_radio_and_an_import_starts_no_stopped_one() {
    let later = json!({ "kind": "later", "tuning": { "freq": 1 } });
    let watch = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    let mut stopped = watch.clone();
    stopped["on"] = json!(false);
    let radios = json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": later },
                        { "id": "b", "name": "Garden", "driver": "sim", "enabled": true, "job": stopped }]);
    let s = site("later", radios, "", &digest(KEY));
    up(&s, &["a", "b"]);
    let public = job_of(&s.base, "a");
    assert_eq!((&public["state"], &public["code"], &public["why"], &public["kind"]), (&json!("failed"), &json!("not-understood"), &json!("this server cannot take its job"), &json!("later")));
    let all = manage(&s, "GET", "", Value::Null).1;
    assert_eq!(all["radios"][0]["state"]["job"]["why"], "there is no such kind of job; there is watch, decode, scan, listen", "its operator reads why");
    // brought back as a file whose job runs: it stays stopped, and what nobody understood stays in the file
    let mut next: Vec<Value> = all["radios"].as_array().unwrap().clone();
    next.iter_mut().for_each(|r| { r.as_object_mut().unwrap().remove("state"); });
    next[1]["job"] = watch.clone();
    let (status, now) = manage(&s, "PUT", "", json!({ "revision": all["revision"], "radios": next }));
    assert_eq!((status, &now["radios"][1]["job"]), (200, &stopped));
    let on_disk = || serde_json::from_slice::<Value>(&std::fs::read(s.dir.0.join("radios.json")).unwrap()).unwrap()["radios"][0].get("job").cloned();
    assert_eq!(on_disk(), Some(later));
    // its operator takes it away
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": now["radios"][0]["revision"], "job": null })).0, 200);
    assert_eq!((on_disk(), job_of(&s.base, "a")), (None, Value::Null));
}

#[test]
fn an_import_starts_nothing_new_and_puts_no_voltage_on_an_antenna() {
    let s = site("import", json!([]), "", &digest(KEY));
    let start = json!({ "freq": 98_000_000, "biastee": true, "switches": { "biastee": true }, "settings": { "feed": true } });
    let (status, now) = manage(&s, "PUT", "", json!({ "revision": 1, "radios": [{ "id": "n", "name": "New", "driver": "rtlsdr", "enabled": true, "start": start }] }));
    assert_eq!((status, &now["radios"][0]["enabled"], &now["radios"][0]["start"]), (200, &json!(false), &json!({ "freq": 98_000_000, "switches": {} })));
}

/// How the job of a radio fares, as anybody who may see the radio reads it.
fn job_of(base: &str, id: &str) -> Value {
    let all = get(&format!("{base}/api/bridges")).1;
    all["bridges"].as_array().unwrap().iter().find(|b| b["id"] == id).map_or(Value::Null, |b| b["job"].clone())
}
fn job_is(base: &str, id: &str, state: &str) -> Value {
    let mut now = Value::Null;
    until(&format!("the job is {state}"), || { now = job_of(base, id); now["state"] == state });
    now
}

#[test]
fn a_radio_that_listens_on_citizens_band_keeps_the_receiver_of_that_band() {
    let cb = "waveglass.profile.analog.fm.citizens-band";
    let listen = json!({ "kind": "listen", "tuning": { "freq": 27_215_000, "listen": 26_965_000, "profile": cb, "rate": 2_000_000 } });
    let s = site("job-cb", json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": listen }]), "", &digest(KEY));
    let now = job_is(&s.base, "a", "running");
    assert_eq!((&now["tuning"], &now["last"]["station"]["hz"]), (&listen["tuning"], &json!(26_965_000)));
    let stands = || {
        let p = &get(&format!("{}/api/status?bridge=a", s.base)).1["params"];
        json!([p["freq"], p["listen"], p["mode"], p["width"], p["parameters"]["deviation"], p["parameters"]["audio_cut"]])
    };
    let its = json!([27_215_000, 26_965_000, cb, 8000, 2500, 3000]);
    assert_eq!(stands(), its);
    // the narrow receiver of the other bands is another one, and it is refused; its own is what stands there already
    let tune = |body: Value| post(&format!("{}/api/tune?bridge=a", s.base), &[], body);
    let (code, why) = tune(json!({ "mode": "nfm" }));
    assert_eq!((code, &why["job"]), (409, &json!("listen")), "{why}");
    assert_eq!((tune(json!({ "mode": cb })).0, tune(json!({ "width": 12_000 })).0), (200, 409));
    assert_eq!((stands(), job_of(&s.base, "a")["state"].clone()), (its, json!("running")));
}

/// What a job does not name of its receiver is that receiver's own default: not what the radio is saved with, and not
/// what somebody had there.
#[test]
fn a_job_that_names_only_its_receiver_has_that_receivers_defaults_whoever_was_there() {
    let listen = json!({ "kind": "listen", "tuning": { "freq": 446_250_000, "listen": 446_056_250, "profile": "nfm", "rate": 2_000_000 } });
    let start = json!({ "profile": "nfm", "parameters": { "width": 8000, "deviation": 2000 } });
    let s = site("job-defaults", json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "start": start, "job": listen }]), "", &digest(KEY));
    let nfm = "waveglass.profile.analog.fm.voice";
    let own: serde_json::Map<String, Value> = waveglass_profile::Registry::shipped().profile(nfm).unwrap().parameters.iter().map(|(name, p)| (name.clone(), p.default.clone())).collect();
    let its = json!({ "profile": nfm, "parameters": own });
    let stands = || {
        let p = &get(&format!("{}/api/status?bridge=a", s.base)).1["params"];
        json!({ "profile": p["profile"], "parameters": p["parameters"] })
    };
    assert_eq!((&job_is(&s.base, "a", "running")["receiver"], stands()), (&its, its.clone()), "not as the radio is saved");
    let tune = |body: Value| post(&format!("{}/api/tune?bridge=a", s.base), &[], body);
    for theirs in [json!({ "take": true, "mode": "nfm", "parameters": { "width": 6000, "deviation": 3000 } }),
                   json!({ "take": true, "mode": "am", "parameters": { "width": 6000 } }),
                   json!({ "take": true, "mode": "wfm", "stereo": false, "deemph": 75 })] {
        let (code, now) = tune(theirs.clone());
        let job = job_of(&s.base, "a");
        assert_eq!((code, &job["state"], &job["receiver"], &job["tuning"]), (200, &json!("paused"), &its, &listen["tuning"]), "{now}");
        assert_ne!(stands(), its, "{theirs}");
        assert_eq!(tune(json!({ "give": true })).0, 200);
        job_is(&s.base, "a", "running");
        assert_eq!(stands(), its, "after {theirs}");
    }
}

/// Whoever says `holds=0` takes what the radio receives anyway: a job that waits for the radio starts beside them.
#[test]
fn a_job_waits_for_who_uses_the_radio_and_not_for_who_only_looks() {
    let s = site("holds", json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true }]), "", &digest(KEY));
    up(&s, &["a"]);
    let read = |query: &str| {
        let mut one = send("GET", &format!("{}/api/stream?{query}", s.base), &[], "").2.into_reader();
        one.read_exact(&mut [0; 2000]).unwrap();
        one
    };
    let (page, looks) = (read("smooth=1"), read("holds=0"));
    assert_eq!(get(&format!("{}/api/status", s.base)).1["radio"]["viewers"], 2, "both are readers");
    let job = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": 0, "job": job })).0, 200);
    until("it waits for the page", || job_of(&s.base, "a")["code"] == "in-use");
    drop(page);
    // a spectrum asked for in the same way keeps it waiting no longer either
    until("it runs beside who only looks", || {
        assert_eq!(get(&format!("{}/api/spectrum?holds=0", s.base)).0, 200);
        job_of(&s.base, "a")["state"] == "running"
    });
    drop(looks);
    // an age is counted from the server's own clock, which stands beside the jobs
    let all = get(&format!("{}/api/bridges", s.base)).1;
    let status = get(&format!("{}/api/status", s.base)).1;
    let since = status["job"]["since"].as_f64().unwrap();
    assert!((0.0..60.0).contains(&(status["now"].as_f64().unwrap() - since)) && (0.0..60.0).contains(&(all["now"].as_f64().unwrap() - since)), "{status}");
}

#[test]
fn a_radio_does_its_job_with_no_page_open_and_is_tuned_elsewhere_only_by_who_takes_it_over() {
    let watch = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    let radios = json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": watch },
                        { "id": "b", "name": "Garden", "driver": "sim", "enabled": true, "start": { "freq": 99_600_000 } }]);
    let s = site("jobs", radios, "", &digest(KEY));
    let now = job_is(&s.base, "a", "running");
    let last = &now["last"];
    assert!(last["at"].as_f64().unwrap() > 1.7e9 && last["floor_dbfs"].as_f64().unwrap() < 0.0, "{now}");
    assert_eq!((&now["kind"], &now["tuning"], now.get("why")), (&watch["kind"], &watch["tuning"], None));
    let status = |id: &str| get(&format!("{}/api/status?bridge={id}", s.base)).1;
    let of_a = status("a");
    assert_eq!((&of_a["job"]["state"], &of_a["radio"]["streaming"], &of_a["radio"]["viewers"], &of_a["params"]["freq"]), (&json!("running"), &json!(true), &json!(1), &json!(433_920_000)));
    // the job alone, with a page beside it, and alone again: `viewers` counts both, and the job is told apart
    let watched = || { let r = &status("a")["radio"]; json!([r["viewers"], r["job_viewers"], r["listeners"]]) };
    assert_eq!(watched(), json!([1, 1, 0]));
    let mut page = send("GET", &format!("{}/api/stream?bridge=a", s.base), &[], "").2.into_reader();
    page.read_exact(&mut [0; 2000]).unwrap();
    assert_eq!(watched(), json!([2, 1, 0]));
    drop(page);
    until("the page left", || watched() == json!([1, 1, 0]));
    assert_eq!(get(&format!("{}/api/readings?bridge=a", s.base)), (404, json!({ "error": "the radio Attic has no job that keeps readings" })));
    // an agent reads it with the tools it had
    for name in ["bridges", "status"] {
        let told = post(&format!("{}/mcp?bridge=a", s.base), &[("Content-Type", "application/json")], json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": name, "arguments": {} } })).1.to_string();
        assert!(told.contains("433920000") && told.contains("strongest"), "{name}: {told}");
    }
    // the tool for jobs alone says the kinds too, only of the radios that have one, and takes nothing to set
    let jobs = |arguments: Value| {
        let told = post(&format!("{}/mcp?bridge=a", s.base), &[("Content-Type", "application/json")], json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "jobs", "arguments": arguments } })).1;
        told["result"]["content"][0]["text"].as_str().unwrap().to_owned()
    };
    let told: Value = serde_json::from_str(&jobs(json!({}))).unwrap();
    assert_eq!((told["radios"].as_array().unwrap().len(), &told["radios"][0]["bridge"], &told["radios"][0]["job"]["kind"]), (1, &json!("a"), &json!("watch")));
    assert_eq!(told["kinds"], get(&format!("{}/api/jobs", s.base)).1["kinds"]);
    assert_eq!(jobs(json!({ "work": "stop" })), "unknown argument(s): work");
    // a radio without one is as it was
    up(&s, &["b"]);
    assert_eq!((job_of(&s.base, "b"), status("b").get("job"), &status("b")["radio"]["streaming"]), (Value::Null, None, &json!(false)));

    // a tuning that would take it from its band is refused with the job's name; one inside it is not
    let tune = |body: Value| post(&format!("{}/api/tune?bridge=a", s.base), &[], body);
    let busy = json!({ "job": "watch", "error": "this radio works for its job watch: take it over first, with take" });
    assert_eq!(tune(json!({ "freq": 98_000_000 })), (409, busy));
    assert_eq!((tune(json!({ "listen": 433_500_000 })).0, status("a")["job"]["state"].clone()), (200, json!("running")));
    // an agent hears the same, and takes it over with its own tool
    let agent = |arguments: Value| post(&format!("{}/mcp?bridge=a", s.base), &[("Content-Type", "application/json")], json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "tune", "arguments": arguments } })).1;
    let no = agent(json!({ "freq_mhz": 98 }));
    assert!(no["result"]["isError"] == true && no.to_string().contains("works for its job watch"), "{no}");
    let before = status("a")["params"].clone();
    agent(json!({ "freq_mhz": 99, "span_mhz": 4, "gains": { "lna": 40 }, "fft": 1024, "take_over": true }));
    assert_eq!((&status("a")["params"]["rate"], &status("a")["params"]["gains"]["lna"]), (&json!(4_000_000), &json!(40)));
    assert_eq!((job_of(&s.base, "a")["held"]["by"].clone(), status("a")["params"]["freq"].clone()), (json!("agent"), json!(99_000_000)));
    assert_eq!((get(&format!("{}/api/spectrum?bridge=a", s.base)).0, job_of(&s.base, "a")["state"].clone()), (200, json!("paused")));
    agent(json!({ "give_back": true }));
    job_is(&s.base, "a", "running");
    let after = status("a")["params"].clone();
    for its in ["freq", "rate", "fft", "gains", "switches"] {
        assert_eq!(after[its], before[its], "{its}: nothing of who had it stays");
    }
    // a band that brings the receiver of CB brings it with the take-over alone, and its deviation with it
    let cb = json!({ "freq": 26_985_000, "listen": 26_965_000, "mode": "waveglass.profile.analog.fm.citizens-band" });
    let receives = || { let p = status("a")["params"].clone(); json!([p["freq"], p["mode"], p["width"], p["parameters"]["deviation"]]) };
    let stood = receives();
    assert_eq!((tune(cb.clone()).0, receives()), (409, stood.clone()), "refused, it brings nothing");
    let mut taking = cb.clone();
    taking["take"] = json!(true);
    assert_eq!((tune(taking).0, receives()), (200, json!([26_985_000, cb["mode"], 8000, 2500])));
    assert_eq!(tune(json!({ "give": true })).0, 200);
    job_is(&s.base, "a", "running");
    assert_eq!(receives(), stood, "the job goes on without it");
    // only the server itself begins a job
    assert_eq!(post(&format!("{}/api/job?bridge=a", s.base), &[], json!({ "start": {}, "tuning": {} })).0, 404);
    // a tuning the radio does not take pauses nothing, and take and give say what they are
    assert_eq!((tune(json!({ "freq": 1, "take": true })).0, job_of(&s.base, "a")["state"].clone()), (400, json!("running")));
    assert_eq!(tune(json!({ "take": "somebody" })), (400, json!({ "error": "take is true, or who takes the radio: page, agent, remote, program" })));
    for body in [json!({ "give": true, "freq": 98_000_000 }), json!({ "give": 1 }), json!({ "give": true, "take": true })] {
        assert_eq!(tune(body), (400, json!({ "error": "give takes true, and nothing beside it" })));
    }
    assert_eq!(tune(json!({ "freq": 98_000_000, "take": true })).0, 200);
    let held = job_of(&s.base, "a");
    assert_eq!((&held["state"], &held["code"], &held["held"]["by"]), (&json!("paused"), &json!("taken"), &json!("program")));
    until("the device is let go", || status("a")["radio"]["streaming"] == false);
    assert_eq!(watched(), json!([0, 0, 0]));
    assert_eq!((tune(json!({ "freq": 97_000_000, "take": false })).0, status("a")["params"]["freq"].clone()), (200, json!(97_000_000)), "it is theirs");
    let revision = |id: &str| manage(&s, "GET", "", Value::Null).1["radios"].as_array().unwrap().iter().find(|r| r["id"] == id).unwrap()["revision"].clone();
    let change = |id: &str, mut body: Value| { body["revision"] = revision(id); manage(&s, "PATCH", &format!("/{id}"), body) };
    let starts = || manage(&s, "GET", "", Value::Null).1["radios"][0]["state"]["starts"].clone();
    let was = starts();
    let (code, all) = change("a", json!({ "work": "start" }));
    assert_eq!((code, &all["radios"][0]["job"]), (200, &watch), "its record is as it was saved");
    job_is(&s.base, "a", "running");
    assert_eq!(status("a")["params"]["freq"], 433_920_000);

    // stopped, it is off at once and in the file
    let (_, all) = change("a", json!({ "work": "stop" }));
    assert_eq!((&all["radios"][0]["job"]["on"], &all["radios"][0]["state"]["job"]["state"]), (&json!(false), &json!("off")));
    until("the device is let go", || status("a")["radio"]["streaming"] == false);
    let kept = Registry::open(s.dir.0.join("radios.json")).radios().unwrap();
    assert!(!kept.radios[0].job.as_ref().unwrap().wanted());
    assert_eq!(change("a", json!({ "work": "start" })).1["radios"][0]["job"], watch);
    assert_eq!(starts(), was, "no change of a job starts the radio's process again");

    // saved beside a listener, it leaves them their tuning until they have gone
    assert_eq!(post(&format!("{}/api/tune?bridge=b", s.base), &[], json!({ "listen": 99_600_000 })).0, 200);
    let mut listens = send("GET", &format!("{}/api/audio?bridge=b", s.base), &[], "").2.into_reader();
    listens.read_exact(&mut [0; 4000]).unwrap();
    assert_eq!(change("b", json!({ "job": watch })).0, 200);
    until("it says why it waits", || job_of(&s.base, "b")["why"] == "somebody uses the radio: it starts when they have left");
    listens.read_exact(&mut [0; 40_000]).unwrap();
    assert_eq!((job_of(&s.base, "b")["state"].clone(), status("b")["params"]["freq"].clone()), (json!("starting"), json!(99_600_000)));
    // a guest's address reads it and changes nothing
    assert_eq!(job_of(&s.only, "b")["state"], "starting");
    let key = format!("Bearer {KEY}");
    let asks = [("Authorization", key.as_str()), ("Content-Type", "application/json")];
    assert_eq!(said(send("PATCH", &format!("{}/api/radios/b", s.only), &asks, "{\"revision\":1,\"work\":\"start\"}")).0, 404);
    assert_eq!(said(send("PATCH", &format!("{}/api/radios/b", s.base), &asks[1..], "{\"revision\":1,\"work\":\"start\"}")).0, 401);
    drop(listens);
    job_is(&s.base, "b", "running");
    assert_eq!(change("b", json!({ "job": null })).1["radios"][1].get("job"), None);
    assert_eq!(job_of(&s.base, "b"), Value::Null);

    // a tuning its radio does not take is said in the radio's words
    let far = change("a", json!({ "job": { "kind": "watch", "tuning": { "freq": 1 } }, "work": "start" }));
    assert_eq!((far.0, &far.1["field"], &far.1["error"]), (400, &json!("tuning.freq"), &json!("radio a: freq must be within 1000000..6000000000 Hz")));
    assert_eq!(change("a", json!({ "job": null, "start": { "freq": 2_000_000 } })).0, 200);
    // one that got in all the same, by a file or a record that is another one now, fails in the radio's own words
    drop(s);
    let s = site("job-far", json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": { "kind": "watch", "tuning": { "freq": 1 } } }]), "", &digest(KEY));
    assert!(job_is(&s.base, "a", "failed")["why"].as_str().unwrap().starts_with("freq must be within"));
    let all = format!("{}{}", job_of(&s.base, "a"), manage(&s, "GET", "", Value::Null).1);
    assert!(!all.contains(KEY) && !all.contains(&digest(KEY)) && !all.contains("127.0.0.1"));
}

#[test]
fn a_job_that_powers_an_antenna_or_says_what_it_may_not_is_never_saved() {
    let s = site("job-refused", json!([{ "id": "r", "name": "R", "driver": "rtlsdr" }, { "id": "x", "name": "X", "driver": "gone" }]), "", &digest(KEY));
    let no = |(status, why): (u16, Value)| { assert_eq!(status, 400, "{why}"); why["error"].as_str().unwrap().to_owned() };
    let watch = |more: Value| { let mut t = json!({ "freq": 433_920_000 }); t.as_object_mut().unwrap().extend(more.as_object().unwrap().clone()); json!({ "kind": "watch", "tuning": t }) };
    let bias = watch(json!({ "switches": { "biastee": true } }));
    let radio = |job: &Value| json!({ "id": "n", "name": "N", "driver": "rtlsdr", "job": job });
    let told = "Bias tee (4.5 V on the antenna): no job switches this on, it can damage what is connected";
    assert_eq!(no(manage(&s, "PATCH", "/r", json!({ "revision": 0, "job": bias }))), format!("radio r: {told}"));
    assert_eq!(no(manage(&s, "POST", "", radio(&bias))), format!("radio n: {told}"));
    assert_eq!(no(manage(&s, "PUT", "", json!({ "revision": 1, "radios": [radio(&bias)] }))), format!("radio n: {told}"));
    assert_eq!(no(manage(&s, "PATCH", "/r", json!({ "revision": 0, "job": watch(json!({ "biastee": true, "tx": 1 })) }))), "radio r: the tuning of a job of the kind watch takes no biastee, tx");
    assert_eq!(no(manage(&s, "PATCH", "/r", json!({ "revision": 0, "work": "start" }))), "radio r: it has no job");
    assert!(no(manage(&s, "PATCH", "/r", json!({ "revision": 0, "work": "dance" }))).starts_with("work: "));
    assert!(no(manage(&s, "PATCH", "/x", json!({ "revision": 0, "job": watch(json!({})) }))).starts_with("radio x: the driver of X is not readable"));
    assert_eq!(manage(&s, "GET", "", Value::Null).1["revision"], 1, "nothing was kept");

    // a job from a file is kept stopped; one this radio has already goes on
    let mine = watch(json!({ "switches": { "biastee": false } }));
    let (_, all) = manage(&s, "PATCH", "/r", json!({ "revision": 0, "job": mine }));
    assert_eq!((&all["radios"][0]["job"], &all["radios"][0]["state"]["job"]), (&mine, &json!({ "state": "off", "since": all["radios"][0]["state"]["job"]["since"], "code": "switched-off", "why": "its radio is switched off" })));
    let r = json!({ "id": "r", "name": "R", "driver": "rtlsdr", "job": mine });
    let (_, all) = manage(&s, "PUT", "", json!({ "revision": 2, "radios": [r, radio(&watch(json!({})))] }));
    assert_eq!((all["radios"][0]["job"].get("on"), &all["radios"][1]["job"]["on"]), (None, &json!(false)));
}

/// The program as an operator uses it: a key, a server, radios from the command line, a restart.
#[test]
fn the_program_makes_a_key_serves_and_manages_and_finds_its_radios_again() {
    use std::process::{Child, Command, Stdio};
    struct Running(Child);
    impl Drop for Running {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }
    let dir = Dir(std::env::temp_dir().join(format!("waveglass-program-{}", std::process::id())));
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap();
    let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let run = |args: &[&str], key: &str, root: &Path| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_waveglass"));
        c.args(args).env("WAVEGLASS_STATE", dir.0.join("state")).env("WAVEGLASS_ROOT", root).env("WAVEGLASS_PORT", port.to_string())
            .env("WAVEGLASS_ONLY", "a=127.0.0.1:0").env("WAVEGLASS_ADMIN_KEY", key).env("WAVEGLASS_URL", format!("http://127.0.0.1:{port}")).env_remove("WAVEGLASS_ADDR");
        c
    };
    let text = |mut c: Command| {
        let out = c.output().unwrap();
        (out.status.success(), String::from_utf8(out.stdout).unwrap().trim().to_owned() + String::from_utf8(out.stderr).unwrap().as_str())
    };
    let made = run(&["admin-key"], "", &root).output().unwrap();
    let key = String::from_utf8(made.stdout).unwrap().trim().to_owned();
    assert_eq!((key.len(), std::fs::read_to_string(dir.0.join("state/admin.sha256")).unwrap()), (64, digest(&key)));
    let start = || {
        let mut child = run(&["serve"], "", &root).stdout(Stdio::piped()).spawn().unwrap();
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        assert_eq!(lines.next().unwrap().unwrap(), format!("waveglass on http://127.0.0.1:{port} (every radio)"));
        assert!(lines.next().unwrap().unwrap().ends_with("(a)"));
        (Running(child), lines)
    };
    let radio = |args: &[&str]| text(run(&[&["radio"], args].concat(), &key, &root));
    assert!(!radio(&["list"]).0, "no server runs yet");
    let server = start();
    assert_eq!(radio(&["list"]), (true, "no radio is configured".into()));
    assert!(radio(&["add", "a", "sim", "name=Attic", "serial=1"]).1.contains("Attic"));
    assert!(radio(&["on", "a"]).0);
    until("the radio is up", || radio(&["list"]).1.contains(" up "));
    let url = format!("http://127.0.0.1:{port}/api/tune");
    assert_eq!(post(&url, &[], json!({ "freq": 101_000_000 })).0, 200);
    assert_eq!(post(&url, &[], json!({ "ppm": 12.5 })).1["ppm"], 12.5);
    assert!(radio(&["keep", "a"]).0);
    let kept: Value = serde_json::from_str(&std::fs::read_to_string(dir.0.join("state/radios.json")).unwrap()).unwrap();
    assert_eq!((&kept["radios"][0]["start"]["freq"], &kept["radios"][0]["start"]["ppm"]), (&json!(101_000_000), &Value::Null), "the correction is the device's, not a start's");
    let crystal = dir.0.join("state/crystals/sim_201.json");
    until("the correction is kept", || std::fs::read_to_string(&crystal).is_ok_and(|text| text.contains("12.5")));
    assert_eq!(radio(&["job", "a"]), (true, "no job".into()));
    let set = radio(&["job", "a", "watch", "freq=433920000", "rate=2000000", "gains.lna=16", "gains.vga=20"]);
    assert!(set.0 && set.1.starts_with("watch 433.9200 MHz: starting"), "{set:?}");
    until("the job runs", || radio(&["job", "a"]).1.contains(": running, noise -"));
    assert!(radio(&["list"]).1.contains("Attic  [watch 433.9200 MHz: running"));
    assert_eq!(radio(&["job", "a", "stop"]).1.split(',').next(), Some("watch 433.9200 MHz: off"));
    assert!(radio(&["job", "a", "start"]).1.starts_with("watch 433.9200 MHz: starting"));
    for wrong in [vec!["job", "none"], vec!["job", "a", "watch"], vec!["job", "a", "watch", "freq"], vec!["job", "a", "watch", "freq=high"], vec!["job", "a", "watch", "freq.a=1", "freq=2", "freq.b=1"], vec!["on", "none"], vec!["remove", "none"], vec!["add", "b", "sim", "serial"], vec!["add", "a", "sim"], vec!["dance"], vec![]] {
        assert!(!radio(&wrong).0, "{wrong:?}");
    }
    assert!(!text(run(&["radio", "list"], "no key", &root)).0);
    drop(server);
    let _server = start();
    // its job is back too, with nobody asking, and without it the radio starts as it was kept
    job_is(&format!("http://127.0.0.1:{port}"), "a", "running");
    let now = get(&format!("http://127.0.0.1:{port}/api/params")).1;
    assert_eq!((&now["freq"], &now["ppm"]), (&json!(433_920_000), &json!(12.5)), "and its device has its correction");
    assert!(radio(&["off", "a"]).0);
    assert!(radio(&["job", "a"]).1.starts_with("watch 433.9200 MHz: off (its radio is switched off)"));
    assert!(radio(&["on", "a"]).0);
    // each example is a job a radio takes and does
    for file in std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../../examples/jobs")).unwrap().map(|f| f.unwrap().path()) {
        let given = radio(&["job", "a", file.to_str().unwrap()]);
        let kind = file.file_name().unwrap().to_str().unwrap().split('-').next().unwrap();
        assert!(given.0 && given.1.starts_with(&format!("{kind} {}", match kind { "scan" => "87.5000 MHz to 108.0000 MHz: ", "listen" => "99.1000 MHz", _ => "43" })), "{file:?}: {given:?}");
        assert!(radio(&["job", "a", "start"]).0);
        until("the example runs", || { let now = radio(&["job", "a"]).1; [": running, noise -", ": running, devices ", ": running, passes "].iter().any(|w| now.contains(w)) });
    }
    // a job in words, its own fields among them, and what it received
    let words = ["job", "a", "decode", "freq=434000000", "rate=2000000", "protocols=nexus-th,ev1527", "keep.readings=500"];
    assert!(radio(&words).1.starts_with("decode 434.0000 MHz: starting"));
    assert_eq!(radio(&["readings", "a"]), (true, "nothing was received yet".into()));
    assert!(radio(&["job", "a", "start"]).0);
    until("two devices are heard", || { let now = radio(&["job", "a"]).1; now.contains(": running, devices 2, readings ") && now.contains("the newest from device ") });
    until("the newest alone", || { let now = radio(&["readings", "a", "1"]).1; now.starts_with("older ones kept: ") && now.contains("  0.0 s  device ") });
    assert!(radio(&["readings", "a"]).1.contains("nexus-th "));
    assert!(radio(&["job", "a", "decode", "freq=433920000", "rate=2000000", "protocols=keeloq"]).1.contains("no protocol keeloq is known here"));
    let broken = std::env::temp_dir().join(format!("waveglass-job-{}.json", std::process::id()));
    std::fs::write(&broken, "{").unwrap();
    for file in [broken.to_str().unwrap(), "nowhere.json"] {
        let (did, told) = radio(&["job", "a", file]);
        assert!(!did && told.contains(file), "{told}");
    }
    std::fs::remove_file(&broken).unwrap();
    assert_eq!(radio(&["job", "a", "remove"]), (true, "no job".into()));
    assert!(radio(&["off", "a"]).0 && radio(&["on", "a"]).0);
    until("the radio comes back as it was kept", || get(&format!("http://127.0.0.1:{port}/api/params")).1["freq"] == 101_000_000);
    let off = radio(&["off", "a"]).1;
    assert!(off.contains(" stopping ") || off.contains(" off "), "{off}");
    until("the radio is off", || radio(&["list"]).1.contains(" off "));
    assert_eq!(radio(&["remove", "a"]), (true, "no radio is configured".into()));
    // a taken address, and a folder without waveglass
    assert!(!text(run(&["serve"], "", &root)).0);
    assert!(text(run(&["serve"], "", &dir.0)).1.contains("WAVEGLASS_ROOT"));
}

#[test]
fn a_damaged_file_a_radio_that_does_not_start_and_half_a_body_are_said() {
    let dir = Dir(std::env::temp_dir().join(format!("waveglass-broken-{}", std::process::id())));
    std::fs::create_dir_all(&dir.0).unwrap();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap();
    std::fs::write(dir.0.join("admin.sha256"), digest(KEY) + "\n").unwrap();
    let env = |more: &'static [(&str, &str)]| move |name: &str| {
        let all = [&[("WAVEGLASS_ADDR", "127.0.0.1, ::1"), ("WAVEGLASS_PORT", "0"), ("WAVEGLASS_WORKER", "false"), ("WAVEGLASS_LISTEN", "all")], more].concat();
        all.iter().rev().find(|(n, _)| *n == name).map_or(String::new(), |(_, v)| (*v).into())
    };
    let with = |site: Program, look: &dyn Fn(&str)| std::thread::scope(|all| {
        let base = format!("http://{}", site.ways().next().unwrap().0);
        all.spawn(|| site.run());
        let seen = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| look(&base)));
        site.stop();
        seen.unwrap();
    });
    let key = format!("Bearer {KEY}");
    std::fs::write(dir.0.join("radios.json"), "{ damaged").unwrap();
    let site = Program::open(&env(&[]), &dir.0, root.clone()).unwrap();
    assert_eq!(site.ways().map(|(a, what)| (a.is_ipv6(), what.to_owned())).collect::<Vec<_>>(), [(false, "every radio".into()), (true, "every radio".into())]);
    with(site, &|base| {
        let (status, why) = said(send("GET", &format!("{base}/api/radios"), &[("Authorization", &key)], ""));
        assert_eq!(status, 500);
        assert!(why["error"].as_str().unwrap().contains("damaged and was left as it is"), "{why}");
        // the head promises more than comes
        use std::io::Write;
        let mut half = std::net::TcpStream::connect(base.trim_start_matches("http://")).unwrap();
        half.write_all(b"POST /api/tune HTTP/1.1\r\nContent-Length: 9\r\n\r\n{").unwrap();
        half.shutdown(std::net::Shutdown::Write).unwrap();
        let mut told = String::new();
        half.read_to_string(&mut told).unwrap();
        assert!(told.starts_with("HTTP/1.1 400") && told.contains("the body broke off"), "{told}");
    });
    assert_eq!(std::fs::read_to_string(dir.0.join("radios.json")).unwrap(), "{ damaged");

    let one = json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": [{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true }] });
    std::fs::write(dir.0.join("radios.json"), one.to_string()).unwrap();
    with(Program::open(&env(&[]), &dir.0, root.clone()).unwrap(), &|base| until("the reason is said", || {
        let (status, why) = get(&format!("{base}/api/status"));
        status == 503 && why["error"].as_str().unwrap().starts_with("the radio bridge Attic does not answer: the worker ended")
    }));
    for (more, why) in [(&[("WAVEGLASS_ONLY", "a")][..], "WAVEGLASS_ONLY is"), (&[("WAVEGLASS_ADDR", "192.0.2.1")], "192.0.2.1:0: ")] {
        assert!(Program::open(&env(more), &dir.0, root.clone()).err().unwrap().starts_with(why));
    }
}

/// A radio by a driver of one's own starts as its record says; a driver that breaks stops its next
/// start, says why, and guards by refusing.
#[test]
fn a_driver_of_ones_own_drives_its_radio_and_a_broken_one_says_why() {
    let radios = json!([{ "id": "a", "name": "Attic", "driver": "fm-only", "enabled": true }, { "id": "bad", "name": "Bad", "driver": "typo", "enabled": true }]);
    let s = site("own-drivers", radios, "", &digest(KEY));
    let own = s.dir.0.join("drivers");
    std::fs::create_dir_all(&own).unwrap();
    let write = |id: &str, text: &str| std::fs::write(own.join(format!("{id}.rhai")), text).unwrap();
    write("fm-only", "compose([base(\"sim\"), #{ label: \"FM only\", freq: #{ min: 88_000_000, max: 108_000_000 } }])");
    write("typo", "#{ label: }");
    let auth = format!("Bearer {KEY}");
    let get = |path: &str| -> Value { serde_json::from_str(&send("GET", &format!("{}{path}", s.base), &[("Authorization", &auth)], "").2.read_to_string().unwrap()).unwrap() };
    let tune = |body: &str| send("POST", &format!("{}/api/tune?bridge=a", s.base), &[("Content-Type", "application/json")], body);
    let end = Instant::now() + Duration::from_secs(40);
    let status = loop {
        let status = get("/api/status?bridge=a");
        if status["limits"].is_object() { break status; }
        assert!(Instant::now() < end, "{status}");
        std::thread::sleep(Duration::from_millis(100));
    };
    assert_eq!(status["limits"]["freq"], json!([88_000_000, 108_000_000]));
    let all = get("/api/radios");
    assert_eq!((&all["drivers"]["fm-only"]["label"], &all["drivers"]["typo"]), (&json!("FM only"), &Value::Null));
    assert!(all["broken"]["typo"].as_str().unwrap().contains("typo.rhai:1:"), "{all}");
    until("the radio says what is wrong with its driver", || get("/api/radios")["radios"][1]["state"]["error"].as_str().is_some_and(|e| e.contains("typo.rhai:1:")));
    assert_eq!(tune("{\"freq\": 100000000}").0, 200);
    write("fm-only", "nonsense(");
    // the radio that runs was started by the driver as it was, and goes on by it
    assert_eq!(tune("{\"freq\": 101000000}").0, 200);
    let (code, _, mut why) = tune("{\"switches\": {\"mast\": true}}");
    assert_eq!(code, 403);
    assert!(why.read_to_string().unwrap().contains("this radio has no switch mast"));
    // an import that names such a driver keeps nothing of its start-up tuning
    let body = json!({ "revision": all["revision"], "radios": [{ "id": "bad", "name": "Bad", "driver": "typo", "start": { "switches": { "biastee": true } } }] });
    let (code, _, mut said) = send("PUT", &format!("{}/api/radios", s.base), &[("Authorization", &auth), ("Content-Type", "application/json")], &body.to_string());
    assert_eq!(code, 200, "{}", said.read_to_string().unwrap());
    assert!(get("/api/radios")["radios"][0]["start"].as_object().is_none_or(|m| m.is_empty()));
}

/// A radio gets a driver that this server can open it with, or the answer says which there are.
#[test]
fn a_radio_is_kept_only_with_a_driver_of_a_radio() {
    let s = site("driven", json!([{ "id": "old", "name": "Old", "driver": "gone" }, { "id": "a", "name": "Attic", "driver": "sim" }]), "", &digest(KEY));
    let own = s.dir.0.join("drivers");
    std::fs::create_dir_all(&own).unwrap();
    std::fs::write(own.join("typo.rhai"), "#{ label: }").unwrap();
    let radio = |id: &str, driver: &str| json!({ "id": id, "name": "N", "driver": driver });
    let there = "there is hackrf, rtlsdr, sim, typo";
    for (driver, why) in [
        ("flipper", format!("the driver flipper is for a device that is no radio of a server; for a radio {there}")),
        ("none", format!("no driver none: {there}")),
        ("../x", "\"../x\" is no driver's name".to_owned()),
    ] {
        let revision = manage(&s, "GET", "", Value::Null).1["revision"].clone();
        for (method, path, body, id) in [
            ("POST", "", radio("n", driver), "n"),
            ("PUT", "", json!({ "revision": revision, "radios": [radio("n", driver)] }), "n"),
            ("PUT", "", json!({ "revision": revision, "radios": [radio("a", driver)] }), "a"),
            ("PATCH", "/a", json!({ "revision": 0, "driver": driver }), "a"),
        ] {
            let (status, said) = manage(&s, method, path, body);
            assert_eq!((status, &said["error"]), (400, &json!(format!("radio {id}: {why}"))), "{method}{path}");
        }
        assert_eq!(manage(&s, "GET", "", Value::Null).1["revision"], revision, "nothing was kept");
    }
    // one whose driver went away stays as it is, and is renamed or gets a driver there is
    let (status, now) = manage(&s, "PATCH", "/old", json!({ "revision": 0, "name": "Older" }));
    assert_eq!(status, 200, "{now}");
    assert_eq!(manage(&s, "PUT", "", json!({ "revision": now["revision"], "radios": [radio("old", "gone"), radio("a", "sim")] })).0, 200);
    let at = manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
    assert_eq!(manage(&s, "PATCH", "/old", json!({ "revision": at, "driver": "sim" })).0, 200);
    // a file of one's own that does not read yet is a driver: its radio says what is wrong
    let (status, now) = manage(&s, "POST", "", radio("n", "typo"));
    assert_eq!(status, 200, "{now}");
}

/// Which types of radio there are is told to everybody, what is wrong with a file only to who runs the server.
#[test]
fn the_types_are_told_to_all_and_a_broken_file_to_the_admin_alone() {
    let s = site("types", json!([]), "", &digest(KEY));
    let own = s.dir.0.join("drivers");
    std::fs::create_dir_all(&own).unwrap();
    std::fs::write(own.join("shed.rhai"), "compose([base(\"sim\"), #{ label: \"Shed\" }])").unwrap();
    std::fs::write(own.join("typo.rhai"), "#{ label: }").unwrap();
    let key = format!("Bearer {KEY}");
    let ask = |base: &str, headers: &[(&str, &str)]| said(send("GET", &format!("{base}/api/drivers"), headers, ""));
    let (status, all) = ask(&s.base, &[]);
    assert_eq!((status, &all["schema"], &all["drivers"]["shed"]["label"]), (200, &json!("waveglass-drivers/1"), &json!("Shed")));
    assert_eq!((&all["drivers"]["typo"], &all["broken"]), (&Value::Null, &Value::Null), "{all}");
    let (status, mine) = ask(&s.base, &[("Authorization", &key)]);
    assert_eq!((status, &mine["drivers"]), (200, &all["drivers"]));
    assert!(mine["broken"]["typo"].as_str().unwrap().contains("typo.rhai:1:"), "{mine}");
    // a wrong key, and a page of another site that holds the right one
    for headers in [&[("Authorization", "Bearer no")][..], &[("Authorization", &key), ("Origin", SITE)]] {
        assert_eq!(ask(&s.base, headers), (200, all.clone()));
    }
    assert_eq!(ask(&s.only, &[("Authorization", &key)]).0, 404, "an address that is one radio offers no types");
}

/// The radio that runs has the switches it was started with, whatever its driver's file says since.
#[test]
fn a_switch_renamed_in_the_file_of_a_driver_still_powers_the_radio_that_runs() {
    let s = site("renamed", json!([{ "id": "a", "name": "Attic", "driver": "mast", "enabled": true }]), "", &digest(KEY));
    let own = s.dir.0.join("drivers");
    std::fs::create_dir_all(&own).unwrap();
    std::fs::write(own.join("mast.rhai"), "compose([base(\"sim\"), #{ label: \"Mast\", switches: [#{ id: \"volts\", label: \"Mast supply\", powers_antenna: true, \"default\": false, gain: #{ element: \"AMP\", on: 14, off: 0 } }] }])").unwrap();
    up(&s, &["a"]);
    let (url, key) = (format!("{}/api/tune", s.base), format!("Bearer {KEY}"));
    let volts = || get(&format!("{}/api/status", s.base)).1["params"]["switches"]["volts"].clone();
    assert_eq!(volts(), json!(false));
    std::fs::write(own.join("mast.rhai"), "compose([base(\"sim\"), #{ label: \"Mast\", switches: [#{ id: \"supply\", label: \"Mast supply\", powers_antenna: true, \"default\": false, gain: #{ element: \"AMP\", on: 14, off: 0 } }] }])").unwrap();
    // the switch by itself or among the others
    for body in [json!({ "switches": { "volts": true } }), json!({ "switches": { "volts": 1 } }), json!({ "volts": true })] {
        let (code, why) = post(&url, &[], body);
        assert_eq!((code, volts()), (401, json!(false)), "{why}");
        assert!(why["error"].as_str().unwrap().starts_with("Mast supply: only with the admin key"), "{why}");
    }
    // the name in the file is none of this run's: refused among the switches, unknown to the radio by itself
    assert_eq!(post(&url, &[], json!({ "switches": { "supply": true } })).0, 403);
    for v in [json!(5), json!(false)] {
        assert_eq!(post(&url, &[], json!({ "settings": { "feed": v } })), (403, json!({ "error": "this radio has no setting feed" })));
    }
    let (code, why) = post(&url, &[("Authorization", &key)], json!({ "settings": { "feed": 5 } }));
    assert_eq!((code, why["error"].as_str().unwrap().contains("unknown parameter: settings")), (400, true), "{why}");
    let (code, why) = post(&url, &[], json!({ "supply": true }));
    assert_eq!((code, volts()), (400, json!(false)), "{why}");
    assert!(why["error"].as_str().unwrap().contains("unknown parameter: supply"), "{why}");
    assert_eq!((post(&url, &[("Authorization", &key)], json!({ "switches": { "volts": true } })).0, volts()), (200, json!(true)));
    assert_eq!((post(&url, &[], json!({ "switches": { "volts": false } })).0, volts()), (200, json!(false)), "off is anybody's");
}

/// A job keeps the device open with nobody there, and a voltage with it: so nobody switches one on beside it, not even
/// with the admin key. Who takes the radio over may, and the job goes on without it.
#[test]
fn no_voltage_stays_on_an_antenna_through_a_job() {
    let own = |s: &Site| {
        std::fs::create_dir_all(s.dir.0.join("drivers")).unwrap();
        std::fs::write(s.dir.0.join("drivers/mast.rhai"), "compose([base(\"sim\"), #{ label: \"Mast\", switches: [#{ id: \"volts\", label: \"Mast supply\", powers_antenna: true, \"default\": false, gain: #{ element: \"AMP\", on: 14, off: 0 } }] }])").unwrap();
    };
    let s = site("volts", json!([{ "id": "a", "name": "Attic", "driver": "mast" }]), "", &digest(KEY));
    own(&s);
    let watch = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    let (code, why) = manage(&s, "PATCH", "/a", json!({ "revision": 0, "enabled": true, "job": watch }));
    assert_eq!(code, 200, "{why}");
    job_is(&s.base, "a", "running");
    let key = format!("Bearer {KEY}");
    let tune = |body: Value| post(&format!("{}/api/tune", s.base), &[("Authorization", &key)], body);
    let volts = || get(&format!("{}/api/params", s.base)).1["switches"]["volts"].clone();
    let busy = "this radio works for its job watch: take it over first, with take";
    // what no such switch is counts as one: beside a job nothing is sent that nobody can judge
    for body in [json!({ "switches": { "volts": true } }), json!({ "volts": true }), json!({ "gains": { "lna": 8 }, "switches": { "volts": true } }), json!({ "switches": { "supply": true } })] {
        let (code, why) = tune(body);
        assert_eq!((code, &why["error"], volts()), (409, &json!(busy), json!(false)));
    }
    assert_eq!((tune(json!({ "switches": { "volts": false } })).0, job_of(&s.base, "a")["state"].clone()), (200, json!("running")), "off takes nothing");
    assert_eq!((tune(json!({ "switches": { "volts": true }, "take": true })).0, volts()), (200, json!(true)));
    job_is(&s.base, "a", "paused");
    assert_eq!(tune(json!({ "give": true })).0, 200);
    job_is(&s.base, "a", "running");
    assert_eq!(volts(), json!(false), "the job goes on without it");
}

/// A radio that does not say what its switches do is not switched, and nobody waits long to hear that.
#[test]
fn a_radio_that_stopped_answering_is_not_switched() {
    let s = site("mute", json!([{ "id": "mute", "name": "Attic", "driver": "sim", "enabled": true }]), "", &digest(KEY));
    up(&s, &["mute"]);
    // only this test's radio, among the programs that this process started
    let tell = |signal: &str| std::process::Command::new("pkill").args([signal, "-P", &std::process::id().to_string(), "-f", "worker mute "]).status().unwrap().success();
    assert!(tell("-STOP"));
    let asked = Instant::now();
    let (code, why) = post(&format!("{}/api/tune", s.base), &[], json!({ "switches": { "amp": true } }));
    let waited = asked.elapsed();
    assert!(tell("-CONT"));
    assert_eq!((code, &why["error"]), (503, &json!("the radio Attic did not say what its switches do, so nothing was changed")));
    assert!(waited < Duration::from_secs(8), "{waited:?}");
}

/// Passes what comes to its port on to the radio whose first line is in `first`, and closes on whoever asks what the
/// switches do. A client may ask more than once on one connection, so all that comes is looked at.
fn deaf_to_switches(first: PathBuf) -> u16 {
    use std::io::Write;
    use std::net::{Shutdown, TcpListener, TcpStream};
    let door = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = door.local_addr().unwrap().port();
    std::thread::spawn(move || for client in door.incoming().map_while(Result::ok) {
        let radio: Value = serde_json::from_str(&std::fs::read_to_string(&first).unwrap()).unwrap();
        let Ok(radio) = TcpStream::connect(("127.0.0.1", radio["port"].as_u64().unwrap() as u16)) else { continue };
        let (mut asks, mut to) = (client.try_clone().unwrap(), radio.try_clone().unwrap());
        std::thread::spawn(move || {
            let (mut heard, mut part) = (Vec::new(), [0; 4096]);
            while let Ok(n @ 1..) = asks.read(&mut part) {
                heard.extend_from_slice(&part[..n]);
                if String::from_utf8_lossy(&heard).contains("GET /api/switches ") || to.write_all(&part[..n]).is_err() {
                    break;
                }
            }
            let _ = (asks.shutdown(Shutdown::Both), to.shutdown(Shutdown::Both));
        });
        let (mut answers, mut back) = (radio, client);
        std::thread::spawn(move || {
            let _ = std::io::copy(&mut answers, &mut back);
            let _ = back.shutdown(Shutdown::Both);
        });
    });
    port
}

/// A radio that takes a tuning and does not say what its switches do: then the admin's tuning may be one that powers the
/// antenna, "off" too, so it goes to the radio only when the job has let go of it.
#[test]
fn a_tuning_nobody_can_judge_waits_for_the_job_to_be_taken_over() {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("waveglass-front-unjudged-{}", std::process::id()));
    std::fs::create_dir_all(dir.join("drivers")).unwrap();
    std::fs::write(dir.join("drivers/mast.json"), volts::of(&["volts"]).to_string()).unwrap();
    // the radio itself, whose port is kept in a file and told as the one above
    let (program, first) = (dir.join("radio"), dir.join("first"));
    let port = deaf_to_switches(first.clone());
    std::fs::write(&program, format!("#!/bin/sh\n'{}' \"$@\" | {{ read -r line; echo \"$line\" > '{}'; echo '{}'; cat > /dev/null; }}\n",
        env!("CARGO_BIN_EXE_waveglass"), first.display(), json!({ "waveglass": "worker/1", "port": port }))).unwrap();
    std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
    let watch = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    let radio = json!([{ "id": "a", "name": "Attic", "driver": "mast", "enabled": true, "job": watch }]);
    let s = run_by(program, "unjudged", radio, "", &digest(KEY), Path::new(volts::ROOT).canonicalize().unwrap());
    job_is(&s.base, "a", "running");
    let (url, key) = (format!("{}/api/tune", s.base), format!("Bearer {KEY}"));
    let tune = |body: Value| post(&url, &[("Authorization", &key)], body);
    let volts = || get(&format!("{}/api/params", s.base)).1["switches"]["volts"].clone();
    let silent = json!("the radio Attic did not say what its switches do, so nothing was changed");
    assert_eq!(post(&url, &[], json!({ "switches": { "volts": false } })), (503, json!({ "error": silent })), "without the key it goes nowhere");
    for on in [false, true] {
        let (code, why) = tune(json!({ "switches": { "volts": on } }));
        assert_eq!((code, &why["job"], volts()), (409, &json!("watch"), json!(false)), "{on}: {why}");
        assert_eq!(job_of(&s.base, "a")["state"], "running", "{on}");
    }
    let (code, now) = tune(json!({ "switches": { "volts": true }, "take": true }));
    assert_eq!((code, volts()), (200, json!(true)), "{now}");
    job_is(&s.base, "a", "paused");
    assert_eq!(tune(json!({ "switches": { "volts": false } })).0, 200, "it is theirs now");
    assert_eq!(volts(), json!(false));
}

/// Two drivers for one device: the second radio is refused it, and what is found names a driver.
#[test]
fn two_drivers_for_one_device_are_one_device() {
    let s = site("one-device", json!([{ "id": "a", "name": "Attic", "driver": "attic", "device": { "serial": "7" } }]), "", &digest(KEY));
    std::fs::create_dir_all(s.dir.0.join("drivers")).unwrap();
    std::fs::write(s.dir.0.join("drivers/attic.rhai"), "base(\"rtlsdr\")").unwrap();
    std::fs::write(s.dir.0.join("found"), json!([{ "driver": "rtlsdr", "serial": "7" }, { "driver": "audio" }]).to_string()).unwrap();
    let (code, _, mut said) = send("GET", &format!("{}/api/radios/found", s.base), &[("Authorization", &format!("Bearer {KEY}"))], "");
    assert_eq!(code, 200);
    let said: Value = serde_json::from_str(&said.read_to_string().unwrap()).unwrap();
    assert_eq!(said["devices"], json!([{ "driver": "rtlsdr", "serial": "7", "radio": "a" }]));
}

/// A client's side of a handshake; the answer's head, and the connection.
fn shake(url: &str, more: &str) -> (String, BufReader<std::net::TcpStream>) {
    use std::io::Write;
    let at = url.strip_prefix("http://").unwrap();
    let mut s = std::net::TcpStream::connect(at).unwrap();
    s.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
    write!(s, "GET /api/ws HTTP/1.1\r\nHost: {at}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n{more}\r\n").unwrap();
    let (mut from, mut head) = (BufReader::new(s), String::new());
    while !head.ends_with("\r\n\r\n") { assert!(from.read_line(&mut head).unwrap() > 0, "{head}"); }
    (head, from)
}
fn heard(from: &mut BufReader<std::net::TcpStream>) -> (u8, Vec<u8>) {
    let mut head = [0; 2];
    from.read_exact(&mut head).unwrap();
    let wide = match head[1] { 126 => 2, 127 => 8, _ => 0 };
    let mut n = vec![0; wide];
    from.read_exact(&mut n).unwrap();
    let mut data = vec![0; if wide == 0 { head[1] as usize } else { n.iter().fold(0, |n, b| n << 8 | *b as usize) }];
    from.read_exact(&mut data).unwrap();
    (head[0] & 15, data)
}
fn asks(from: &mut BufReader<std::net::TcpStream>, what: Value) {
    use std::io::Write;
    let text = what.to_string();
    let mut raw = vec![0x81, 0x80 | text.len() as u8, 0, 0, 0, 0]; // a mask of zeros is a mask
    raw.extend(text.bytes());
    from.get_mut().write_all(&raw).unwrap();
}

#[test]
fn one_websocket_carries_two_radios_and_a_strange_page_none() {
    let s = site("socket", two(), "", "");
    up(&s, &["a", "b"]);
    let (head, mut from) = shake(&s.base, "Sec-WebSocket-Protocol: other, waveglass.v1\r\n");
    assert!(head.starts_with("HTTP/1.1 101") && head.contains("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=") && head.contains("Sec-WebSocket-Protocol: waveglass.v1") && head.contains("Connection: Upgrade"), "{head}");
    for (id, stream, bridge) in [(1, "frames", "a"), (2, "frames", "b"), (3, "audio", "a")] {
        asks(&mut from, json!({ "subscribe": { "id": id, "stream": stream, "bridge": bridge } }));
    }
    let (mut centre, mut sound) = ([0.0; 3], 0);
    while centre[1] == 0.0 || centre[2] == 0.0 || sound < 20_000 {
        let (kind, data) = heard(&mut from);
        if kind == 2 { sound += data.len(); continue; }
        if kind != 1 { continue; }
        let said: Value = serde_json::from_slice(&data).unwrap();
        assert!(said["error"].is_null(), "{said}");
        if let Some(id) = said["id"].as_u64() { centre[id as usize] = said["frame"]["freq"].as_f64().unwrap(); }
    }
    assert_eq!((centre[1], centre[2]), (98e6, 99.6e6));
    for (bridge, stream, says) in [("off", "frames", "no radio bridge off"), ("a", "video", "no stream")] {
        asks(&mut from, json!({ "subscribe": { "id": 9, "stream": stream, "bridge": bridge } }));
        loop {
            let (kind, data) = heard(&mut from);
            if kind == 1 && data.starts_with(b"{\"error") { assert!(String::from_utf8_lossy(&data).contains(says)); break; }
        }
    }
    // an address that is one radio knows no other; without the offer no protocol is named
    let (head, mut from) = shake(&s.only, "");
    assert!(!head.contains("Sec-WebSocket-Protocol"));
    heard(&mut from);
    asks(&mut from, json!({ "subscribe": { "id": 1, "bridge": "a" } }));
    assert!(String::from_utf8(heard(&mut from).1).unwrap().contains("no radio bridge a"));
    assert!(shake(&s.base, "Origin: http://stranger.example\r\n").0.starts_with("HTTP/1.1 403"));
    assert!(shake(&s.base, &format!("Origin: {SITE}\r\n")).0.starts_with("HTTP/1.1 101"));
    assert_eq!(get(&format!("{}/api/ws", s.base)).0, 400);
}

#[test]
fn an_agent_uses_the_radios_over_http_with_its_own_token() {
    let s = site("agent", two(), TOKEN, &digest(KEY));
    up(&s, &["a", "b"]);
    let post = |url: &str, more: &[(&str, &str)], body: &str| -> (u16, Value) {
        let mut heads = vec![("Content-Type", "application/json")];
        heads.extend(more);
        let (code, _, mut said) = send("POST", url, &heads, body);
        (code, serde_json::from_str(&said.read_to_string().unwrap()).unwrap_or_default())
    };
    let url = format!("{}/mcp?bridge=b", s.base);
    let tool = |more: &[(&str, &str)], name: &str, args: Value| {
        let (code, said) = post(&url, more, &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": name, "arguments": args } }).to_string());
        assert_eq!(code, 200, "{said}");
        (said["result"]["isError"] == true, said["result"]["content"][0]["text"].as_str().unwrap().to_owned())
    };
    let (code, hello) = post(&url, &[("Mcp-Protocol-Version", "2025-06-18")], r#"{"jsonrpc":"2.0","id":0,"method":"initialize","params":{}}"#);
    assert_eq!((code, &hello["result"]["serverInfo"]["name"]), (200, &json!("waveglass")));
    assert_eq!(post(&url, &[], r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#).0, 202);
    let (wrong, seen) = tool(&[], "watch", json!({ "seconds": 1 }));
    assert!(!wrong, "watch: {seen}"); // a refusal is a sentence, no JSON
    let seen: Value = serde_json::from_str(&seen).unwrap();
    assert!(seen["frames"].as_u64() > Some(1) && seen["centre_mhz"] == 99.6 && seen["streams"]["websocket"] == "/api/ws", "{seen}");
    let (wrong, why) = tool(&[], "tune", json!({ "freq_mhz": 101 }));
    assert!(wrong && why.contains("bearer token"), "{why}");
    let bearer = format!("Bearer {TOKEN}");
    assert!(!tool(&[("Authorization", &bearer)], "tune", json!({ "freq_mhz": 101 })).0);
    assert_eq!(get(&format!("{}/api/params?bridge=b", s.base)).1["freq"], 101_000_000);
    assert_eq!(post(&url, &[("Origin", "http://stranger.example")], "{}").0, 403);
    assert_eq!(post(&url, &[("Mcp-Protocol-Version", "1999-01-01")], "{}").0, 400);
    assert_eq!((post(&url, &[], "[]").0, post(&url, &[], "{").0), (400, 400));
    assert_eq!(send("POST", &url, &[("Content-Type", "text/plain")], "{}").0, 415);
    assert_eq!(send("GET", &url, &[], "").0, 405);
}

const NARROW: &str = include_str!("../../../docs/examples/profiles/voice-narrow.rhai");
const NARROW_ID: &str = "local.profile.analog.fm.voice-narrow";

/// The whole way of a package no build knew: put in over HTTP while two radios run, found and used over HTTP
/// and MCP with the same answers, kept over a restart, and taken out.
#[test]
fn a_package_put_in_while_the_radios_run_is_received_everywhere() {
    let s = site("profiles", two(), TOKEN, &digest(KEY));
    up(&s, &["a", "b"]);
    let (key, token) = (format!("Bearer {KEY}"), format!("Bearer {TOKEN}"));
    let package = |method: &str, path: &str, body: Value| said(send(method, &format!("{}/api/profiles{path}", s.base), &[("Authorization", &key), ("Content-Type", "application/json")], &if body.is_null() { String::new() } else { body.to_string() }));
    let installed = |bridge: &str| get(&format!("{}/api/profiles?bridge={bridge}", s.base)).1;
    let agent = |name: &str, args: Value| {
        let answer = post(&format!("{}/mcp", s.base), &[("Content-Type", "application/json"), ("Authorization", &token)], json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": name, "arguments": args } })).1;
        let text = answer["result"]["content"][0]["text"].as_str().unwrap_or_else(|| panic!("{answer}")).to_owned();
        if answer["result"]["isError"] == true { Err(text) } else { Ok(serde_json::from_str::<Value>(&text).unwrap()) }
    };
    let before = installed("a");
    assert_eq!((before["profiles"].as_array().unwrap().len(), before["authority"].as_str().unwrap().starts_with("server-")), (waveglass_profile::shipped().len(), true));

    // who may: the server's own page with the admin key, and nobody on the address of one radio
    assert_eq!(post(&format!("{}/api/profiles", s.base), &[("Content-Type", "application/json")], json!({ "source": NARROW })).0, 401);
    assert_eq!(post(&format!("{}/api/profiles", s.base), &[("Origin", SITE), ("Authorization", &key), ("Content-Type", "application/json")], json!({ "source": NARROW })).0, 403);
    assert_eq!(post(&format!("{}/api/profiles", s.only), &[("Authorization", &key), ("Content-Type", "application/json")], json!({ "source": NARROW })).0, 404);
    // what does not hold changes nothing
    for (source, code) in [("nothing()", "script"), ("#{ schema: 2 }", "unsupported_version"), (&NARROW.replace("local.profile", "waveglass.profile"), "reserved"), (&NARROW.replace("max: 10000", "max: 90000"), "bad_parameter")] {
        let (status, e) = package("POST", "", json!({ "source": source }));
        assert_eq!((status, e["refusals"][0]["code"].as_str()), (400, Some(code)), "{e}");
    }
    assert_eq!((package("POST", "", json!({})).0, package("PUT", "", json!({})).0, package("DELETE", "/nobody", Value::Null).0, package("DELETE", "/..%2F", Value::Null).0), (400, 405, 400, 400));
    assert_eq!(said(send("POST", &format!("{}/api/profiles", s.base), &[("Authorization", &key)], "{}")).0, 415);
    assert_eq!(installed("a"), before);

    // one that decides by expressions of its own is refused with them, until they are accepted
    let ruled = NARROW.replace("presentation:", r#"rules: #{ squelch: "usual && tone_hz == 88.5" }, presentation:"#);
    let (status, e) = package("POST", "", json!({ "source": ruled }));
    assert_eq!((status, e["refusals"][0]["code"].as_str(), &e["refusals"][0]["value"]), (400, Some("carries_rules"), &json!({ "squelch": "usual && tone_hz == 88.5" })), "{e}");
    assert_eq!(installed("a"), before);
    assert_eq!(package("POST", "", json!({ "source": ruled, "accept_rules": true })).0, 200);
    assert!(installed("b")["profiles"].as_array().unwrap().iter().any(|p| p["rules"]["squelch"] == "usual && tone_hz == 88.5"));

    let (status, now) = package("POST", "", json!({ "source": NARROW }));
    assert_eq!((status, &now["behind"]), (200, &json!([])), "{now}");
    assert_ne!(now["revision"], before["revision"]);
    for bridge in ["a", "b"] {
        assert_eq!((&installed(bridge)["revision"], &installed(bridge)["authority"]), (&now["revision"], &before["authority"]));
    }
    // the same over MCP, and the same plan
    let found = agent("receiver_profiles", json!({})).unwrap();
    assert!(found["revision"] == now["revision"] && found["profiles"].as_array().unwrap().iter().any(|p| p["id"] == NARROW_ID && p["origin"] == now["authority"]));
    assert_eq!(agent("receiver_profile", json!({ "profile": NARROW_ID })).unwrap()["parameters"]["width"]["max"], 10_000);
    assert_eq!(agent("receiver_profile", json!({ "profile": "nfm" })).unwrap()["id"], "waveglass.profile.analog.fm.voice");
    assert!(agent("receiver_profile", json!({ "profile": "ssb" })).unwrap_err().starts_with("no profile \"ssb\" is installed on this radio (one of "));
    let wish = json!({ "profile": NARROW_ID, "parameters": { "width": 7_000 } });
    let plan = post(&format!("{}/api/plan", s.base), &[], wish.clone()).1;
    assert_eq!((agent("receiver_plan", wish.clone()).unwrap(), &plan["restarts"]), (plan.clone(), &json!(true)));
    assert_eq!((&plan["plan"]["parameters"]["width"], &plan["plan"]["parameters"]["deviation"]["value"]), (&json!({ "requested": 7000, "value": 7000, "unit": "Hz", "origin": "request" }), &json!(2500)));
    assert_eq!(get(&format!("{}/api/plan", s.base)).1["plan"]["profile"], "waveglass.profile.analog.fm.broadcast", "a preview changes nothing");
    let no = |parameters: Value| (post(&format!("{}/api/plan", s.base), &[], json!({ "profile": NARROW_ID, "parameters": parameters })).1["error"].as_str().unwrap().to_owned(), agent("receiver_plan", json!({ "profile": NARROW_ID, "parameters": parameters })).unwrap_err());
    let (http, mcp) = no(json!({ "width": 12_000 }));
    assert!(http == "width must be 4000..10000 Hz" && mcp.contains(&http), "{http} / {mcp}");

    // and it is received
    let mut change = wish.clone();
    change["expect"] = plan["configuration"].clone();
    assert_eq!(agent("receiver_apply", change.clone()).unwrap()["parameters"]["width"], 7_000);
    assert!(agent("receiver_apply", change).unwrap_err().contains("somebody tuned the radio since"));
    assert!(agent("receiver_apply", json!({ "freq": 1 })).unwrap_err().contains("unknown argument(s): freq"));
    assert_eq!(get(&format!("{}/api/plan", s.base)).1["plan"], agent("receiver_plan", json!({})).unwrap()["plan"]);
    until("the frames say so", || frame(&format!("{}/api/stream", s.base))["profile"] == NARROW_ID);

    // an agent sets what a voice receiver does beside demodulating, and is told what does not fit
    let voice = json!({ "squelch": 5, "hang": 500, "afc": 1_500, "ctcss": false });
    let took = agent("receiver_apply", json!({ "profile": "nfm", "parameters": voice })).unwrap();
    for (name, v) in voice.as_object().unwrap() { assert_eq!(&took["parameters"][name], v, "{name}: {took}"); }
    let states = agent("receiver_profile", json!({ "profile": "nfm" })).unwrap();
    assert_eq!((&states["parameters"]["hang"]["max"], &states["parameters"]["squelch"]["default"]), (&json!(3000), &json!(4)));
    assert!(agent("receiver_apply", json!({ "profile": "nfm", "parameters": { "hang": 9_000 } })).unwrap_err().contains("hang must be 0..3000 ms"));
    assert_eq!(agent("receiver_apply", wish.clone()).unwrap()["parameters"]["width"], 7_000);
    // it cannot go while a radio runs on it; another radio's choice is not touched
    let (status, e) = package("DELETE", &format!("/{NARROW_ID}"), Value::Null);
    assert_eq!((status, e["refusals"][0]["code"].as_str()), (409, Some("unknown_profile")), "{e}");
    assert_eq!(installed("b")["revision"], now["revision"]);
    let (kept, _) = Profiles::open(s.dir.0.join("profiles")).unwrap().read();
    assert_eq!((kept.revision(), kept.authority()), (now["revision"].as_str().unwrap(), now["authority"].as_str().unwrap()), "a restart reads the same");
    post(&format!("{}/api/tune", s.base), &[("Authorization", &token)], json!({ "mode": "wfm" }));
    let starts = |start: Value| { let at = manage(&s, "GET", "", Value::Null).1["radios"].as_array().unwrap().iter().find(|r| r["id"] == "off").unwrap()["revision"].clone(); manage(&s, "PATCH", "/off", json!({ "revision": at, "start": start })).0 };
    assert_eq!(starts(json!({ "profile": NARROW_ID })), 200);
    let (status, e) = package("DELETE", &format!("/{NARROW_ID}"), Value::Null);
    assert!(status == 409 && e["error"].as_str().unwrap().starts_with("Shelf starts with this profile"), "{e}");
    assert_eq!(starts(json!({})), 200);
    let (status, after) = package("DELETE", &format!("/{NARROW_ID}"), Value::Null);
    assert_eq!((status, &after["revision"]), (200, &before["revision"]));
    assert_eq!(installed("a"), before);
}

/// A radio kept with a receiver that is gone still plays: the rest of its start holds, and it says what it lacks
/// until another start is kept.
#[test]
fn a_radio_whose_receiver_is_gone_starts_without_it_and_says_so() {
    let s = site("gone", json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "start": { "freq": 99_600_000, "profile": NARROW_ID, "parameters": { "width": 7_000 } } },
        { "id": "worse", "name": "Cellar", "driver": "sim", "enabled": true, "start": { "freq": 1, "profile": NARROW_ID } }]), "", &digest(KEY));
    up(&s, &["a"]);
    let now = get(&format!("{}/api/params?bridge=a", s.base)).1;
    assert_eq!((&now["freq"], &now["profile"]), (&json!(99_600_000), &json!("waveglass.profile.analog.fm.broadcast")));
    let of = |id: &str| manage(&s, "GET", "", Value::Null).1["radios"].as_array().unwrap().iter().find(|r| r["id"] == id).unwrap().clone();
    until("it says what it lacks", || of("a").to_string().contains("without the receiver it was kept with: profile must be one of"));
    until("a start wrong in more than that is refused", || of("worse").to_string().contains("its start-up tuning was refused"));
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": of("a")["revision"], "start": { "freq": 99_600_000 } })).0, 200);
    until("and no more", || !of("a").to_string().contains("without the receiver"));
}

/// With no radio switched on, a server still says what the next one starts with.
#[test]
fn what_can_be_received_is_known_before_a_radio_runs() {
    let s = site("idle", json!([{ "id": "off", "name": "Shelf", "driver": "sim" }]), "", "");
    let (status, all) = get(&format!("{}/api/profiles", s.base));
    assert_eq!((status, all["profiles"].as_array().unwrap().len()), (200, waveglass_profile::shipped().len()), "{all}");
}

/// A package that no longer holds is left out by itself when a server starts, and said.
#[test]
fn a_server_starts_without_the_package_that_broke() {
    let dir = Dir(std::env::temp_dir().join(format!("waveglass-unread-{}", std::process::id())));
    let all = Profiles::open(dir.0.clone()).unwrap();
    std::fs::write(dir.0.join("good.rhai"), NARROW).unwrap();
    std::fs::write(dir.0.join("bad.rhai"), "#{ schema: 9 }").unwrap();
    let (r, out) = all.read();
    assert!(r.profile(NARROW_ID).is_ok() && out.len() == 1 && out[0].entity == "bad.rhai", "{out:?}");
    assert_eq!(all.without("nobody").unwrap_err()[0].code, "unknown_profile");
    // more of them than a registry takes: it starts with as many as fit
    for k in 0..512 { std::fs::write(dir.0.join(format!("m{k}.rhai")), NARROW.replace(NARROW_ID, &format!("local.profile.m{k}"))).unwrap(); }
    let (r, out) = all.read();
    assert!(r.profiles().count() == 511 && out.iter().any(|w| w.code == "too_many"), "512 fitted, and one of them does not hold");
}

#[test]
fn a_radio_decodes_a_band_with_no_page_open_and_everybody_who_sees_it_reads_what_it_kept() {
    let decode = json!({ "kind": "decode", "tuning": { "freq": 434_000_000, "rate": 2_000_000 }, "protocols": ["nexus-th", "ev1527"] });
    let radios = json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true }, { "id": "b", "name": "Garden", "driver": "sim", "enabled": true, "job": decode }]);
    let s = site("decode", radios, "", &digest(KEY));
    let mut now = Value::Null;
    // they send every 5 and 7 s, so three readings are 10 s of the air at least, and a host that runs every test at
    // once loses a burst or two: the bound is long, and what the job said last stands in the failure
    let end = Instant::now() + Duration::from_secs(90);
    while !(now["last"]["devices"] == 2 && now["last"]["readings"].as_u64() > Some(2)) {
        assert!(Instant::now() < end, "both devices are heard: {now}");
        std::thread::sleep(Duration::from_millis(20));
        now = job_of(&s.base, "b");
    }
    let last = &now["last"];
    assert!(last["newest"]["at"].as_f64().unwrap() > 1.7e9 && last["newest"]["values"].get("id").is_none() && last.get("row").is_none(), "{now}");
    let read = |base: &str, more: &str| get(&format!("{base}/api/readings?bridge=b{more}"));
    let (status, all) = read(&s.base, "");
    assert_eq!((status, &all["schema"], &all["keep"]), (200, &json!("waveglass-readings/1"), &json!({ "readings": 1000, "age_s": 86400 })));
    let mut heard: Vec<_> = all["devices"].as_array().unwrap().iter().map(|d| d["protocol"].as_str().unwrap()).collect();
    heard.sort_unstable();
    assert_eq!(heard, ["ev1527", "nexus-th"]);
    // the numbers these two send on the air stay with the radio
    let text = all.to_string();
    assert!(!text.contains("\"id\"") && !text.contains("370085"), "{text}");
    let (_, one) = read(&s.base, "&limit=1");
    assert!(one["readings"].as_array().unwrap().len() == 1 && one["more"].as_u64() > Some(1), "{one}");
    assert_eq!(read(&s.base, "&limit=all"), (400, json!({ "error": "limit takes a whole number" })));
    // a guest's address reads it, a server that passes this one on too, and so does an agent
    assert_eq!((read(&s.only, "").0, get(&format!("{}/api/readings?bridge=a", s.only)).0), (200, 503));
    let mut far = std::process::Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["web", "--bridges", &s.only, "--port", "0"]).env("WAVEGLASS_ROOT", concat!(env!("CARGO_MANIFEST_DIR"), "/../.."))
        .stdout(std::process::Stdio::piped()).spawn().unwrap();
    let mut said = BufReader::new(far.stdout.take().unwrap());
    let mut line = String::new();
    said.read_line(&mut line).unwrap();
    let at = line.split_whitespace().find(|w| w.starts_with("http://")).unwrap();
    until("the other server found it", || get(&format!("{at}/api/bridges")).1["bridges"][0]["online"] == true);
    let count = |more: &str| get(&format!("{at}/api/readings{more}")).1["readings"].as_array().map_or(0, Vec::len);
    let counts = (count("?limit=1"), count("") > 1);
    far.kill().unwrap();
    far.wait().unwrap();
    assert_eq!(counts, (1, true));
    let agent = |args: Value| {
        let told = post(&format!("{}/mcp?bridge=b", s.base), &[("Content-Type", "application/json")], json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "readings", "arguments": args } })).1;
        told["result"]["content"][0]["text"].as_str().unwrap().to_owned()
    };
    assert!(agent(json!({ "limit": 1 })).contains("waveglass-readings/1"));
    assert_eq!(agent(json!({ "count": 1 })), "unknown argument(s): count");
    // the other radio is free for whoever comes
    up(&s, &["a"]);
    assert_eq!(post(&format!("{}/api/tune?bridge=a", s.base), &[], json!({ "freq": 98_000_000 })).0, 200);
    assert_eq!(job_of(&s.base, "b")["state"], "running");
    // a band without a device is said before it is saved
    let (status, why) = manage(&s, "PATCH", "/a", json!({ "revision": 0, "job": { "kind": "decode", "tuning": { "freq": 98_000_000, "rate": 2_000_000 } } }));
    assert_eq!((status, &why["error"]), (400, &json!("radio a: no protocol known here sends in this band; they send at 433.92, 1090 MHz")));
}

#[test]
fn a_radio_that_scans_stands_still_for_a_listener_and_answers_for_its_whole_range() {
    let scan = json!({ "kind": "scan", "tuning": { "rate": 2_000_000 }, "from": 94_000_000, "to": 102_000_000, "look_ms": 200 });
    let s = site("scan", json!([{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": scan }]), "", &digest(KEY));
    job_is(&s.base, "a", "running");
    let window = || job_of(&s.base, "a")["last"]["window"].as_u64();
    let first = window();
    until("it goes on by itself", || window() != first);

    // somebody listens, here or through what carries a radio to who is elsewhere; then they are gone without a word
    let far = Bridge::new(&s.base, "a", true, false, &Default::default()).unwrap();
    let here = || -> Box<dyn FnOnce()> {
        let mut hears = send("GET", &format!("{}/api/audio?bridge=a", s.base), &[], "").2.into_reader();
        Box::new(move || drop(hears.read(&mut [0; 64])))
    };
    let afar = || -> Box<dyn FnOnce()> {
        let mut hears = far.stream(Kind::Audio).unwrap();
        Box::new(move || drop(hears.next()))
    };
    for (who, listens) in [("here", &here as &dyn Fn() -> Box<dyn FnOnce()>), ("afar", &afar)] {
        let leaves = listens();
        until(&format!("it stands for who listens {who}"), || job_of(&s.base, "a")["why"] == "somebody listens: it goes on when they stop");
        let held = window();
        std::thread::sleep(Duration::from_millis(1500)); // seven looks
        assert_eq!((window(), job_of(&s.base, "a")["state"].clone()), (held, json!("running")), "{who}");
        leaves();
        until(&format!("it goes on when who listened {who} is gone"), || window() != held && job_of(&s.base, "a").get("why").is_none());
    }

    // who wants to hear a channel of it takes it over, and an agent is told the same
    let tune = |v: Value| post(&format!("{}/api/tune?bridge=a", s.base), &[("Content-Type", "application/json")], v);
    let (code, why) = tune(json!({ "listen": 98_000_000 }));
    assert_eq!((code, &why["job"]), (409, &json!("scan")), "{why}");
    assert_eq!(tune(json!({ "listen": 98_000_000, "freq": 98_000_000, "take": "page" })).0, 200);
    job_is(&s.base, "a", "paused");
    assert_eq!(tune(json!({ "give": true })).0, 200);
    job_is(&s.base, "a", "running");

    // the four questions, of the range it scans; and a radio that scans nothing says so
    let ask = |q: &str| get(&format!("{}/api/{q}", s.base));
    until("it found a station", || ask("emissions?bridge=a&limit=1").1["emissions"].as_array().is_some_and(|e| !e.is_empty()));
    let (code, map) = ask("survey?bridge=a&points=8");
    assert_eq!((code, &map["from_mhz"], &map["to_mhz"]), (200, &json!(94.0), &json!(102.0)));
    assert_eq!((ask("changes?bridge=a").0, ask("explain?bridge=a&mhz=98").0, ask("explain?bridge=a").0), (200, 200, 400));
    let told = post(&format!("{}/mcp?bridge=a", s.base), &[("Content-Type", "application/json")], json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "survey", "arguments": { "seconds": 0 } } })).1.to_string();
    assert!(told.contains("94") && told.contains("102"), "an agent asks the same memory: {told}");
    let revision = manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": revision, "job": null })).0, 200);
    let (code, why) = ask("survey?bridge=a");
    assert_eq!((code, why["error"].as_str()), (404, Some("the radio Attic has no job that scans")));
}

/// A server whose radio "a" has these switches, each of which powers the antenna; its file holds `more` of it.
fn supplied(name: &str, token: &str, switches: &[&str], more: Value) -> Site {
    let drivers = std::env::temp_dir().join(format!("waveglass-front-{name}-{}/drivers", std::process::id()));
    std::fs::create_dir_all(&drivers).unwrap();
    std::fs::write(drivers.join("mast.json"), volts::of(switches).to_string()).unwrap();
    let mut a = json!({ "id": "a", "name": "Attic", "driver": "mast" });
    a.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    site(name, json!([a]), token, &digest(KEY))
}
fn agent(s: &Site, token: &str, name: &str, arguments: &Value) -> Value {
    let key = format!("Bearer {token}");
    post(&format!("{}/mcp?bridge=a", s.base), &[("Content-Type", "application/json"), ("Authorization", &key)], json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": name, "arguments": arguments } })).1
}

/// Whatever a tuning calls the switch and however it says "on", the tuning token turns none on, nor does an agent with it.
#[test]
fn no_words_of_a_tuning_power_the_antenna_without_the_admin_key() {
    let s = supplied("words", TOKEN, &volts::NAMES, json!({}));
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": 0, "enabled": true })).0, 200);
    up(&s, &["a"]);
    let (url, token) = (format!("{}/api/tune", s.base), format!("Bearer {TOKEN}"));
    let params = || get(&format!("{}/api/params", s.base)).1;
    volts::none_gets_through(|body| said(send("POST", &url, &[("Authorization", &token)], body)), params);
    for body in [json!({ "switches": { "volts": true } }), json!({ "amp": true })] {
        assert_eq!(post(&format!("{}/api/plan", s.base), &[], body.clone()).0, 200, "a plan is looked at");
        for tool in ["tune", "receiver_apply"] {
            let told = agent(&s, TOKEN, tool, &body);
            assert!(told["result"]["isError"] == true, "{told}");
        }
        assert_eq!(volts::on(&params()), Vec::<String>::new(), "{body}");
    }
    // a receiver's package names no switch, and a tuning judged for another radio is refused to the key too
    let key = format!("Bearer {KEY}");
    let package = r#"compose([base("waveglass.profile.analog.fm.voice"), #{ id: "local.profile.volts", version: "1.0.0", label: "V", short: "V", about: "V", switches: #{ volts: true } }])"#;
    let (code, why) = post(&format!("{}/api/profiles", s.base), &[("Authorization", &key), ("Content-Type", "application/json")], json!({ "source": package }));
    assert!(code == 400 && why.to_string().contains("switches"), "{code} {why}");
    for judged in [json!("another"), json!(true), Value::Null] {
        let (code, why) = post(&url, &[("Authorization", &key)], json!({ "switches": { "volts": true }, "judged": judged }));
        assert_eq!((code, &why["error"], volts::on(&params())), (409, &json!("another radio answers here than the one this tuning was judged for: read its state again"), vec![]));
    }
    let own = waveglass::drivers::judged_on(&get(&format!("{}/api/status", s.base)).1);
    // a radio takes so many tunings a second, and the ones before were many
    let settled = |key: &str, body: Value| loop {
        let (code, _) = post(&url, &[("Authorization", key)], body.clone());
        if code != 429 { break code }
        std::thread::sleep(Duration::from_millis(50));
    };
    assert_eq!(settled(&token, json!({ "freq": 99_000_000, "judged": own })), 200, "the status and the radio itself say the same");
    assert_eq!((settled(&key, json!({ "switches": { "volts": true } })), volts::on(&params())), (200, vec!["volts".to_owned()]), "that switch works");
    // off is for whoever may tune, by the owner's word: it ends the hazard. On again takes the key
    for (volts, answer) in [(false, 200), (true, 401)] {
        assert_eq!((settled(&token, json!({ "switches": { "volts": volts } })), volts::on(&params())), (answer, vec![]));
    }
}

/// What is on already may be sent along with the tuning token, as at the program of one radio, and whatever a tuning
/// calls it, "off" comes through.
#[test]
fn off_gets_through_without_the_admin_key() {
    let s = supplied("lit", TOKEN, &volts::NAMES, json!({}));
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": 0, "enabled": true })).0, 200);
    up(&s, &["a"]);
    let (url, token, key) = (format!("{}/api/tune", s.base), format!("Bearer {TOKEN}"), format!("Bearer {KEY}"));
    let all: Value = volts::NAMES.iter().map(|id| ((*id).to_owned(), json!(true))).collect::<serde_json::Map<_, _>>().into();
    assert_eq!(post(&url, &[("Authorization", &key)], json!({ "switches": all })).0, 200);
    volts::off_gets_through(|body| said(send("POST", &url, &[("Authorization", &token)], body)), || get(&format!("{}/api/params", s.base)).1);
}

/// A driver of one's own from before a setting's switch had to say whether it powers the antenna: the server and the radio
/// run on, the switch is off at the start, whatever the file says, and takes the admin key, until the file says it.
#[test]
fn a_stored_driver_that_does_not_say_what_its_switch_does_counts_as_powering_the_antenna() {
    let source = |more: &str| format!("compose([base(\"sim\"), #{{ label: \"Shed\", switches: [#{{ id: \"preamp\", label: \"Preamp feed\", setting: #{{ key: \"bias_tx\", on: \"true\", off: \"false\" }}, {more} }}] }}])");
    let s = site("silent", json!([{ "id": "a", "name": "Attic", "driver": "shed" }]), "", &digest(KEY));
    let file = s.dir.0.join("drivers/shed.rhai");
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&file, source("\"default\": true")).unwrap();
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": 0, "enabled": true })).0, 200);
    up(&s, &["a"]);
    let url = format!("{}/api/tune", s.base);
    let status = || get(&format!("{}/api/status", s.base)).1;
    let preamp = || status()["params"]["switches"]["preamp"].clone();
    assert_eq!((preamp(), status()["limits"]["switches"][0]["powers_antenna"].clone()), (json!(false), json!(true)));
    let on = json!({ "switches": { "preamp": true } });
    assert_eq!((post(&url, &[], on.clone()).0, preamp()), (401, json!(false)));
    let with = |key: &str| vec![("Authorization".to_owned(), format!("Bearer {key}"))];
    let key = with(KEY);
    let key: Vec<(&str, &str)> = key.iter().map(|(k, v)| (&**k, &**v)).collect();
    assert_eq!((post(&url, &key, on.clone()).0, preamp()), (200, json!(true)));
    let said = manage(&s, "GET", "", Value::Null).1;
    assert_eq!((&said["drivers"]["shed"]["switches"][0]["powers_antenna"], &said["broken"]), (&json!(true), &json!({})));
    // the file says that it is harmless: at the radio's next start it is, and on by default if it says so
    std::fs::write(&file, source("\"default\": false, powers_antenna: false")).unwrap();
    for enabled in [false, true] {
        let at = manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
        assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": at, "enabled": enabled })).0, 200);
        if !enabled { until("it stops", || get(&format!("{}/api/status", s.base)).0 != 200); }
    }
    up(&s, &["a"]);
    assert_eq!((post(&url, &[], on).0, preamp()), (200, json!(true)));
}

/// What a file from elsewhere says is on, and what a radio was saved with, does not wake when the radio is given
/// another driver, which has a switch of that name.
#[test]
fn another_driver_wakes_no_switch_that_was_stored_for_this_one() {
    let s = supplied("another", "", &["volts", "amp", "lna"], json!({}));
    let stored = json!({ "freq": 99_000_000, "volts": true, "lna": true, "amp": true, "switches": { "volts": true, "amp": true, "odd": false } });
    let radio = |driver: &str| json!({ "id": "a", "name": "Attic", "driver": driver, "start": stored });
    let revision = || manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
    let params = || get(&format!("{}/api/params", s.base)).1;
    let quiet = |step: &str| { up(&s, &["a"]); assert_eq!(volts::on(&params()), Vec::<String>::new(), "{step}"); };
    let off = || { let _ = manage(&s, "PATCH", "/a", json!({ "revision": revision(), "enabled": false })); until("it stops", || get(&format!("{}/api/params", s.base)).0 != 200); };
    // the RTL-SDR's record has a gain "tuner" and a switch "biastee", so none of these is its own
    let (code, kept) = manage(&s, "PUT", "", json!({ "revision": 1, "radios": [radio("rtlsdr")] }));
    assert_eq!((code, &kept["radios"][0]["start"]), (200, &json!({ "freq": 99_000_000, "switches": {} })), "{kept}");
    // the simulator's own: a gain "lna" and a switch "amp", which powers nothing
    let (_, kept) = manage(&s, "PUT", "", json!({ "revision": kept["revision"], "radios": [radio("sim")] }));
    assert_eq!(kept["radios"][0]["start"], json!({ "freq": 99_000_000, "lna": true, "amp": true, "switches": { "amp": true } }), "{kept}");
    // "lna" is a gain of this one, and no gain is "true": such a radio does not start, and says so
    let kept = json!({ "freq": 99_000_000, "switches": { "amp": true } });
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": revision(), "start": kept })).0, 200);
    let (code, now) = manage(&s, "PATCH", "/a", json!({ "revision": revision(), "driver": "mast", "enabled": true }));
    assert_eq!((code, &now["radios"][0]["start"]), (200, &json!({ "freq": 99_000_000, "switches": {} })), "{now}");
    quiet("a driver that powers the antenna by that name");
    // the admin's own word for the new driver, in the same change, stands
    off();
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": revision(), "driver": "sim", "start": kept })).0, 200);
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": revision(), "driver": "mast", "start": kept, "enabled": true })).0, 200);
    up(&s, &["a"]);
    assert_eq!(volts::on(&params()), ["amp"]);
}

/// SoapySDR hands what opens a device to its module, and some of them set by it what a tuning would have to ask for
/// (SoapyAirspy its bias tee): a file from elsewhere brings only what tells one device from another.
#[test]
fn an_import_brings_no_setting_among_what_opens_the_device() {
    let s = supplied("argued", "", &["volts"], json!({}));
    let radio = |device: Value| json!({ "id": "a", "name": "Attic", "driver": "rtlsdr", "device": device });
    let put = |device: Value| {
        let at = manage(&s, "GET", "", Value::Null).1["revision"].clone();
        manage(&s, "PUT", "", json!({ "revision": at, "radios": [radio(device)] })).1["radios"][0].clone()
    };
    let now = put(json!({ "serial": "7", "biastee": "true", "biasT_ctrl": "true" }));
    assert_eq!(now["device"], json!({ "serial": "7" }));
    // the admin says it of this radio: an export that comes back says the same, and one of another value does not
    let (code, now) = manage(&s, "PATCH", "/a", json!({ "revision": now["revision"], "device": { "serial": "7", "bias": "true" } }));
    assert_eq!((code, &now["radios"][0]["device"]), (200, &json!({ "serial": "7", "bias": "true" })));
    assert_eq!(put(json!({ "serial": "8", "bias": "true" }))["device"], json!({ "serial": "8", "bias": "true" }));
    assert_eq!(put(json!({ "serial": "8", "bias": "1" }))["device"], json!({ "serial": "8" }));
    // another driver's module reads such a word anew: in an import, there and back, as in a change
    let (at, was) = { let now = manage(&s, "GET", "", Value::Null).1; (now["revision"].clone(), now["radios"][0]["revision"].clone()) };
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": was, "device": { "serial": "7", "bias": "true" } })).0, 200, "{at}");
    let other = |driver: &str| {
        let at = manage(&s, "GET", "", Value::Null).1["revision"].clone();
        let mut radio = radio(json!({ "serial": "7", "bias": "true" }));
        radio["driver"] = json!(driver);
        manage(&s, "PUT", "", json!({ "revision": at, "radios": [radio] })).1["radios"][0]["device"].clone()
    };
    assert_eq!(other("rtlsdr"), json!({ "serial": "7", "bias": "true" }), "the same driver");
    assert_eq!((other("sim"), other("rtlsdr")), (json!({ "serial": "7" }), json!({ "serial": "7" })), "another one");
    let at = manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
    let (_, now) = manage(&s, "PATCH", "/a", json!({ "revision": at, "device": { "serial": "7", "bias": "true" } }));
    let (_, now) = manage(&s, "PATCH", "/a", json!({ "revision": now["radios"][0]["revision"], "driver": "sim" }));
    assert_eq!(now["radios"][0]["device"], json!({ "serial": "7" }));
}

/// The rule for requests says nothing of what a radio starts with: a file from elsewhere loses every such switch, by
/// its own name and among the others, and a job loses them over a start that has them.
#[test]
fn no_stored_tuning_powers_the_antenna_by_itself() {
    let s = supplied("stored", "", &["volts", "amp", "lna", "vga"], json!({}));
    // by itself and among the others; a tuning reads the other names of volts/mod.rs as something else
    let start = json!({ "volts": true, "amp": true, "lna": true, "vga": true, "switches": { "volts": true, "amp": true, "lna": true, "vga": true } });
    let radio = json!({ "id": "a", "name": "Attic", "driver": "mast", "enabled": true, "start": start });
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": 0, "enabled": true })).0, 200);
    let (code, kept) = manage(&s, "PUT", "", json!({ "revision": 2, "radios": [radio] }));
    assert_eq!((code, kept["radios"][0].get("start")), (200, Some(&json!({ "switches": {} }))), "{kept}");
    up(&s, &["a"]);
    let params = || get(&format!("{}/api/params", s.base)).1;
    assert_eq!(volts::on(&params()), Vec::<String>::new());

    // the admin's own word is kept, over a start again too; the job begins without it
    let on = json!({ "switches": { "volts": true } });
    let (_, now) = manage(&s, "GET", "", Value::Null);
    let at = now["radios"][0]["revision"].clone();
    assert_eq!(manage(&s, "PATCH", "/a", json!({ "revision": at, "start": on, "enabled": false })).0, 200);
    let at = manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
    let watch = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    let (code, why) = manage(&s, "PATCH", "/a", json!({ "revision": at, "enabled": true, "job": watch }));
    assert_eq!(code, 200, "{why}");
    job_is(&s.base, "a", "running");
    assert_eq!(volts::on(&params()), Vec::<String>::new());
    let at = manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
    for id in ["volts", "amp", "lna", "vga"] {
        let mut with = watch.clone();
        with["tuning"]["switches"] = json!({ id: true });
        let (code, why) = manage(&s, "PATCH", "/a", json!({ "revision": at, "job": with }));
        assert_eq!((code, &why["field"]), (400, &json!("tuning.switches")), "{id}: {why}");
        with["tuning"] = json!({ "freq": 433_920_000, id: true });
        let (code, why) = manage(&s, "PATCH", "/a", json!({ "revision": at, "job": with }));
        assert_eq!(code, 400, "{id}: {why}");
    }
}

/// A server that starts with a job in its file, over a start that has the voltage on: the job begins without it.
#[test]
fn a_job_found_at_the_start_of_the_server_begins_without_the_voltage() {
    let watch = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    let s = supplied("restart", "", &["volts"], json!({ "enabled": true, "start": { "switches": { "volts": true } }, "job": watch }));
    job_is(&s.base, "a", "running");
    let now = get(&format!("{}/api/params", s.base)).1;
    assert_eq!((&now["freq"], volts::on(&now)), (&json!(433_920_000), vec![]));
}

/// A shipped record whose file leaves the mark out, or says no, powers the antenna all the same: in an import and in a job.
#[test]
fn a_shipped_record_without_its_mark_is_known_by_this_program() {
    for (i, mark) in [None, Some(false)].into_iter().enumerate() {
        let mut told: Value = serde_json::from_str(include_str!("../../../drivers/rtlsdr.json")).unwrap();
        let tee = told["switches"][0].as_object_mut().unwrap();
        tee.remove("powers_antenna");
        tee.extend(mark.map(|m| ("powers_antenna".to_owned(), json!(m))));
        let root = volts::root(&format!("mark-{i}"), &volts::record());
        std::fs::write(root.join("drivers/rtlsdr.json"), told.to_string()).unwrap();
        let s = rooted(&format!("mark-{i}"), json!([]), "", &digest(KEY), root.clone());
        let radio = |tuning: Value| json!({ "id": "r", "name": "R", "driver": "rtlsdr", "start": { "freq": 98_000_000, "biastee": true, "switches": { "biastee": true } }, "job": { "kind": "watch", "tuning": tuning } });
        let put = |radio: Value| manage(&s, "PUT", "", json!({ "revision": 1, "radios": [radio] }));
        let (code, why) = put(radio(json!({ "freq": 433_920_000, "switches": { "biastee": true } })));
        assert_eq!((code, &why["field"]), (400, &json!("tuning.switches")), "{mark:?}: {why}");
        let (code, now) = put(radio(json!({ "freq": 433_920_000 })));
        assert_eq!((code, &now["radios"][0]["start"]), (200, &json!({ "freq": 98_000_000, "switches": {} })), "{mark:?}");
        std::fs::remove_dir_all(root).unwrap();
    }
}

/// A tuning's own words stay in an import, also under a driver whose switches that power the antenna are called so, and
/// what the driver says is a setting goes, by itself too.
#[test]
fn an_import_keeps_the_words_of_a_tuning_and_no_described_setting() {
    let mut mast = volts::of(&["rate", "switches", "volts"]);
    mast["params"] = json!([{ "key": "taper" }]);
    let root = volts::root("import-words", &mast);
    let s = rooted("import-words", json!([]), "", &digest(KEY), root.clone());
    let start = json!({ "freq": 98_000_000, "rate": 2_000_000, "taper": "on", "volts": true, "lna": 8, "switches": { "rate": true, "switches": true, "volts": true } });
    let radio = json!({ "id": "a", "name": "Attic", "driver": "sim", "start": start });
    let (code, now) = manage(&s, "PUT", "", json!({ "revision": 1, "radios": [radio] }));
    assert_eq!((code, &now["radios"][0]["start"]), (200, &json!({ "freq": 98_000_000, "rate": 2_000_000, "lna": 8, "switches": {} })), "{now}");
    std::fs::remove_dir_all(root).unwrap();
}

/// A name by itself that the driver's record does not know: an import loses it, for the next driver may have it, and no
/// radio starts with one that the admin says, so nothing comes on.
#[test]
fn a_name_nobody_knows_is_not_imported_and_starts_no_radio() {
    let s = supplied("stray", "", &["volts"], json!({}));
    let radio = json!({ "id": "a", "name": "Attic", "driver": "mast", "enabled": true, "start": { "feed": true, "settings": { "feed": true } } });
    let (code, now) = manage(&s, "PUT", "", json!({ "revision": 1, "radios": [radio] }));
    assert_eq!((code, now["radios"][0].get("start").cloned().unwrap_or(json!({}))), (200, json!({})));
    // the server had this radio, so the import has switched it on; one that runs keeps its tuning, and takes a new start
    // when it starts again
    up(&s, &["a"]);
    let change = |mut body: Value| {
        body["revision"] = manage(&s, "GET", "", Value::Null).1["radios"][0]["revision"].clone();
        let (code, why) = manage(&s, "PATCH", "/a", body);
        assert_eq!(code, 200, "{why}");
    };
    change(json!({ "enabled": false, "start": { "feed": true } }));
    change(json!({ "enabled": true }));
    let mut state = Value::Null;
    until("the radio says why it does not start", || {
        state = manage(&s, "GET", "", Value::Null).1["radios"][0]["state"].clone();
        state["error"].as_str().is_some_and(|e| e.contains("unknown parameter: feed"))
    });
    assert_eq!(state["process"], "failed", "{state}");
}
