//! Who may listen (entrance.rs, ADR 0034): the servers themselves over real sockets, with the simulated radio.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::drivers::Drivers;
use waveglass::entrance::{make, needs, thought_of, Entrance, Needs, Proxies, Times, Tries, ADDRESSES, FILE, SESSIONS, WAYS};
use waveglass::front::{digest, Site};
use waveglass::gateway::{Bridge, Kind};
use waveglass::mcp::Api;
use waveglass::web::{elsewhere, listen, run, Own, Radios, Web};

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
const TOKEN: &str = "a tuning token of a good length";
const ADMIN: &str = "the admin key";
const LISTEN: &str = "a key made by chance";
const SITE: &str = "https://site.example";
const PAGE: &str = "<!doctype html><meta charset=\"utf-8\"><title>the page</title>";
const S: fn(u64) -> Duration = Duration::from_secs;
const MS: fn(u64) -> Duration = Duration::from_millis;

/// What whoever shows no key is told: a program older than the key shows its user nothing else.
const NEEDS: &str = "listening to this radio needs a key, and whoever runs it has one: a browser enters it in the radio's own page, a program shows it as a bearer (WAVEGLASS_LISTEN_KEY)";

/// What needs no key. It is typed here and not taken from the program: a path opened there by mistake is refused here.
const NEEDS_NONE: [(&str, &str); 9] = [
    ("GET", "/"),
    ("GET", "/index.html"),
    ("GET", "/rhai.wasm"),
    ("GET", "/profile.wasm"),
    ("GET", "/assets/maplibre-gl.js"),
    ("GET", "/assets/maplibre-gl.css"),
    ("GET", "/healthz"),
    ("POST", "/api/enter"),
    ("POST", "/api/leave"),
];

struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn dir(name: &str) -> Dir {
    let at = std::env::temp_dir().join(format!("waveglass-entrance-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&at).unwrap();
    Dir(at)
}

/// An answer: its status, its head in small letters but for the values, and its body.
struct Said(u16, String, String);
impl Said {
    fn json(&self) -> Value {
        serde_json::from_str(&self.2).unwrap_or_default()
    }
    fn head(&self, name: &str) -> Option<&str> {
        self.1.lines().filter_map(|l| l.split_once(": ")).find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v)
    }
}
/// A request exactly as it is written here: no client mends its path. The answer's status, its head and the connection.
fn begin(at: &str, method: &str, path: &str, heads: &[(&str, &str)], body: &str) -> (u16, String, BufReader<TcpStream>) {
    let host = at.strip_prefix("http://").unwrap();
    let mut to = TcpStream::connect(host).unwrap();
    to.set_read_timeout(Some(S(60))).unwrap();
    let mut head = format!("{method} {path} HTTP/1.1\r\nContent-Length: {}\r\n", body.len());
    if !heads.iter().any(|(n, _)| *n == "Host") { head += &format!("Host: {host}\r\n"); }
    heads.iter().for_each(|(n, v)| head += &format!("{n}: {v}\r\n"));
    to.write_all(format!("{head}\r\n{body}").as_bytes()).unwrap();
    let (mut from, mut head) = (BufReader::new(to), String::new());
    while !head.ends_with("\r\n\r\n") { assert!(from.read_line(&mut head).unwrap() > 0, "{method} {path}: {head:?}"); }
    (head.split(' ').nth(1).unwrap().parse().unwrap(), head, from)
}
fn ask(at: &str, method: &str, path: &str, heads: &[(&str, &str)], body: &str) -> Said {
    let (status, head, mut from) = begin(at, method, path, heads, body);
    let mut said = Said(status, head, String::new());
    // a stream has no length: whoever gets one here has more than it asked for
    let length = said.head("content-length").map_or(0, |n| n.parse().unwrap());
    let mut raw = vec![0; length];
    from.read_exact(&mut raw).unwrap();
    said.2 = String::from_utf8_lossy(&raw).into_owned();
    said
}
/// A stream that has begun: this much of it came, or what came instead is told.
fn flows(at: &str, path: &str, heads: &[(&str, &str)]) -> (String, BufReader<TcpStream>) {
    let (code, head, mut from) = begin(at, "GET", path, heads, "");
    let mut raw = Vec::new();
    from.by_ref().take(200).read_to_end(&mut raw).unwrap();
    assert!(code == 200 && raw.len() == 200, "{path}: {head}{}", String::from_utf8_lossy(&raw));
    (head, from)
}
fn get(at: &str, path: &str, heads: &[(&str, &str)]) -> Said {
    ask(at, "GET", path, heads, "")
}
fn bearer(key: &str) -> String {
    format!("Bearer {key}")
}
fn enter(at: &str, key: &str, heads: &[(&str, &str)]) -> Said {
    ask(at, "POST", "/api/enter", &[&[("Content-Type", "application/json")], heads].concat(), &json!({ "key": key }).to_string())
}
/// The cookie of a new session, as a browser sends it back.
fn session(at: &str, key: &str) -> String {
    let said = enter(at, key, &[]);
    assert_eq!(said.0, 200, "{}", said.2);
    said.head("set-cookie").unwrap().split(';').next().unwrap().to_owned()
}
fn until(what: &str, mut holds: impl FnMut() -> bool) {
    let end = Instant::now() + S(60);
    while !holds() {
        assert!(Instant::now() < end, "{what}");
        std::thread::sleep(MS(20));
    }
}
/// Whether the connection is over; what it sent before is read first.
fn ends(from: &mut BufReader<TcpStream>) {
    let end = Instant::now() + S(60);
    let mut part = [0; 1 << 14];
    while from.read(&mut part).unwrap_or(0) > 0 {
        assert!(Instant::now() < end, "it runs on");
    }
}

/// `waveglass serve` in this process, as its settings say: every radio at the first address, "a" alone at the second.
struct Serves { at: String, only: String, site: Arc<Site>, runs: Option<std::thread::JoinHandle<()>>, dir: Dir }
impl Drop for Serves {
    fn drop(&mut self) {
        self.site.stop();
        self.runs.take().unwrap().join().unwrap();
    }
}
fn serves(name: &str, set: &[(&str, &str)]) -> Serves {
    let dir = dir(name);
    for (path, text) in [("dist/app/index.html", PAGE), ("dist/app/rhai.wasm", "\0asm"), ("dist/app/profile.wasm", "\0asm"), ("dist/assets/maplibre-gl.js", "script"), ("dist/assets/maplibre-gl.css", "styles")] {
        std::fs::create_dir_all(dir.0.join(path).parent().unwrap()).unwrap();
        std::fs::write(dir.0.join(path), text).unwrap();
    }
    let radios = json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": [{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "start": { "freq": 98_000_000, "listen": 98_800_000 } }] });
    std::fs::write(dir.0.join("radios.json"), radios.to_string()).unwrap();
    std::fs::write(dir.0.join("admin.sha256"), digest(ADMIN)).unwrap();
    let page = dir.0.join("dist/app/index.html").display().to_string();
    if set.contains(&("WAVEGLASS_LISTEN", "key")) { std::fs::write(dir.0.join(FILE), digest(LISTEN)).unwrap(); }
    let env = |name: &str| match name {
        "WAVEGLASS_PORT" => "0".into(),
        "WAVEGLASS_ONLY" => "a=127.0.0.1:0".into(),
        "WAVEGLASS_PAGE" => page.clone(),
        "WAVEGLASS_WORKER" => env!("CARGO_BIN_EXE_waveglass").into(),
        "WAVEGLASS_ORIGINS" => SITE.into(),
        // what the program says when nothing is set (main.rs)
        "WAVEGLASS_LISTEN" if !set.iter().any(|(n, _)| *n == name) => "all".into(),
        other => set.iter().find(|(n, _)| *n == other).map_or(String::new(), |(_, v)| (*v).to_owned()),
    };
    let site = Arc::new(Site::open(&env, &dir.0, Path::new(ROOT).canonicalize().unwrap()).unwrap());
    let ways: Vec<String> = site.ways().map(|(at, _)| format!("http://{at}")).collect();
    let runs = { let site = site.clone(); std::thread::spawn(move || site.run()) };
    let s = Serves { at: ways[0].clone(), only: ways[1].clone(), site, runs: Some(runs), dir };
    let key = bearer(ADMIN);
    until("the radio comes up", || get(&s.at, "/api/bridges", &[("Authorization", &key)]).json()["bridges"][0]["online"] == true);
    s
}
fn closed(name: &str) -> Serves {
    serves(name, &[("WAVEGLASS_LISTEN", "key"), ("WAVEGLASS_TOKEN", TOKEN)])
}

/// One radio with its page in this process, whose entrance the test sets.
struct Alone { at: String, servers: Arc<Vec<waveglass::http::Server>>, runs: Option<std::thread::JoinHandle<()>> }
impl Drop for Alone {
    fn drop(&mut self) {
        self.servers.iter().for_each(|s| s.stop());
        self.runs.take().unwrap().join().unwrap();
    }
}
fn own(token: &str) -> Radios {
    let drivers = Drivers::new(Path::new(ROOT).join("drivers"), "/nowhere".into());
    Radios::Own(Box::new(Own::open("driver=sim", "attic", false, &drivers, &|name| if name == "WAVEGLASS_TOKEN" { token.into() } else { String::new() }, ROOT.into()).unwrap()))
}
fn alone(radios: Radios, entrance: Entrance) -> Alone {
    let servers = Arc::new(listen("127.0.0.1", 0).unwrap());
    let web = Arc::new(Web { radios, page: None, root: ROOT.into(), origins: vec![SITE.into()], presses: None, entrance });
    let runs = { let servers = servers.clone(); std::thread::spawn(move || run(web, &servers)) };
    Alone { at: format!("http://{}", servers[0].addr()), servers, runs: Some(runs) }
}
fn keyed(token: &str, times: Times) -> Entrance {
    Entrance::with("key", &digest(LISTEN), token, &digest(ADMIN), times).unwrap()
}
/// Wrong keys shut nobody out: for what is not about them.
fn quick() -> Times {
    Times { tries: usize::MAX, ..Times::default() }
}

/// One wrong key shuts its address out.
fn strict() -> Times {
    Times { tries: 1, ..Times::default() }
}

/// Every path of the API's document, and every word of the servers' own code that is a path: one added there is asked
/// here without anybody having to think of it.
fn paths() -> Vec<String> {
    let document: Value = serde_json::from_str(include_str!("../../../server/openapi.json")).unwrap();
    let mut all: Vec<String> = document["paths"].as_object().unwrap().keys().map(|p| p.replace("{id}", "a")).collect();
    for code in [include_str!("../front.rs"), include_str!("../web.rs"), include_str!("../worker.rs"), include_str!("../entrance.rs")] {
        let words = code.split('"').filter(|w| w.starts_with('/') && !w.contains([' ', '{', '\n', '\\']));
        all.extend(words.map(str::to_owned));
    }
    all.sort();
    all.dedup();
    assert!(["/api/ws", "/mcp", "/api/job", "/api/switches", "/api/radios/a", "/readyz", "/api/iq"].iter().all(|p| all.iter().any(|a| a == p)), "{all:?}");
    all
}

#[test]
fn without_a_key_every_path_is_closed_but_those_of_a_short_list() {
    let s = closed("walk");
    let radio = alone(own(TOKEN), keyed(TOKEN, strict()));
    let far = alone(elsewhere(&["http://127.0.0.1:9".into()], None, Default::default(), "").unwrap().0, keyed(TOKEN, strict()));
    let ws = [("Upgrade", "websocket"), ("Connection", "Upgrade"), ("Sec-WebSocket-Version", "13"), ("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")];
    for path in paths() {
        for method in ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] {
            if NEEDS_NONE.contains(&(method, &path)) { continue; }
            for at in [&s.at, &s.only, &radio.at, &far.at] {
                for (heads, query) in [(&[][..], ""), (&ws, "?bridge=a"), (&[("Content-Type", "application/json"), ("Origin", SITE)], "?key=a%20key%20made%20by%20chance")] {
                    let said = ask(at, method, &format!("{path}{query}"), heads, "{}");
                    assert_eq!((said.0, &said.json()), (401, &json!({ "error": NEEDS, "listen": "key" })), "{method} {path}{query} at {at}");
                    assert_eq!(said.head("www-authenticate"), Some("Bearer"));
                }
            }
        }
    }
    // a way of writing a path that is open or closed opens nothing
    for path in ["//", "/healthz/", "/healthz/../api/status", "/healthz#/api/status", "/healthz;/api/status", "/%61pi/status", "/api/status/", "/API/status", "//api/status", "/./api/status", "http://x/healthz", "*", "/nowhere", "/api/enter"] {
        assert_eq!(get(&s.at, path, &[]).0, 401, "{path}");
    }
    // what needs none answers, and says nothing of the radio
    for (method, path) in NEEDS_NONE.into_iter().filter(|(m, _)| *m == "GET") {
        let said = ask(&s.at, method, path, &[], "");
        assert_eq!(said.0, 200, "{path}");
        assert!(!said.2.contains("Attic"), "{path}");
    }
    assert_eq!(get(&radio.at, "/healthz", &[]).json(), json!({ "ok": true }));
    // the page is told that it is private, and one that has no place for that goes out as it is
    let marked = PAGE.replace("<title>", "<meta name=\"waveglass-listen\" content=\"key\"><title>");
    assert_eq!((get(&s.at, "/", &[]).2, get(&s.at, "/index.html?lang=cs", &[]).2), (marked.clone(), marked));
    // and its links tell no other site where the radio stands
    assert_eq!(get(&s.at, "/", &[]).head("referrer-policy"), Some("same-origin"));
    assert_eq!(get(&s.at, "/", &[]).head("content-security-policy"), Some("frame-ancestors 'self'"), "and no other site shows it in its own");
    std::fs::write(s.dir.0.join("dist/app/index.html"), "a page of one's own").unwrap();
    assert_eq!(get(&s.at, "/", &[]).2, "a page of one's own");
    // whoever guesses a radio's id is answered as for any other
    for (method, path) in NEEDS_NONE {
        for at in [&s.at, &s.only, &radio.at, &far.at] {
            let said = |id: &str| { let said = ask(at, method, &format!("{path}?bridge={id}"), &[], ""); (said.0, said.2) };
            assert!(said("a") == said("nobody") && said("attic") == said("nobody"), "{method} {path} at {at}");
        }
    }
    assert_eq!(get(&radio.at, "/?bridge=attic", &[]).0, 404, "a bridge without a page");
    // a preflight of a browser is answered by the site that asks alone: with whatever key, right or wrong, and at once
    let right = bearer(ADMIN);
    for path in paths() {
        for at in [&s.at, &s.only, &radio.at, &far.at] {
            for (origin, code) in [(SITE, 204), ("https://other.example", 403), (&**at, 403)] {
                let asks = |key: &str| { let said = ask(at, "OPTIONS", &path, &[("Origin", origin), ("Authorization", key)], ""); (said.0, said.2) };
                let (with, without) = (asks(&right), asks("Bearer wrong"));
                assert!(with == without && with.0 == code && !with.1.contains("admin"), "{path} for {origin} at {at}: {with:?}, {without:?}");
            }
        }
    }
    let status = |key: &str| get(&radio.at, "/api/status", &[("Authorization", &bearer(key))]).0;
    assert_eq!((status(LISTEN), status("wrong"), status(LISTEN)), (200, 401, 429), "none of them was looked at: the first one that is, shuts its address out");
}

/// The requests a server answers (`WAYS`, which it asks before every one) and the operations of the API's document are the
/// same, each with the same key. The page's files and the document itself are no operations.
#[test]
fn every_request_a_server_answers_is_an_operation_with_the_same_key() {
    let document: Value = serde_json::from_str(include_str!("../../../server/openapi.json")).unwrap();
    let mut told: Vec<(String, String, String)> = Vec::new();
    for (path, ways) in document["paths"].as_object().unwrap() {
        for (method, what) in ways.as_object().unwrap() {
            told.push((method.to_uppercase(), path.clone(), what["x-key"].as_str().unwrap_or_else(|| panic!("{method} {path} does not say which key it takes: x-key")).into()));
        }
    }
    told.push(("GET".into(), "/openapi.json".into(), "listen".into()));
    for path in ["/", "/index.html", "/rhai.wasm", "/profile.wasm", "/assets/maplibre-gl.js", "/assets/maplibre-gl.css"] {
        told.push(("GET".into(), path.into(), "none".into()));
    }
    let word = |n| match n { Needs::Nothing => "none", Needs::Listen => "listen", Needs::Bearer => "bearer", Needs::Token => "token", Needs::Tune => "tune", Needs::Admin => "admin" };
    let mut has: Vec<(String, String, String)> = WAYS.iter().map(|(m, p, n)| ((*m).into(), (*p).into(), word(*n).into())).collect();
    told.sort();
    has.sort();
    assert_eq!(has, told);
    let mut open: Vec<(&str, &str)> = WAYS.iter().filter(|(_, _, n)| *n == Needs::Nothing).map(|(m, p, _)| (*m, *p)).collect();
    let mut typed = NEEDS_NONE.to_vec();
    open.sort_unstable();
    typed.sort_unstable();
    assert_eq!(open, typed, "what needs no key is typed in this test too");
    assert_eq!([needs("GET", "/api/radios/"), needs("DELETE", "/api/radios/a/b"), needs("DELETE", "/api/radios/a"), needs("get", "/healthz"), needs("GET", "/api/bands/")], [Some(Needs::Admin), None, Some(Needs::Admin), None, None]);
}

/// Each of them is asked with nothing, the listening key, a session, the tuning token and the admin key. Who may is answered
/// by the route itself, and who may not gets 401 and nothing done; no other answer counts as either. `bridge` and `web` have
/// fewer of them: what they do not have is not there for who may listen, and 401 for everybody else.
#[test]
fn every_request_takes_its_key_and_no_less() {
    let s = closed("decided");
    let near = alone(own(TOKEN), keyed(TOKEN, quick()));
    // the radio behind it opens with the key it is lent
    let far = alone(elsewhere(&[near.at.clone()], None, Default::default(), LISTEN).unwrap().0, keyed(TOKEN, quick()));
    until("the web server knows its radio", || get(&far.at, "/api/status", &[("Authorization", &bearer(LISTEN))]).0 == 200);
    let servers = [(&s.at, true), (&near.at, false), (&far.at, false)];
    let keys = [LISTEN, TOKEN, ADMIN].map(bearer);
    // the last seconds of what is listened to are kept while somebody watches
    assert_eq!(ask(&near.at, "POST", "/api/tune", &[("Authorization", &keys[1])], r#"{"freq":98000000,"listen":98800000}"#).0, 200);
    let _watched: Vec<_> = [&s.at, &near.at].map(|at| begin(at, "GET", "/api/stream", &[("Authorization", &keys[0])], "").2).into();
    for (at, _) in servers { until("a recording", || begin(at, "GET", "/api/recording", &[("Authorization", &keys[0])], "").0 == 200); }
    for (method, path, needs) in WAYS {
        let lets = match needs {
            Needs::Nothing => [true; 5],
            Needs::Listen => [false, true, true, true, true],
            Needs::Bearer => [false, true, false, true, true],
            Needs::Token | Needs::Tune => [false, false, false, true, true],
            Needs::Admin => [false, false, false, false, true],
        };
        let at = match path { "/api/module" => "/api/module?mhz=98".into(), "/api/audio/again" => "/api/audio/again?run=1&first=0&count=10".into(), _ => path.replace("{id}", "nobody") };
        let job = ["/api/readings", "/api/survey", "/api/emissions", "/api/changes", "/api/explain"].contains(&path);
        for (server, serve) in servers {
            let page = needs == Needs::Nothing && !path.starts_with("/api/") && path != "/healthz";
            let has = serve || !(page || job && path != "/api/readings" || needs == Needs::Admin || ["/mcp", "/api/ws", "/api/drivers"].contains(&path));
            let cookie = session(server, LISTEN);
            let who = [None, Some(("Authorization", &*keys[0])), Some(("Cookie", &*cookie)), Some(("Authorization", &*keys[1])), Some(("Authorization", &*keys[2]))];
            for (n, (who, lets)) in who.iter().zip(lets).enumerate() {
                // what is not here is not told to who may not listen; the admin key manages and tunes at `serve` alone
                let lets = match has { true => lets && (serve || needs != Needs::Tune || n != 4), false => needs == Needs::Nothing || n == 1 || n > 2 || n == 2 && needs != Needs::Bearer };
                if lets && has && path == "/api/radios/found" { continue; } // it would look for devices on this computer
                let mut heads: Vec<_> = [("Content-Type", "application/json")].into_iter().chain(*who).collect();
                if path == "/api/ws" { heads.extend([("Upgrade", "websocket"), ("Connection", "Upgrade"), ("Sec-WebSocket-Version", "13"), ("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")]); }
                let code = begin(server, method, &at, &heads, "{}").0;
                let right: &[u16] = match (lets, method) {
                    (false, _) => &[401],
                    _ if !has || job && serve => &[404], // this radio has no job, and says so
                    _ if job => &[404, 503], // a web server says of such a bridge that it does not answer
                    (_, "GET") if path == "/api/ws" => &[101],
                    (_, "GET") => &[200],
                    _ if path == "/api/leave" => &[200],
                    _ => &[200, 202, 400], // what "{}" lacks is told by the route; to an agent it is no question
                };
                assert!(right.contains(&code), "{method} {at} with {who:?} at {server}: {code}, not {right:?}");
                if lets && job && serve {
                    assert!(ask(server, method, &at, &heads, "").2.contains("has no job"), "{at}");
                }
            }
        }
    }
    // a method that is not listed is answered nowhere, with the best key there is, and at an open server too
    let open = serves("undecided", &[]);
    for (_, path, _) in WAYS {
        for method in ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "-"] {
            let at = path.replace("{id}", "nobody");
            if needs(method, &at).is_some() { continue; }
            for server in [&s.at, &open.at] {
                let code = begin(server, method, &at, &[("Content-Type", "application/json"), ("Authorization", &keys[2])], "{}").0;
                assert!([404, 405].contains(&code), "{method} {at}: {code}");
            }
        }
    }
}

#[test]
fn three_keys_open_listening_and_nothing_like_them() {
    let s = closed("keys");
    for key in [LISTEN, TOKEN, ADMIN] {
        let key = bearer(key);
        let own = [("Authorization", &*key)];
        let status = get(&s.at, "/api/status", &own);
        assert_eq!((status.0, status.json()["params"]["freq"].as_f64()), (200, Some(98e6)));
        assert_eq!((get(&s.only, "/api/status", &own).0, get(&s.at, "/api/bands", &own).0, get(&s.at, "/api/nothing", &own).0), (200, 200, 404));
        for path in ["/api/stream", "/api/audio", "/api/iq"] {
            flows(&s.at, path, &own);
        }
    }
    let digested = digest(LISTEN);
    for shown in ["Bearer ", "Bearer", "", LISTEN, "Basic a key made by chance", "bearer a key made by chance", "BEARER a key made by chance", "bearer A KEY MADE BY CHANCE", "Bearera key made by chance", "Bearer a key made by chanc", "Bearer a key made by chance ", &bearer(&digested)] {
        // a header's own spaces are cut off by whoever reads it, so that one is the key itself; the scheme is read in any letters
        let is = ["Bearer", "bearer", "BEARER"].iter().any(|scheme| shown.trim_end() == format!("{scheme} {LISTEN}"));
        assert_eq!(get(&s.at, "/api/status", &[("Authorization", shown)]).0 == 200, is, "{shown:?}");
    }
}

#[test]
fn who_listens_tunes_nothing_manages_nothing_and_powers_no_antenna() {
    let s = closed("tunes");
    let (cookie, key) = (session(&s.at, LISTEN), bearer(LISTEN));
    let by_token = session(&s.at, TOKEN);
    let typed = ("Content-Type", "application/json");
    let freq = |at: &str| get(at, "/api/params", &[("Authorization", &key)]).json()["freq"].as_f64().unwrap();
    for body in [r#"{"freq":101000000}"#, r#"{"switches":{"amp":true}}"#, r#"{"give":true}"#, r#"{"take":true}"#, "{}"] {
        // a session that the tuning token began listens and no more: a cookie is no token
        for who in [("Authorization", &*key), ("Cookie", &*cookie), ("Cookie", &*by_token)] {
            let said = ask(&s.at, "POST", "/api/tune", &[who, typed], body);
            assert_eq!((said.0, said.json()["error"].as_str()), (401, Some("tuning needs the bearer token")), "{body}");
        }
    }
    for who in [("Authorization", &*key), ("Cookie", &*cookie)] {
        for (method, path) in [("GET", "/api/radios"), ("GET", "/api/radios/found"), ("POST", "/api/radios"), ("PATCH", "/api/radios/a"), ("DELETE", "/api/radios/a?revision=1"), ("POST", "/api/profiles"), ("DELETE", "/api/profiles/x"), ("GET", "/api/connected")] {
            assert_eq!(ask(&s.at, method, path, &[who, typed], "{}").0, 401, "{method} {path}");
        }
        assert!(get(&s.at, "/api/drivers", &[who]).json()["broken"].is_null());
    }
    assert_eq!(freq(&s.at), 98e6);
    // the token tunes, with a session beside it as the page has it, and the admin key does
    for (token, hz) in [(TOKEN, 99e6), (ADMIN, 100e6)] {
        let token = bearer(token);
        let said = ask(&s.at, "POST", "/api/tune", &[("Authorization", &token), ("Cookie", &cookie), typed, ("Origin", &s.at)], &json!({ "freq": hz }).to_string());
        assert_eq!((said.0, freq(&s.at)), (200, hz), "{}", said.2);
    }

    // an agent: its tools listen with the key it came with, and tune with the token alone
    let tool = |key: &str, name: &str, arguments: Value| {
        let said = ask(&s.at, "POST", "/mcp", &[("Authorization", &bearer(key)), typed], &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": name, "arguments": arguments } }).to_string());
        assert_eq!(said.0, 200, "{}", said.2);
        let told = said.json()["result"].clone();
        (told["isError"] == true, told["content"][0]["text"].as_str().unwrap().to_owned())
    };
    for key in [LISTEN, TOKEN] {
        for (name, arguments) in [("status", json!({})), ("spectrum", json!({})), ("watch", json!({ "seconds": 1 }))] {
            let (wrong, why) = tool(key, name, arguments);
            assert!(!wrong, "{name}: {why}");
        }
    }
    let (wrong, why) = tool(LISTEN, "tune", json!({ "freq_mhz": 101 }));
    assert!(wrong && why.contains("bearer token"), "{why}");
    assert!(!tool(TOKEN, "tune", json!({ "freq_mhz": 101 })).0);
    assert_eq!(freq(&s.at), 101e6);
    assert_eq!(ask(&s.at, "POST", "/mcp", &[("Cookie", &cookie), typed], r#"{"jsonrpc":"2.0","id":0,"method":"ping"}"#).0, 401, "an agent shows a key");

    // no token is set: with an open entrance everybody would tune, with a key nobody but the admin does
    let bare = serves("bare", &[("WAVEGLASS_LISTEN", "key")]);
    let near = alone(own(""), keyed("", quick()));
    let cookies = [session(&bare.at, LISTEN), session(&near.at, LISTEN)];
    for (at, cookie) in [&bare.at, &near.at].into_iter().zip(&cookies) {
        for who in [("Authorization", &*key), ("Cookie", &**cookie)] {
            let said = ask(at, "POST", "/api/tune", &[who, typed], r#"{"freq":101000000}"#);
            assert_eq!((said.0, said.2.contains("WAVEGLASS_TOKEN")), (403, true), "{}", said.2);
        }
    }
    assert_eq!((freq(&bare.at), ask(&bare.at, "POST", "/api/tune", &[("Authorization", &bearer(ADMIN)), typed], r#"{"freq":99000000}"#).0), (98e6, 200));
}

/// A WebSocket that sees and hears.
fn socket(at: &str, heads: &[(&str, &str)]) -> BufReader<TcpStream> {
    let ws = [("Upgrade", "websocket"), ("Connection", "Upgrade"), ("Sec-WebSocket-Version", "13"), ("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")];
    let (code, _, mut from) = begin(at, "GET", "/api/ws", &[&ws, heads].concat(), "");
    assert_eq!(code, 101);
    for (id, stream) in [(1, "smooth"), (2, "audio")] {
        let text = json!({ "subscribe": { "id": id, "stream": stream } }).to_string();
        let mut raw = vec![0x81, 0x80 | text.len() as u8, 0, 0, 0, 0]; // a mask of zeros is a mask
        raw.extend(text.bytes());
        from.get_mut().write_all(&raw).unwrap();
    }
    from.read_exact(&mut [0; 2000]).unwrap();
    from
}

#[test]
fn the_page_enters_once_and_an_ended_session_ends_its_streams() {
    let s = closed("page");
    let said = enter(&s.at, LISTEN, &[("Origin", &s.at)]);
    let port = s.at.rsplit(':').next().unwrap();
    let kept = said.head("set-cookie").unwrap().to_owned();
    let (cookie, how) = kept.split_once("; ").unwrap();
    let id = cookie.strip_prefix(&format!("waveglass-{port}=")).unwrap();
    assert_eq!((said.json(), how, id.len()), (json!({ "ends_s": 43_200 }), "Path=/; Max-Age=43200; HttpOnly; SameSite=Strict", 64));
    assert!(!said.2.contains(id) && !kept.contains(LISTEN), "the page's script learns no session, and nobody is sent the key back");
    // behind HTTPS the cookie goes over HTTPS alone: a proxy says so, or the page's own address does
    let host = [("Origin", "https://radio.example"), ("Host", "radio.example")];
    for heads in [&[("X-Forwarded-Proto", "https")][..], &host] {
        assert!(enter(&s.at, LISTEN, heads).head("set-cookie").unwrap().ends_with("; Secure"));
    }

    // who may not enter, and what is no key
    for (origin, code) in [("https://other.example", 403), (SITE, 403), ("null", 403)] {
        for path in ["/api/enter", "/api/leave"] {
            let said = ask(&s.at, "POST", path, &[("Origin", origin), ("Content-Type", "application/json"), ("Cookie", cookie)], &json!({ "key": LISTEN }).to_string());
            assert_eq!((said.0, said.head("set-cookie")), (code, None), "{origin} {path}");
        }
    }
    let sends = |kind: &str, body: &str| ask(&s.at, "POST", "/api/enter", &[("Content-Type", kind)], body);
    assert_eq!((sends("text/plain", "{}").0, sends("application/json", "{}").0, sends("application/json", LISTEN).0, sends("application/json", &"x".repeat(5000)).0), (415, 400, 400, 413));
    assert!(!sends("application/json", LISTEN).2.contains(LISTEN));
    let wrong = enter(&s.at, "another", &[]);
    assert_eq!((wrong.0, wrong.head("set-cookie"), wrong.2.contains("another")), (401, None, false));

    // the session listens for the page it was made for, and for no other site
    let own = [("Cookie", cookie)];
    assert_eq!(get(&s.at, "/api/status", &own).0, 200);
    assert_eq!(get(&s.at, "/api/status", &[("Cookie", &format!("other=1; {cookie}; x"))]).0, 200);
    for origin in [SITE, "https://other.example", "null"] {
        assert_eq!(get(&s.at, "/api/status", &[own[0], ("Origin", origin)]).0, 401, "{origin}");
    }
    // a page on another port of this host sends the cookie along, and the browser says where it stands
    for (site, code) in [("same-origin", 200), ("none", 200), ("same-site", 401), ("cross-site", 401), ("x", 401)] {
        assert_eq!(get(&s.at, "/api/status", &[own[0], ("Sec-Fetch-Site", site)]).0, code, "{site}");
    }
    assert_eq!(ask(&s.at, "POST", "/api/leave", &[own[0], ("Sec-Fetch-Site", "same-site")], "").0, 200);
    assert_eq!(get(&s.at, "/api/status", &own).0, 200, "nor does it end the session");
    for not in ["", id, "waveglass-1=x", &cookie[..cookie.len() - 1], &format!("waveglass-{port}={}", digest(id)), &format!("waveglass-{port}=")] {
        assert_eq!(get(&s.at, "/api/status", &[("Cookie", not)]).0, 401, "{not}");
    }

    // two sessions listen; one leaves, and what runs under it ends, while the other and a program play on
    let (other, key) = (session(&s.at, LISTEN), bearer(LISTEN));
    let streams = |who: (&str, &str)| {
        let mut all: Vec<_> = ["/api/stream", "/api/audio", "/api/iq"].iter().map(|path| begin(&s.at, "GET", path, &[who], "").2).collect();
        all.iter_mut().for_each(|from| from.read_exact(&mut [0; 200]).unwrap());
        all.push(socket(&s.at, &[who]));
        all
    };
    let (mut mine, mut theirs, mut program) = (streams(own[0]), streams(("Cookie", &other)), streams(("Authorization", &key)));
    let left = ask(&s.at, "POST", "/api/leave", &own, "");
    assert_eq!((left.0, left.head("set-cookie")), (200, Some(&*format!("waveglass-{port}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"))));
    mine.iter_mut().for_each(ends);
    for from in theirs.iter_mut().chain(&mut program) {
        from.read_exact(&mut [0; 40_000]).unwrap();
    }
    assert_eq!((get(&s.at, "/api/status", &own).0, get(&s.at, "/api/status", &[("Cookie", &other)]).0), (401, 200));
    assert_eq!(ask(&s.at, "POST", "/api/leave", &own, "").0, 200, "who has left may leave again");
    // another server knows none of its sessions, as one that was started again does not
    assert_eq!(get(&closed("again").at, "/api/status", &[("Cookie", &other)]).0, 401);
}

#[test]
fn a_session_ends_when_its_time_is_over_and_the_oldest_makes_room() {
    let radio = alone(own(TOKEN), keyed(TOKEN, Times { session: S(3), look: MS(20), ..quick() }));
    let cookie = session(&radio.at, LISTEN);
    let began = Instant::now();
    let (code, _, mut from) = begin(&radio.at, "GET", "/api/audio", &[("Cookie", &cookie)], "");
    assert_eq!(code, 200);
    ends(&mut from);
    assert!(began.elapsed() > S(2), "not before its time");
    assert_eq!(get(&radio.at, "/healthz", &[("Cookie", &cookie)]).0, 200);
    assert_eq!(get(&radio.at, "/api/status", &[("Cookie", &cookie)]).0, 401);

    let radio = alone(own(TOKEN), keyed(TOKEN, quick()));
    let all: Vec<String> = (0..=SESSIONS).map(|_| session(&radio.at, LISTEN)).collect();
    let open: Vec<bool> = all.iter().map(|c| get(&radio.at, "/api/params", &[("Cookie", c)]).0 == 200).collect();
    assert_eq!((open[0], open[1..].iter().all(|o| *o)), (false, true));
}

#[test]
fn who_is_connected_is_told_to_the_token_and_the_admin_key_alone() {
    let s = closed("connected");
    let (cookie, key, token) = (session(&s.at, LISTEN), bearer(LISTEN), bearer(TOKEN));
    let now = |key: &str| get(&s.at, "/api/connected", &[("Authorization", key)]).json();
    let counts = |all: &Value| ["sees", "hears", "raw", "sessions"].map(|k| all[k].as_u64().unwrap());
    assert_eq!(counts(&now(&token)), [0, 0, 0, 1]);
    let mut streams: Vec<_> = [("/api/stream", ("Cookie", &*cookie)), ("/api/audio", ("Authorization", &*key)), ("/api/iq", ("Authorization", &*key))]
        .map(|(path, who)| begin(&s.at, "GET", path, &[who], "").2).into();
    streams.push(socket(&s.at, &[("Cookie", &cookie)]));
    until("a socket's streams are counted each", || counts(&now(&token)) == [2, 2, 1, 1]);
    let all = now(&bearer(ADMIN));
    assert_eq!((&all["schema"], all["connected"].as_array().unwrap().len()), (&json!("waveglass-connected/1"), 5));
    for one in all["connected"].as_array().unwrap() {
        let since = one["since"].as_f64().unwrap();
        assert!(one["from"] == "127.0.0.1" && since > 1.7e9 && since <= all["now"].as_f64().unwrap(), "{one}");
    }
    let by = |takes: &str| all["connected"].as_array().unwrap().iter().filter(|c| c["takes"] == takes).map(|c| c["by"].as_str().unwrap()).collect::<Vec<_>>();
    assert_eq!((by("sees"), by("raw")), (vec!["session", "session"], vec!["key"]));
    assert!(!all.to_string().contains(cookie.split_once('=').unwrap().1));
    drop(streams);
    until("who left is not counted", || counts(&now(&token)) == [0, 0, 0, 1]);
    // the address of one radio, which guests are given, does not tell who is at the others
    for who in [("Authorization", &*token), ("Authorization", &*key), ("Authorization", &*bearer(ADMIN)), ("Cookie", &*session(&s.only, LISTEN))] {
        assert_eq!(get(&s.only, "/api/connected", &[who]).json(), json!({ "error": "not found" }));
    }
    for (who, code) in [(&[][..], 401), (&[("Authorization", "Bearer wrong")], 401)] {
        assert_eq!(get(&s.only, "/api/connected", who).0, code);
    }
    let radio = alone(own(TOKEN), keyed(TOKEN, quick()));
    assert_eq!((get(&radio.at, "/api/connected", &[("Authorization", &token)]).0, get(&radio.at, "/api/connected", &[("Authorization", &key)]).0), (200, 401));
}

/// What is counted, in a time of the test's own.
#[test]
fn an_address_that_guesses_is_shut_out_for_a_minute_and_no_other_is() {
    let (now, times) = (Instant::now(), Times::default());
    let v4 = |n: u32| std::net::IpAddr::from(std::net::Ipv4Addr::from(n));
    let compared = std::cell::Cell::new(0);
    let look = |tries: &mut Tries, from: std::net::IpAddr, key: &str, at: Instant| tries.look(from, key, at, &times, |key| { compared.set(compared.get() + 1); (key == "right").then_some(()) });
    let mut tries = Tries::default();
    assert!(tries.is_empty());
    for n in 0..4 { assert_eq!(look(&mut tries, v4(1), &format!("guess {n}"), now), Ok(None)); }
    // one key again and again is no guessing, and a right one is let in between
    for _ in 0..20 { assert_eq!(look(&mut tries, v4(1), "guess 0", now), Ok(None)); }
    assert_eq!(look(&mut tries, v4(1), "right", now + S(10)), Ok(Some(())));
    assert_eq!(look(&mut tries, v4(1), "guess 4", now + S(10)), Ok(None));
    // from the fifth on a whole minute, for every key alike, and none of them is compared
    let before = compared.get();
    for key in ["right", "guess 5", "guess 0"] { assert_eq!(look(&mut tries, v4(1), key, now + S(10)), Err(S(60)), "{key}"); }
    assert_eq!(look(&mut tries, v4(1), "right", now + S(70) - MS(1)), Err(MS(1)));
    assert_eq!(compared.get(), before);
    assert_eq!(look(&mut tries, v4(2), "right", now + S(10)), Ok(Some(())), "another address goes on");
    assert_eq!(look(&mut tries, v4(1), "right", now + S(70)), Ok(Some(())), "and this one again");
    // wrong keys a minute apart never come to five
    for n in 0..20 { assert_eq!(look(&mut tries, v4(3), &format!("guess {n}"), now + S(60 * n)), Ok(None)); }

    // one network of IPv6 is one address, and IPv4 in IPv6 clothes is IPv4
    let shut = |all: [&str; 2], other: &str| {
        let mut tries = Tries::default();
        for n in 0..5 { assert_eq!(look(&mut tries, all[n % 2].parse().unwrap(), &format!("guess {n}"), now), Ok(None)); }
        (all.map(|at| look(&mut tries, at.parse().unwrap(), "right", now).is_err()), look(&mut tries, other.parse().unwrap(), "right", now).is_err())
    };
    assert_eq!(shut(["2001:db8::1", "2001:db8::ffff:0:0:9"], "2001:db8:0:1::1"), ([true, true], false));
    assert_eq!(shut(["192.0.2.1", "::ffff:192.0.2.1"], "::ffff:192.0.2.2"), ([true, true], false));
    assert_eq!(shut(["::1", "::1"], "::2"), ([true, true], false));
    assert_eq!(shut(["fe80::1", "fe80::1"], "fe80::2"), ([true, true], false), "a neighbour on one link is not the whole link");

    // no more addresses are remembered than there is room for: the one that is over first goes
    let mut tries = Tries::default();
    for n in 0..ADDRESSES as u32 + 9 { assert_eq!(look(&mut tries, v4(n), "wrong", now + MS(n.into())), Ok(None)); }
    assert_eq!(tries.len(), ADDRESSES);
}

/// The same at a server: the answer, and who goes on meanwhile.
#[test]
fn after_five_wrong_keys_no_key_is_looked_at_and_sessions_go_on() {
    let radio = alone(own(TOKEN), keyed(TOKEN, Times { shut: S(4), ..Times::default() }));
    let cookie = session(&radio.at, LISTEN);
    assert_eq!(ask(&radio.at, "POST", "/api/tune", &[("Authorization", &bearer(TOKEN))], r#"{"freq":98000000,"listen":98800000}"#).0, 200);
    let (mut seen, mut heard) = (begin(&radio.at, "GET", "/api/audio", &[("Cookie", &cookie)], "").2, begin(&radio.at, "GET", "/api/audio", &[("Authorization", &bearer(LISTEN))], "").2);
    // a right key that is refused for another reason is no guess
    for _ in 0..9 { assert_eq!(ask(&radio.at, "POST", "/api/tune", &[("Authorization", &bearer(LISTEN))], "{}").0, 401); }
    let status = |key: &str, more: &[(&str, &str)]| get(&radio.at, "/api/status", &[&[("Authorization", &*bearer(key))], more].concat());
    // with a word of a proxy about where it comes from, which anybody may write
    assert_eq!(enter(&radio.at, "guess 0", &[("X-Forwarded-For", "192.0.2.1")]).0, 401);
    for n in 1..5 { assert_eq!(status(&format!("guess {n}"), &[("X-Forwarded-For", &format!("192.0.2.{n}")), ("Forwarded", "for=192.0.2.9")]).0, 401); }
    let all: Vec<Said> = [LISTEN, TOKEN, ADMIN, "guess 0", "guess 9"].iter().flat_map(|key| [status(key, &[]), status(key, &[("Cookie", &cookie)]), enter(&radio.at, key, &[])]).collect();
    for said in &all {
        assert_eq!((said.0, &said.2), (429, &all[0].2));
        assert!((1..=5).contains(&said.head("retry-after").unwrap().parse::<u64>().unwrap()) && said.head("set-cookie").is_none(), "{}", said.1);
    }
    // a session and what runs go on, and who shows no key is told what is wanting
    assert_eq!((get(&radio.at, "/api/status", &[("Cookie", &cookie)]).0, get(&radio.at, "/api/status", &[]).0, get(&radio.at, "/healthz", &[]).0), (200, 401, 200));
    for from in [&mut seen, &mut heard] { from.read_exact(&mut [0; 40_000]).unwrap(); }
    until("it is over after its time", || status(LISTEN, &[]).0 == 200);
}

/// A proxy an operator trusts says who asks: a stranger behind it shuts out nobody else. From anywhere else its header is a word
/// anybody may write.
#[test]
fn behind_a_proxy_that_is_named_each_caller_has_a_limit_of_their_own() {
    let times = Times { shut: S(60), ..Times::default() };
    let at = |callers: &str| alone(own(TOKEN), keyed(TOKEN, times).behind(Proxies::new(callers).unwrap()));
    let asks = |to: &str, key: &str, from: &str| get(to, "/api/status", &[("Authorization", &bearer(key)), ("X-Forwarded-For", from)]).0;
    let radio = at("192.0.2.77=X-Real-IP, 127.0.0.1=X-Forwarded-For");
    // what the stranger writes before the proxy's own word changes nothing
    for n in 0..5 { assert_eq!(asks(&radio.at, &format!("guess {n}"), &format!("203.0.113.{n}, 198.51.100.1")), 401); }
    assert_eq!((asks(&radio.at, LISTEN, "198.51.100.1"), asks(&radio.at, LISTEN, "198.51.100.2")), (429, 200));
    let from = ("X-Forwarded-For", "198.51.100.2");
    assert_eq!(enter(&radio.at, LISTEN, &[from]).0, 200);
    assert_eq!(ask(&radio.at, "POST", "/api/tune", &[("Authorization", &bearer(TOKEN)), from], r#"{"freq":98000000,"listen":98800000}"#).0, 200);
    // who is connected is told by the same address
    let _heard = begin(&radio.at, "GET", "/api/audio", &[("Authorization", &bearer(LISTEN)), from], "").2;
    assert_eq!(get(&radio.at, "/api/connected", &[("Authorization", &bearer(TOKEN))]).json()["connected"][0]["from"], "198.51.100.2");
    // a proxy that says no address is itself the one who asks
    for n in 0..5 { assert_eq!(asks(&radio.at, &format!("guess {n}"), ["", "unknown"][n % 2]), 401); }
    assert_eq!((get(&radio.at, "/api/status", &[("Authorization", &bearer(LISTEN))]).0, asks(&radio.at, LISTEN, "198.51.100.2")), (429, 200));

    // nobody is named, or somebody at another address is: the header is not read
    for callers in ["", "127.0.0.2=X-Forwarded-For", "127.0.0.1=X-Real-IP"] {
        let radio = at(callers);
        for n in 0..5 { assert_eq!(asks(&radio.at, &format!("guess {n}"), &format!("198.51.100.{n}")), 401); }
        assert_eq!(asks(&radio.at, LISTEN, "198.51.100.9"), 429, "{callers:?}");
    }
}

/// What a session is given does not depend on the key beside it, and what follows may tell: a tune that is no JSON is refused
/// with 403 for a wrong key and with 400 for the admin's, and the list of drivers tells the admin more. So a key beside a
/// session is counted as any other.
#[test]
fn a_session_is_no_way_to_try_keys() {
    for asked in 0..3 {
        // a server that manages its radios and has no tuning token
        let s = serves(&format!("beside{asked}"), &[("WAVEGLASS_LISTEN", "key")]);
        let cookie = session(&s.at, LISTEN);
        let (own, tries) = (("Cookie", &*cookie), |key: &str| {
            let heads = [("Cookie", &*cookie), ("Authorization", &*bearer(key))];
            match asked {
                0 => ask(&s.at, "POST", "/api/tune", &heads, "no JSON").0,
                1 => { let said = get(&s.at, "/api/drivers", &heads); if said.0 == 200 { said.json()["broken"].is_null().into() } else { said.0 } }
                _ => begin(&s.at, "GET", "/api/stream", &heads, "").0,
            }
        });
        let (right, wrong) = [(400, 403), (0, 1), (200, 200)][asked];
        assert_eq!(tries(ADMIN), right);
        for n in 0..5 { assert_eq!(tries(&format!("guess {n}")), wrong); }
        assert_eq!((tries(ADMIN), tries("guess 9"), get(&s.at, "/api/status", &[own]).0), (429, 429, 200));
        // leaving looks at the session alone
        assert_eq!((ask(&s.at, "POST", "/api/leave", &[own, ("Authorization", "Bearer guess")], "").0, get(&s.at, "/api/status", &[own]).0), (200, 401));
    }
}

/// A session that ends while its stream is still being opened: the stream is over before it plays. Between this server and
/// its radio stands a door that keeps the question until the session has left.
#[test]
fn a_stream_that_begins_after_its_session_has_left_does_not_play() {
    let radio = alone(own(""), Entrance::default());
    assert_eq!(ask(&radio.at, "POST", "/api/tune", &[], r#"{"freq":98000000,"listen":98800000}"#).0, 200);
    let to = radio.at.strip_prefix("http://").unwrap().to_owned();
    let door = TcpListener::bind("127.0.0.1:0").unwrap();
    let at = format!("http://{}", door.local_addr().unwrap());
    let (asked, came) = std::sync::mpsc::channel();
    let (opens, opened) = std::sync::mpsc::channel::<()>();
    let opened = Arc::new(Mutex::new(opened));
    std::thread::spawn(move || for stream in door.incoming() {
        let (mut from, mut radio, asked, opened) = (stream.unwrap(), TcpStream::connect(&to).unwrap(), asked.clone(), opened.clone());
        std::thread::spawn(move || {
            let (mut back, mut out) = (radio.try_clone().unwrap(), from.try_clone().unwrap());
            std::thread::spawn(move || { let _ = std::io::copy(&mut back, &mut out); let _ = out.shutdown(std::net::Shutdown::Both); });
            let mut part = [0; 4096];
            while let Ok(n @ 1..) = from.read(&mut part) {
                if part[..n].starts_with(b"GET /api/audio") { asked.send(()).unwrap(); let _ = opened.lock().unwrap().recv(); }
                if radio.write_all(&part[..n]).is_err() { break; }
            }
            let _ = radio.shutdown(std::net::Shutdown::Both);
        });
    });
    let far = alone(elsewhere(&[at], None, Default::default(), "").unwrap().0, keyed(TOKEN, quick()));
    let cookie = session(&far.at, LISTEN);
    until("the radio is known", || get(&far.at, "/api/status", &[("Cookie", &cookie)]).0 == 200);
    for leaves in [false, true] {
        let mut to = TcpStream::connect(far.at.strip_prefix("http://").unwrap()).unwrap();
        to.set_read_timeout(Some(S(60))).unwrap();
        write!(to, "GET /api/audio HTTP/1.1\r\nHost: x\r\nCookie: {cookie}\r\n\r\n").unwrap();
        came.recv_timeout(S(60)).unwrap();
        if leaves { assert_eq!(ask(&far.at, "POST", "/api/leave", &[("Cookie", &cookie)], "").0, 200); }
        opens.send(()).unwrap();
        let mut from = BufReader::new(to);
        if leaves { ends(&mut from); } else { from.read_exact(&mut [0; 40_000]).unwrap(); }
    }
}

/// A token somebody thought of is told at the start, without showing it; one made by chance is not.
#[test]
fn a_private_server_says_when_its_token_looks_thought_of() {
    for (token, is) in [("0123456789abcdef0123456789abcdef", false), ("q0J4vLw1mXz8tR5yBn2KpA==", false), ("my radio in the attic", true), ("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", true), ("correcthorsebatterystaple", true), ("0123456789abcdef", true), ("My Radio In The Attic 2026", true)] {
        assert_eq!(thought_of(token), is, "{token}");
    }
    let state = dir("thought");
    std::fs::write(state.0.join(FILE), digest(LISTEN)).unwrap();
    for (token, told) in [("my radio in the attic", true), ("0123456789abcdef0123456789abcdef", false), ("", false)] {
        // it has no radios, which ends it before it serves
        let (_, out, why) = program(&state.0, &["web"], &[("WAVEGLASS_LISTEN", "key"), ("WAVEGLASS_TOKEN", token)]);
        assert_eq!((why.contains("does not look like one made by chance"), token.is_empty() || !out.contains(token) && !why.contains(token)), (told, true), "{why}");
    }
}

#[test]
fn a_private_radio_is_reached_with_its_key_by_who_was_given_it() {
    let radio = alone(own(TOKEN), keyed(TOKEN, quick()));
    let bridge = |key: &str| Bridge::new(&radio.at, "attic", true, true, &Default::default()).unwrap().listening(key);
    let near = bridge(LISTEN);
    assert_eq!(near.about().unwrap()["id"], "attic");
    assert!(near.ready().unwrap().0 && near.status().is_ok() && near.tuning().is_ok() && near.snapshot().is_ok() && near.plan(&json!({ "freq": 99e6 })).is_ok());
    assert!(near.stream(Kind::Frames).unwrap().flatten().next().is_some());
    assert_eq!(near.tune(&json!({ "freq": 99e6 }), "").unwrap_err().error, "tuning needs the bearer token");
    assert!(near.tune(&json!({ "freq": 99e6, "listen": 99_100_000 }), &bearer(TOKEN)).is_ok()); // a station is chosen: until then there is no sound
    assert_eq!(bridge("").status().unwrap_err().status, 401);
    // the sound, its lost pieces and its last seconds say that it is this server's key that is not taken
    let no = bridge("another key").numbered(Kind::Audio).err().unwrap();
    assert!(no.status == 503 && no.error.contains("attic does not take the listening key of this server"), "{no:?}");
    assert_eq!(bridge("another key").recording("1").err(), Some(no));
    // the name of the scheme is read in any letters, by each of the three who ask for a key
    let small = format!("bearer {LISTEN}");
    assert_eq!(get(&radio.at, "/api/params", &[("Authorization", &small)]).0, 200);
    assert_eq!(ask(&radio.at, "POST", "/api/tune", &[("Authorization", &format!("BEARER {TOKEN}"))], r#"{"freq":99000000}"#).0, 200);
    // lost sound is sound: it is given again to who may hear it
    let piece = spectrum_core::sound::Piece { run: 1, first: 0, count: 10 };
    assert!(near.again(piece).is_ok() && bridge("").again(piece).is_err());
    let heard = Bridge::new(&radio.at, "attic", false, true, &Default::default()).unwrap().listening(LISTEN);
    assert_eq!(heard.status().unwrap_err().status, 401, "a bridge that was only heard is shown no key");
    let shown = format!("{near:?} {:?}", bridge(""));
    assert!(!shown.contains(LISTEN) && shown.contains("kept") && shown.contains("none"), "{shown}");

    // the tools of `waveglass mcp`, and the questions of the command line
    let api = |key: &str| Api::new(&radio.at, "", "").listening(key);
    assert!(api(LISTEN).get("/api/status").is_ok() && api(LISTEN).watch(0.2, |_| ()).is_ok() && api(LISTEN).post("/api/plan", &json!({ "freq": 98e6 })).is_ok());
    assert!(!api(LISTEN).audio(0.5).unwrap().samples.is_empty());
    assert_eq!(api("").get("/api/status").unwrap_err(), NEEDS);
    assert_eq!(api(LISTEN).post("/api/tune", &json!({ "freq": 98e6 })).unwrap_err(), "tuning needs the bearer token");

    // a web server before it, private itself: it shows the radio its key, and who listens there tunes nothing
    let far = alone(elsewhere(&[radio.at.clone()], None, Default::default(), LISTEN).unwrap().0, keyed(TOKEN, quick()));
    let (key, token) = (bearer(LISTEN), bearer(TOKEN));
    let own = [("Authorization", &*key)];
    until("the web server knows it", || get(&far.at, "/api/bridges", &own).json()["bridges"][0]["online"] == true);
    let tune = |key: &str| ask(&far.at, "POST", "/api/tune", &[("Authorization", key)], r#"{"freq":100000000,"listen":100800000}"#).0;
    assert_eq!((tune(&key), tune(&token)), (401, 200));
    assert_eq!(get(&far.at, "/api/params", &own).json()["freq"].as_f64(), Some(1e8));
    let cookie = session(&far.at, LISTEN);
    let (_, mut from) = flows(&far.at, "/api/audio", &[("Cookie", &cookie)]);
    until("something is kept", || begin(&far.at, "GET", "/api/recording?seconds=0.02", &[("Cookie", &cookie)], "").0 == 200);
    let again = "/api/audio/again?run=1&first=0&count=10";
    assert_eq!((get(&far.at, again, &own).0, get(&far.at, again, &[]).0), (200, 401));
    let (head, _) = flows(&far.at, "/api/recording?seconds=0.02", &[("Cookie", &cookie)]);
    assert!(head.contains(".sigmf"), "{head}");
    assert_eq!(ask(&far.at, "POST", "/api/leave", &[("Cookie", &cookie)], "").0, 200);
    ends(&mut from);
    // its radio needs no token: that server asks for its own all the same
    let loose = alone(own_open(), Entrance::default());
    let before = alone(elsewhere(&[loose.at.clone()], None, Default::default(), "").unwrap().0, keyed("", quick()));
    assert_eq!(ask(&before.at, "POST", "/api/tune", &own, "{}").0, 403);
}
fn own_open() -> Radios {
    own("")
}

/// A server that keeps what it is asked, in small letters.
fn door() -> (String, Arc<Mutex<Vec<String>>>) {
    says(|_| (200, "{}".into()))
}
/// The same with an answer of the test's own to each head.
fn says(mut answer: impl FnMut(&str) -> (u16, String) + Send + 'static) -> (String, Arc<Mutex<Vec<String>>>) {
    let door = TcpListener::bind("127.0.0.1:0").unwrap();
    let (at, asked) = (format!("http://{}", door.local_addr().unwrap()), Arc::new(Mutex::new(Vec::new())));
    let heads = asked.clone();
    std::thread::spawn(move || for stream in door.incoming() {
        let mut from = BufReader::new(stream.unwrap());
        let mut head = String::new();
        while !head.ends_with("\r\n\r\n") && from.read_line(&mut head).unwrap() > 0 {}
        let head = head.to_lowercase();
        // closed under an unread body, the connection would lose the answer
        let long = head.lines().find_map(|l| l.strip_prefix("content-length:")).map_or(0, |n| n.trim().parse().unwrap());
        let _ = from.by_ref().take(long).read_to_end(&mut Vec::new());
        let (status, said) = answer(&head);
        heads.lock().unwrap().push(head);
        let _ = write!(from.get_mut(), "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{said}", said.len());
    });
    (at, asked)
}

/// A web server's own key opens its bridges to itself. It is the operator's, and no stranger's: not for a tune, and not
/// through a server that asks nobody for a key.
#[test]
fn the_key_of_a_web_server_is_lent_to_nobody() {
    let radio = alone(own(TOKEN), keyed(TOKEN, quick()));
    // the token stands where the key to listen belongs: whoever reaches the open server must not tune by it
    let bridge = Bridge::new(&radio.at, "attic", true, true, &Default::default()).unwrap().listening(TOKEN);
    assert!(bridge.status().is_ok());
    assert_eq!(bridge.tune(&json!({ "freq": 99e6 }), "").unwrap_err().error, "tuning needs the bearer token");
    let far = alone(elsewhere(&[radio.at.clone()], None, Default::default(), TOKEN).unwrap().0, Entrance::default());
    until("the web server knows it", || get(&far.at, "/api/bridges", &[]).json()["bridges"][0]["online"] == true);
    let tune = |heads: &[(&str, &str)]| ask(&far.at, "POST", "/api/tune", heads, r#"{"freq":99000000}"#).0;
    assert_eq!((tune(&[]), tune(&[("Authorization", &bearer(LISTEN))]), tune(&[("Authorization", &bearer(TOKEN))])), (401, 401, 200));
    let api = Api::new(&radio.at, "", "").listening(TOKEN);
    assert!(api.get("/api/status").is_ok());
    assert_eq!(api.post("/api/tune", &json!({ "freq": 98e6 })).unwrap_err(), "tuning needs the bearer token");

    // and no request carries it that should not: the radio's side sees each
    let (at, asked) = door();
    let _ = (Bridge::new(&at, "x", true, false, &Default::default()).unwrap().listening("lent").tune(&json!({}), ""), Api::new(&at, "", "").listening("lent").post("/api/tune", &json!({})));
    let heads = asked.lock().unwrap().join("");
    assert!(heads.matches("post /api/tune").count() == 2 && !heads.contains("lent"), "{heads}");

    // so an open one does not start with a key in its hands, and says what to set
    assert!(Entrance::default().lends("").is_ok() && keyed(TOKEN, quick()).lends(LISTEN).is_ok());
    let state = dir("lends");
    for listen in [&[][..], &[("WAVEGLASS_LISTEN", "all")]] {
        let (code, out, why) = program(&state.0, &["web", "--bridges", &radio.at, "--port", "0"], &[listen, &[("WAVEGLASS_LISTEN_KEY", "sesame")]].concat());
        assert!(code == Some(1) && out.is_empty() && why.contains("set WAVEGLASS_LISTEN=key here too") && !why.contains("sesame"), "{why}");
    }
}

/// A key is shown to the radio and to nobody between, whatever proxy the environment names. Without one a radio is
/// reached through that proxy, as before.
#[test]
fn a_proxy_of_the_environment_is_not_given_the_key() {
    let radio = alone(own(TOKEN), keyed(TOKEN, quick()));
    let (proxy, asked) = door();
    let explains = |key: &str| program(Path::new("/nowhere"), &["explain", "--mhz", "98.8", "--seconds", "1"],
        &[("WAVEGLASS_URL", &radio.at), ("WAVEGLASS_LISTEN_KEY", key), ("ALL_PROXY", &proxy), ("HTTP_PROXY", &proxy), ("http_proxy", &proxy), ("NO_PROXY", ""), ("no_proxy", "")]);
    let (code, out, why) = explains(LISTEN);
    assert_eq!((code, asked.lock().unwrap().len()), (Some(0), 0), "{out}{why}");
    let (_, out, why) = explains("");
    assert!(!asked.lock().unwrap().is_empty(), "{out}{why}");
}

/// A server and its radios are on one machine, and an agent's tools ask that server again: neither goes through a proxy
/// of the environment, which would be given their secret and the asker's token. Nor does `waveglass radio`, which shows
/// the admin key. This holds with `all` too.
#[test]
fn a_proxy_is_given_no_secret_of_the_server_and_no_admin_key() {
    let state = dir("proxied");
    std::fs::write(state.0.join("admin.sha256"), digest(ADMIN)).unwrap();
    std::fs::write(state.0.join("radios.json"), json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": [{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true }] }).to_string()).unwrap();
    let (proxy, asked) = door();
    let through = [("ALL_PROXY", &*proxy), ("HTTP_PROXY", &proxy), ("http_proxy", &proxy), ("NO_PROXY", ""), ("no_proxy", "")];
    let mut serve = Runs(Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["serve", "--port", "0"]).env("WAVEGLASS_ROOT", ROOT).env("WAVEGLASS_STATE", &state.0)
        .env_remove("WAVEGLASS_LISTEN").env("WAVEGLASS_TOKEN", TOKEN).envs(through).stdout(std::process::Stdio::piped()).spawn().unwrap());
    let first = BufReader::new(serve.0.stdout.take().unwrap()).lines().next().unwrap().unwrap();
    let at = first.split_whitespace().find(|w| w.starts_with("http://")).unwrap();
    until("the radio comes up", || get(at, "/api/bridges", &[]).json()["bridges"][0]["online"] == true);
    assert_eq!(get(at, "/api/params", &[]).0, 200);
    let said = ask(at, "POST", "/mcp", &[("Authorization", &bearer(TOKEN)), ("Content-Type", "application/json")], r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"tune","arguments":{"freq_mhz":101}}}"#);
    assert!(said.0 == 200 && said.json()["result"]["isError"] != true, "{}", said.2);
    // without a token there is no secret to give away, and the server asks itself all the same
    let said = ask(at, "POST", "/mcp", &[("Content-Type", "application/json")], r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"status","arguments":{}}}"#);
    assert!(said.0 == 200 && said.json()["result"]["isError"] != true, "{}", said.2);
    let (code, out, why) = program(&state.0, &["radio", "--url", at, "list"], &[&[("WAVEGLASS_ADMIN_KEY", ADMIN)][..], &through].concat());
    assert!(code == Some(0) && out.contains("Attic"), "{out}{why}");
    assert_eq!(asked.lock().unwrap().len(), 0, "{:?}", asked.lock().unwrap());
}

/// A program that runs until the test is done with it.
struct Runs(std::process::Child);
impl Drop for Runs {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The scheme decides, wherever the address is: over http a proxy of the environment would read the secret, so the gate,
/// home, the rendezvous, the relay's service and a radio that is tuned with a token are asked directly; over https it
/// may be the only way out and reads nothing.
#[test]
fn a_proxy_carries_a_secret_over_https_alone() {
    const SECRET: &str = "a secret of the uplink and of the radio, long enough";
    let nowhere = Path::new("/nowhere");
    let (proxy, asked) = door();
    let through = [("ALL_PROXY", &*proxy), ("HTTPS_PROXY", &proxy), ("HTTP_PROXY", &proxy), ("http_proxy", &proxy), ("NO_PROXY", ""), ("no_proxy", "")];
    let none = |what: &str| assert!(asked.lock().unwrap().is_empty(), "{what}: {:?}", asked.lock().unwrap());

    // the gate has one question for home, and refuses the uplink once it has the answer
    let (home, at_home) = door();
    let (mut given, mut answered) = (false, false);
    let (gate, at_gate) = says(move |head| {
        answered |= head.starts_with("post /uplink/answer");
        match std::mem::replace(&mut given, true) {
            false => (200, r#"{"n":"1","method":"GET","path":"/radios"}"#.into()),
            true => (if answered && head.starts_with("post /uplink/next") { 401 } else { 204 }, String::new()),
        }
    });
    type Set = Vec<(&'static str, String)>;
    let set = |of: &[(&'static str, &str)]| -> Set { of.iter().chain(&through).map(|(n, v)| (*n, (*v).to_owned())).collect() };
    fn lent(set: &Set) -> Vec<(&str, &str)> {
        set.iter().map(|(n, v)| (*n, &**v)).collect()
    }
    let uplink = |gate: &str| set(&[("WAVEGLASS_GATE", gate), ("WAVEGLASS_GATE_SECRET", SECRET), ("WAVEGLASS_GATE_HOME", &home)]);
    let (code, _, why) = program(nowhere, &["uplink"], &lent(&uplink(&gate)));
    assert!(code == Some(1) && why.contains("refuses this uplink's secret"), "{why}");
    assert!(at_gate.lock().unwrap().iter().all(|h| h.contains(SECRET)) && at_home.lock().unwrap()[0].starts_with("get /radios "));
    none("uplink");

    // the rendezvous has one caller, for whom the relay is asked, and refuses the radio once that one is answered
    let desk = || {
        let (mut given, mut answered) = (false, false);
        says(move |head| {
            if head.contains("/answer ") { answered = true; return (200, "{}".into()); }
            std::thread::sleep(MS(20));
            match (answered, std::mem::replace(&mut given, true)) {
                (true, _) => (401, "{}".into()),
                (_, false) => (200, r#"{"call":"c","sdp":"a=fingerprint:x"}"#.into()),
                _ => (204, String::new()),
            }
        }).0
    };
    let (relay, at_relay) = door();
    let radio = alone(own_open(), Entrance::default());
    let remote = |desk: &str, relay: &str| set(&[("WAVEGLASS_REMOTE_RADIO", &*radio.at), ("WAVEGLASS_RENDEZVOUS", desk), ("WAVEGLASS_REMOTE_ID", "attic"), ("WAVEGLASS_REMOTE_SECRET", SECRET),
            ("WAVEGLASS_REMOTE_LISTEN", "all"), ("WAVEGLASS_REMOTE_KEY", ""), ("WAVEGLASS_STUN", ""), ("WAVEGLASS_RELAY_API", relay), ("WAVEGLASS_RELAY_KEY", "k"), ("WAVEGLASS_RELAY_TOKEN", "hush")]);
    let (code, _, why) = program(nowhere, &["remote"], &lent(&remote(&desk(), &relay)));
    assert!(code == Some(1) && why.contains("the rendezvous refuses this radio"), "{why}");
    assert!(at_relay.lock().unwrap().iter().any(|h| h.contains("bearer hush")), "the relay's service was asked");
    none("remote");

    // the questions, and `waveglass mcp` with them, once a tuning token goes with what they ask
    let explains = |url: &str, name: &'static str| program(nowhere, &["explain", "--mhz", "98.8", "--seconds", "1"], &lent(&set(&[("WAVEGLASS_URL", url), (name, TOKEN)])));
    let (code, out, why) = explains(&radio.at, "WAVEGLASS_TOKEN");
    assert_eq!(code, Some(0), "{out}{why}");
    // with the listening key no proxy stands between over https either
    explains("https://127.0.0.1:5", "WAVEGLASS_LISTEN_KEY");
    none("explain");

    // https goes through the proxy, which is told where to and nothing else
    let sees = |to: &str| asked.lock().unwrap().iter().any(|h| h.starts_with(&format!("connect {to} ")));
    explains("https://127.0.0.1:4", "WAVEGLASS_TOKEN");
    assert!(sees("127.0.0.1:4"), "{:?}", asked.lock().unwrap());
    for (what, env, to) in [
        ("uplink", uplink("https://127.0.0.1:1"), "127.0.0.1:1"),
        ("remote", remote("HTTPS://127.0.0.1:2", &relay), "127.0.0.1:2"),
        ("remote", remote(&desk(), "https://127.0.0.1:3"), "127.0.0.1:3"),
    ] {
        let _runs = Runs(command(nowhere, &[what], &lent(&env)).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().unwrap());
        until(to, || sees(to));
    }
    // a program stopped as it connected has asked nothing: its head is empty
    assert!(asked.lock().unwrap().iter().all(|h| h.is_empty() || h.starts_with("connect ") && !h.contains("bearer")), "{:?}", asked.lock().unwrap());
}

/// What a server listens with is its own: the process of a radio is not told.
#[test]
fn the_process_of_a_radio_is_told_no_key() {
    let (dir, root) = (dir("worker"), Path::new(ROOT));
    let start = waveglass::front::worker(root.into(), "true".into(), Drivers::new(root.join("drivers"), dir.0.join("drivers")).into(),
        waveglass::profiles::Profiles::open(dir.0.join("profiles")).unwrap().into(), waveglass::protocols::Protocols::new(root.into(), dir.0.join("protocols")).into());
    let radio = serde_json::from_value(json!({ "id": "a", "name": "a", "driver": "sim", "enabled": true })).unwrap();
    // nor is the look for devices, which is a process of its own too
    for made in [start(&radio).unwrap(), waveglass::front::find("true".into())()] {
        for name in ["LISTEN", "LISTEN_KEY", "TOKEN", "ADMIN_KEY", "REMOTE_KEY", "REMOTE_SECRET", "RELAY_KEY", "RELAY_TOKEN", "GATE_SECRET"].map(|n| format!("WAVEGLASS_{n}")) {
            assert!(made.get_envs().any(|(n, v)| n == &*name && v.is_none()), "{name}");
        }
    }
}

/// With `--discover` an open bridge is announced at once and every two seconds; a private one never.
#[test]
fn a_private_bridge_sends_no_beacon() {
    let state = dir("beacon");
    std::fs::write(state.0.join(FILE), digest(LISTEN)).unwrap();
    for (word, hears) in [("all", true), ("key", false)] {
        let ear = std::net::UdpSocket::bind("127.0.0.1:0").unwrap();
        ear.set_read_timeout(Some(if hears { S(60) } else { S(6) })).unwrap();
        let mut bridge = Command::new(env!("CARGO_BIN_EXE_waveglass"))
            .args(["bridge", "--device", "driver=sim", "--port", "0", "--discover", "--discovery-addr", "127.0.0.1", "--listen", word, "--discovery-port", &ear.local_addr().unwrap().port().to_string()])
            .env("WAVEGLASS_ROOT", ROOT).env("WAVEGLASS_STATE", &state.0).env("WAVEGLASS_TOKEN", TOKEN).stdout(std::process::Stdio::piped()).spawn().unwrap();
        let mut said = BufReader::new(bridge.stdout.take().unwrap()).lines();
        let up = said.any(|line| line.unwrap().starts_with("waveglass on http://"));
        let heard = ear.recv(&mut [0; 2048]).is_ok();
        bridge.kill().unwrap();
        bridge.wait().unwrap();
        assert_eq!((up, heard), (true, hears), "{word}");
    }
}

/// What a server answers with no key set is what it answered before there were any: the settings of a radio that is
/// served today, whose rendezvous side and whose agents know of no key.
#[test]
fn without_the_word_key_nothing_changes() {
    let open = serves("open", &[("WAVEGLASS_TOKEN", "short")]); // a token as short as it was
    let radio = alone(own("short"), Entrance::with("all", "", "short", "", Times::default()).unwrap());
    assert_eq!(ask(&radio.at, "POST", "/api/tune", &[("Authorization", "Bearer short")], r#"{"freq":98000000,"listen":98800000}"#).0, 200);
    for at in [&open.at, &open.only, &radio.at] {
        for path in ["/api/status", "/api/params", "/api/bridges", "/api/spectrum", "/api/bands", "/readyz", "/api/plan"] {
            for heads in [&[][..], &[("Authorization", "Bearer wrong"), ("Cookie", "waveglass-1=x")]] {
                let said = get(at, path, heads);
                assert_eq!(said.0, 200, "{path}");
                let names: Vec<&str> = said.1.lines().filter_map(|l| l.split_once(": ")).map(|(n, _)| n).collect();
                assert_eq!(names[0], "Connection");
                assert!(names[1..].iter().all(|n| ["Content-Type", "Cache-Control", "Vary", "Content-Length"].contains(n)), "{path}: {names:?}");
            }
        }
        for path in ["/api/stream", "/api/audio", "/api/iq"] {
            let (head, _) = flows(at, path, &[]);
            assert!(!head.to_lowercase().contains("cookie"), "{head}");
        }
        for (method, path) in [("POST", "/api/enter"), ("POST", "/api/leave"), ("GET", "/api/connected")] {
            let said = ask(at, method, path, &[("Authorization", "Bearer short"), ("Content-Type", "application/json")], r#"{"key":"short"}"#);
            assert_eq!((said.0, said.json(), said.head("set-cookie")), (404, json!({ "error": "not found" }), None), "{method} {path}");
        }
        // wrong tokens are told so at once, however many: nothing waits
        let began = Instant::now();
        for _ in 0..40 {
            assert_eq!(ask(at, "POST", "/api/tune", &[("Authorization", "Bearer wrong")], "{}").json(), json!({ "error": "tuning needs the bearer token" }));
        }
        assert!(began.elapsed() < S(10), "40 answers a quarter of a second apart take 10 s");
        assert_eq!(ask(at, "POST", "/api/tune", &[("Authorization", "Bearer short")], r#"{"freq":99000000}"#).0, 200);
    }
    assert_eq!(get(&open.at, "/", &[]).2, PAGE);
    for path in ["/api/radios", "/api/radios/"] { assert_eq!(get(&open.at, path, &[("Authorization", &bearer(ADMIN))]).0, 200, "{path}"); }
    // the radio's side at the rendezvous reaches it as it does today: by this very client, without a key
    let bridge = Bridge::new(&open.at, "beside this program", true, false, &Default::default()).unwrap().listening("");
    assert!(bridge.about().is_ok() && bridge.status().is_ok() && bridge.stream(Kind::Audio).unwrap().flatten().next().is_some());
    assert!(!open.dir.0.join(FILE).exists());
    // the program too takes a setting that is not there for `all`, and the digest of nothing makes nobody an admin
    let bare = dir("bare-admin");
    std::fs::write(bare.0.join("admin.sha256"), digest("")).unwrap();
    let mut serve = Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["serve", "--port", "0"]).env("WAVEGLASS_ROOT", ROOT).env("WAVEGLASS_STATE", &bare.0)
        .env_remove("WAVEGLASS_LISTEN").stdout(std::process::Stdio::piped()).spawn().unwrap();
    let first = BufReader::new(serve.stdout.take().unwrap()).lines().next().unwrap().unwrap();
    let at = first.split_whitespace().find(|w| w.starts_with("http://")).unwrap();
    let said = [get(at, "/api/bridges", &[]).0, get(at, "/api/radios", &[]).0, get(at, "/api/radios", &[("Authorization", "Bearer ")]).0];
    serve.kill().unwrap();
    serve.wait().unwrap();
    assert_eq!(said, [200, 401, 401]);

    // and neither it nor an agent sends anything new to a radio that asks for no key
    let (at, asked) = door();
    let bridge = Bridge::new(&at, "x", true, false, &Default::default()).unwrap().listening("");
    let api = Api::new(&at, TOKEN, "").listening("");
    let _ = (bridge.about(), bridge.status(), bridge.ready(), bridge.stream(Kind::Frames), bridge.recording(""), bridge.plan(&json!({})), bridge.tune(&json!({}), ""), api.get("/api/status"), api.audio(0.1));
    let heads = asked.lock().unwrap();
    assert!(heads.len() == 9 && heads.iter().all(|h| !h.contains("authorization") && !h.contains("cookie")), "{heads:?}");
}

fn command(state: &Path, args: &[&str], set: &[(&str, &str)]) -> Command {
    let mut c = Command::new(env!("CARGO_BIN_EXE_waveglass"));
    c.args(args).env("WAVEGLASS_ROOT", ROOT).env("WAVEGLASS_STATE", state);
    for name in ["WAVEGLASS_TOKEN", "WAVEGLASS_LISTEN", "WAVEGLASS_LISTEN_KEY", "WAVEGLASS_BRIDGES"] { c.env_remove(name); }
    c.envs(set.iter().copied());
    c
}
fn program(state: &Path, args: &[&str], set: &[(&str, &str)]) -> (Option<i32>, String, String) {
    let mut child = command(state, args, set).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().unwrap();
    fn reads(mut from: impl Read + Send + 'static) -> std::thread::JoinHandle<String> {
        std::thread::spawn(move || { let mut all = String::new(); from.read_to_string(&mut all).unwrap(); all })
    }
    let (out, why) = (reads(child.stdout.take().unwrap()), reads(child.stderr.take().unwrap()));
    // a server that starts where it should refuse to would run for ever
    let end = Instant::now() + S(120);
    let code = loop {
        if let Some(status) = child.try_wait().unwrap() { break status.code(); }
        if Instant::now() > end {
            child.kill().unwrap();
            child.wait().unwrap();
            panic!("it started and runs on: {args:?} with {:?}: {}", set.iter().map(|(name, _)| name).collect::<Vec<_>>(), out.join().unwrap());
        }
        std::thread::sleep(MS(20));
    };
    (code, out.join().unwrap(), why.join().unwrap())
}

#[test]
fn a_private_server_starts_with_a_listening_key_or_not_at_all() {
    let state = dir("starts");
    let ways = [&["serve", "--port", "0"][..], &["bridge", "--device", "driver=sim", "--port", "0"], &["web", "--bridges", "http://127.0.0.1:9", "--port", "0"]];
    let refused = |set: &[(&str, &str)], says: &str| for args in ways {
        let (code, out, why) = program(&state.0, args, set);
        assert_eq!((code, &*out, why.lines().count()), (Some(1), "", 1), "{args:?}: {why}");
        assert!(why.contains(says) && !why.contains("sesame"), "{args:?}: {why}");
    };
    let private = ("WAVEGLASS_LISTEN", "key");
    refused(&[private], "`waveglass listen-key` makes one");
    refused(&[private, ("WAVEGLASS_TOKEN", TOKEN)], "`waveglass listen-key` makes one");
    for wrong in ["X-Forwarded-For", "proxy=X-Forwarded-For", "127.0.0.1=", "127.0.0.1=X Y", "127.0.0.1=X-Real-IP,sesame"] { refused(&[("WAVEGLASS_CALLERS", wrong)], "WAVEGLASS_CALLERS is <address of the proxy>=<its header>"); }
    refused(&[("WAVEGLASS_LISTEN", "sesame")], "WAVEGLASS_LISTEN is all or key"); // it may be the key itself
    for blank in ["", " "] { refused(&[("WAVEGLASS_LISTEN", blank)], "WAVEGLASS_LISTEN is all or key"); } // only one that is not there means all
    for file in [FILE, "admin.sha256"] {
        std::fs::write(state.0.join(FILE), digest(LISTEN)).unwrap();
        std::fs::write(state.0.join(file), digest("")).unwrap();
        refused(&[private, ("WAVEGLASS_TOKEN", TOKEN)], "the one of no key at all");
        std::fs::remove_file(state.0.join(file)).unwrap();
    }
    for not in ["", "sesame", &"g".repeat(64), &digest(LISTEN).to_uppercase()] {
        std::fs::write(state.0.join(FILE), not).unwrap();
        refused(&[private], "`waveglass listen-key` makes one");
    }

    let (code, key, why) = program(&state.0, &["listen-key"], &[]);
    let key = key.trim_end();
    assert_eq!((code, key.len()), (Some(0), 64), "{why}");
    assert_eq!(std::fs::read_to_string(state.0.join(FILE)).unwrap(), digest(key));
    assert!(!why.contains(key) && why.contains("shown this once"), "{why}");
    let (_, next, _) = program(&state.0, &["listen-key"], &[]);
    assert_ne!(next.trim_end(), key);
    for short in ["sesame", " ", "                ", "      sesame     "] { refused(&[private, ("WAVEGLASS_TOKEN", short)], "at least 16 characters"); }
    refused(&[private, ("WAVEGLASS_TOKEN", next.trim_end())], "may not be the tuning token");
    assert_eq!(program(&state.0, &["web", "--listen", "key", "--discover"], &[]).0, Some(1), "with a key nobody is looked for, and no bridge is named");
    let (code, _, why) = program(&state.0.join("radios.json/x"), &["listen-key"], &[("WAVEGLASS_STATE", "/dev/null/x")]);
    assert!(code == Some(1) && why.contains(FILE), "{why}");

    let fresh = dir("fresh");
    let made = make(&fresh.0.join("new")).unwrap();
    let opened = Entrance::open("key", &fresh.0.join("new"), TOKEN, "").unwrap();
    assert!(opened.closed() && !opened.seeks(true) && !opened.seeks(false) && made.len() == 64);
    let open = Entrance::open("all", &fresh.0, "x", "").unwrap();
    assert!(!open.closed() && open.seeks(true) && !open.seeks(false));
}
