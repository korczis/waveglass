//! The gate and its uplink over real sockets: what passes, what is refused, and what comes back by itself
//! after either end was away. The rendezvous here is a stand-in; test/remote.cjs drives the real one.
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread::{sleep, spawn};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::gate::{digest, passes, serve, Gate, Kind, Times, Uplink, WORKERS};
use waveglass::http::Server;

const SECRET: &str = "a-secret-of-the-uplink-0123456789abcdef";
const MS: fn(u64) -> Duration = Duration::from_millis;

fn quick() -> Times {
    Times { hold: MS(400), grace: MS(300), list: MS(600), call: MS(900), pause: (MS(20), MS(100)), stays: MS(2000) }
}

/// A gate in this process, gone when dropped.
struct Door(Arc<Server>, String);
impl Door {
    fn at(addr: &str, times: Times) -> Self {
        let server = Arc::new(Server::bind(addr).unwrap());
        let gate = Arc::new(Gate::new(&digest(SECRET), times).unwrap());
        let base = format!("http://{}", server.addr());
        let s = server.clone();
        spawn(move || serve(&s, &gate));
        Self(server, base)
    }
    fn new() -> Self {
        Self::at("127.0.0.1:0", quick())
    }
    fn home(&self) -> bool {
        ask("GET", &format!("{}/healthz", self.1), "", "").2["home"] == true
    }
}
impl Drop for Door {
    fn drop(&mut self) {
        self.0.stop();
    }
}

/// (status, headers in lower case, JSON) of one request.
fn ask(method: &str, url: &str, body: &str, secret: &str) -> (u16, String, Value) {
    let (host, path) = url.strip_prefix("http://").unwrap().split_once('/').unwrap();
    raw(host, format!("{method} /{path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\nAuthorization: Bearer {secret}\r\nContent-Length: {}\r\n\r\n{body}", body.len()).as_bytes())
}
fn raw(host: &str, bytes: &[u8]) -> (u16, String, Value) {
    let mut s = TcpStream::connect(host).unwrap();
    s.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
    s.write_all(bytes).unwrap();
    let mut text = String::new();
    s.read_to_string(&mut text).unwrap();
    let (head, body) = text.split_once("\r\n\r\n").unwrap();
    (head[9..12].parse().unwrap(), head.to_lowercase(), serde_json::from_str(body).unwrap_or(Value::Null))
}
fn until(what: &str, ok: impl Fn() -> bool) {
    let end = Instant::now() + Duration::from_secs(8);
    while !ok() {
        assert!(Instant::now() < end, "never: {what}");
        sleep(MS(10));
    }
}

/// A rendezvous that answers with what it was asked, and keeps it.
fn rendezvous() -> (String, Arc<Mutex<Vec<String>>>) {
    let server = Server::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", server.addr());
    let asked = Arc::new(Mutex::new(Vec::new()));
    let kept = asked.clone();
    spawn(move || server.serve(&[], move |r| {
        let body = String::from_utf8(r.body(1 << 16).unwrap()).unwrap();
        let line = format!("{} {} {body}", r.method, r.path);
        kept.lock().unwrap().push(line.clone());
        (if r.path.contains("absent") { 503 } else { 200 }, Some(json!({ "asked": line }).to_string()))
    }));
    (base, asked)
}
fn uplink(gate: &str, home: &str) {
    let up = Uplink::new(gate, SECRET, home, quick()).unwrap();
    spawn(move || up.run());
}

#[test]
fn only_the_list_and_a_call_pass() {
    for (method, path, want) in [
        ("GET", "/radios", Some(Kind::List)), ("GET", "/radios?covers=98&mode=wfm", Some(Kind::List)),
        ("POST", "/radios/attic-2/call", Some(Kind::Call)),
        ("POST", "/radios", None), ("GET", "/radios/attic/call", None), ("DELETE", "/radios", None),
        // what a radio does at home, and what is no radio
        ("POST", "/radios/attic/wait", None), ("POST", "/radios/attic/answer", None),
        ("POST", "/radios/../call", None), ("POST", "/radios//call", None), ("POST", "/radios/-a/call", None),
        ("POST", "/radios/A/call", None), ("POST", "/radios/attic/call?x", None), ("POST", "/radios/attic/call?", None),
        ("GET", "/radios?a b", None), ("GET", "/radios?a#b", None), ("GET", "/radiosx", None), ("GET", "http://radio.example/radios", None),
    ] {
        assert_eq!(passes(method, path), want, "{method} {path}");
    }
    assert_eq!(passes("POST", &format!("/radios/{}/call", "a".repeat(33))), None);
    assert_eq!(passes("GET", &format!("/radios?{}", "a".repeat(201))), None);
}

#[test]
fn a_page_s_question_goes_home_and_back() {
    let (door, (home, asked)) = (Door::new(), rendezvous());
    assert!(!door.home());
    assert_eq!(ask("GET", &format!("{}/radios", door.1), "", "").0, 503); // at once: nobody is there to ask
    uplink(&door.1, &home);
    until("home", || door.home());
    let (status, head, said) = ask("GET", &format!("{}/radios?covers=98", door.1), "", "");
    assert_eq!((status, &said["asked"]), (200, &json!("GET /radios?covers=98 ")));
    assert!(head.contains("access-control-allow-origin: *") && head.contains("x-robots-tag: noindex"), "{head}");
    let (status, _, said) = ask("POST", &format!("{}/radios/attic/call", door.1), r#"{"sdp":"v=0 \"ž\""}"#, "");
    assert_eq!((status, &said["asked"]), (200, &json!(r#"POST /radios/attic/call {"sdp":"v=0 \"ž\""}"#)));
    // a refusal is the rendezvous's own
    assert_eq!(ask("POST", &format!("{}/radios/absent/call", door.1), "{}", "").0, 503);
    let before = asked.lock().unwrap().len();
    for path in ["/radios/attic/wait", "/radios/attic/answer", "/api/status", "/uplink"] {
        assert_eq!(ask("POST", &format!("{}{path}", door.1), "{}", "").0, 404, "{path}");
    }
    assert_eq!(asked.lock().unwrap().len(), before);
}

#[test]
fn many_pages_at_once_each_get_their_own_answer() {
    let (door, (home, _)) = (Door::at("127.0.0.1:0", Times { list: Duration::from_secs(5), ..quick() }), rendezvous());
    uplink(&door.1, &home);
    until("home", || door.home());
    let pages: Vec<_> = (0..24).map(|i| { let url = format!("{}/radios?covers={i}", door.1); spawn(move || (i, ask("GET", &url, "", ""))) }).collect();
    for page in pages {
        let (i, (status, _, said)) = page.join().unwrap();
        assert_eq!((status, said["asked"].as_str().unwrap()), (200, format!("GET /radios?covers={i} ").as_str()));
    }
}

#[test]
fn what_is_no_question_is_refused() {
    let door = Door::new();
    let host = door.1.strip_prefix("http://").unwrap();
    let at = |path: &str| format!("{}{path}", door.1);
    assert_eq!(ask("OPTIONS", &at("/radios/attic/call"), "", "").0, 204);
    let about = ask("GET", &at("/"), "", "").2;
    assert!(about["radios"] == "/radios" && about["revision"].as_str().is_some_and(|r| !r.is_empty()), "{about}");
    assert_eq!(ask("POST", &at("/radios/attic/call"), &"x".repeat(33 * 1024), "").0, 413);
    assert_eq!(raw(host, b"POST /radios/attic/call HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Length: 1\r\n\r\n\xff").0, 400);
    assert_eq!(raw(host, b"POST /radios/attic/call HTTP/1.1\r\nHost: x\r\nConnection: close\r\nTransfer-Encoding: chunked\r\n\r\nzz\r\n").0, 400);
    for path in ["/uplink/next", "/uplink/answer"] {
        assert_eq!(ask("POST", &at(path), "{}", "").0, 401);
        assert_eq!(ask("POST", &at(path), "{}", "another secret").0, 401);
        assert_eq!(ask("POST", &at(path), "no json", SECRET).0, 400);
    }
    assert!(!door.home()); // a stranger does not make the gate believe that home is there
    assert_eq!(ask("POST", &at("/uplink/next"), "{}", SECRET).0, 400);
    assert_eq!(ask("POST", &at("/uplink/next"), &json!({ "worker": WORKERS }).to_string(), SECRET).0, 400);
}

#[test]
fn a_worker_that_asks_anew_gets_the_question_not_its_older_self() {
    let door = Door::at("127.0.0.1:0", Times { hold: Duration::from_secs(3), list: Duration::from_secs(3), ..quick() });
    let next = |door: &Door| { let url = format!("{}/uplink/next", door.1); spawn(move || ask("POST", &url, r#"{"worker":0}"#, SECRET)) };
    let old = next(&door);
    until("home", || door.home());
    sleep(MS(50));
    let new = next(&door);
    assert_eq!(old.join().unwrap().0, 204);
    let url = format!("{}/radios", door.1);
    let page = spawn(move || ask("GET", &url, "", ""));
    let question = new.join().unwrap().2;
    assert_eq!((&question["method"], &question["path"]), (&json!("GET"), &json!("/radios")));
    // an answer to nobody harms nobody, and one with a status that is none is home's fault
    let answer = |said: Value| ask("POST", &format!("{}/uplink/answer", door.1), &said.to_string(), SECRET).0;
    assert_eq!(answer(json!({ "n": "old-1", "status": 200 })), 204);
    assert_eq!(answer(json!({ "n": question["n"], "status": 7, "body": "{}" })), 204);
    assert_eq!(page.join().unwrap().0, 502);
}

#[test]
fn a_question_nobody_answers_ends_and_only_so_many_wait() {
    let door = Door::at("127.0.0.1:0", Times { grace: Duration::from_secs(9), ..quick() });
    assert_eq!(ask("POST", &format!("{}/uplink/next", door.1), r#"{"worker":1}"#, SECRET).0, 204); // held, then nothing
    let pages: Vec<_> = (0..100).map(|_| { let url = format!("{}/radios", door.1); spawn(move || ask("GET", &url, "", "").0) }).collect();
    let codes: Vec<u16> = pages.into_iter().map(|p| p.join().unwrap()).collect();
    let of = |code| codes.iter().filter(|c| **c == code).count();
    assert_eq!(of(503) + of(429), 100, "{codes:?}");
    assert!(of(503) >= 32 && of(429) > 0, "{codes:?}");
    assert_eq!(ask("GET", &format!("{}/radios", door.1), "", "").0, 503); // the places are free again
}

#[test]
fn the_uplink_outlives_a_gate_and_a_rendezvous_that_were_away() {
    let addr = { Server::bind("127.0.0.1:0").unwrap().addr().to_string() };
    uplink(&format!("http://{addr}"), "http://127.0.0.1:1"); // neither is there yet
    sleep(MS(150));
    let door = Door::at(&addr, quick());
    until("home", || door.home());
    let (status, _, said) = ask("GET", &format!("{}/radios", door.1), "", "");
    assert_eq!((status, &said["error"]), (503, &json!("the rendezvous does not answer")));
}

/// A server that gives each request the next of `answers`, then the last one for good.
fn stand_in(answers: &'static [(u16, &'static str)]) -> (String, Arc<Mutex<Vec<(String, Value)>>>) {
    let server = Server::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", server.addr());
    let kept = Arc::new(Mutex::new(Vec::new()));
    let (log, n) = (kept.clone(), Mutex::new(0));
    spawn(move || server.serve(&[], move |r| {
        let body = serde_json::from_slice(&r.body(1 << 16).unwrap()).unwrap();
        log.lock().unwrap().push((r.path.clone(), body));
        let mut n = n.lock().unwrap();
        if r.path != "/uplink/next" {
            // the first answer meets a provider that says "too fast"
            return (if log.lock().unwrap().iter().filter(|(path, _)| path == "/uplink/answer").count() == 1 { 429 } else { 204 }, None);
        }
        let (status, text) = answers[(*n).min(answers.len() - 1)];
        *n += 1;
        (status, Some(text.to_owned()))
    }));
    (base, kept)
}

#[test]
fn the_uplink_carries_out_nothing_but_a_page_s_questions_and_ends_when_it_is_refused() {
    let (home, asked) = rendezvous();
    // "nothing" three times for each worker, at once: another uplink asks under its number, and it waits a moment
    const NOTHING: (u16, &str) = (204, "");
    static SAID: [(u16, &str); 28] = {
        let mut said = [NOTHING; 28];
        said[0] = (500, "");
        said[1] = (200, "no json");
        said[26] = (200, r#"{"n":"1","method":"POST","path":"/radios/attic/wait","body":"{}"}"#);
        said[27] = (401, "");
        said
    };
    let (gate, kept) = stand_in(&SAID);
    let why = Uplink::new(&gate, SECRET, &home, quick()).unwrap().run();
    assert_eq!(why, "the gate refuses this uplink's secret");
    let answers: Vec<Value> = kept.lock().unwrap().iter().filter(|(path, _)| path == "/uplink/answer").map(|(_, said)| said.clone()).collect();
    assert_eq!(answers.len(), 2); // brought again, since the first was not taken
    assert_eq!(answers[0], answers[1]);
    assert_eq!((&answers[0]["n"], &answers[0]["status"]), (&json!("1"), &json!(403)));
    assert!(asked.lock().unwrap().is_empty());
}

#[test]
fn settings_that_cannot_work_are_refused() {
    for bad in ["", "abc", &"G".repeat(64)] {
        assert!(Gate::new(bad, Times::default()).is_err());
    }
    let new = |gate: &str, secret: &str| Uplink::new(gate, secret, "http://127.0.0.1:1", Times::default()).err();
    assert!(new("http://gate.example", SECRET).unwrap().contains("https")); // the secret would travel in the clear
    assert!(new("https://gate.example", "short").unwrap().contains("32 characters"));
    assert!(new("https://gate.example", SECRET).is_none());
}

struct Running(Child);
impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}
fn program(what: &str, env: &[(&str, &str)]) -> Command {
    let mut c = Command::new(env!("CARGO_BIN_EXE_waveglass"));
    c.arg(what).envs(env.iter().copied()).stdout(Stdio::piped()).stderr(Stdio::piped());
    c
}

#[test]
fn the_two_programs_meet() {
    let (home, _) = rendezvous();
    let mut gate = Running(program("gate", &[("PORT", "0"), ("WAVEGLASS_GATE_UPLINK", &digest(SECRET))]).spawn().unwrap());
    let mut line = String::new();
    BufReader::new(gate.0.stdout.take().unwrap()).read_line(&mut line).unwrap();
    let base = format!("http://127.0.0.1:{}", line.trim().rsplit(':').next().unwrap());
    let mut up = Running(program("uplink", &[("WAVEGLASS_GATE", &base), ("WAVEGLASS_GATE_SECRET", SECRET), ("WAVEGLASS_GATE_HOME", &home)]).spawn().unwrap());
    let (mut said, began) = (String::new(), Instant::now());
    BufReader::new(up.0.stdout.take().unwrap()).read_line(&mut said).unwrap();
    assert_eq!(said.trim(), format!("uplink: connected to {base}"));
    assert!(began.elapsed() < Duration::from_secs(5)); // said when it stands, not when the first hold ends
    assert_eq!(ask("GET", &format!("{base}/radios"), "", "").0, 200);
    // the wrong secret, no secret and no digest end with the reason
    for (what, env, why) in [
        ("uplink", vec![("WAVEGLASS_GATE", base.as_str()), ("WAVEGLASS_GATE_SECRET", "another-secret-0123456789abcdef-0123")], "refuses this uplink's secret"),
        ("uplink", vec![("WAVEGLASS_GATE", base.as_str())], "at least 32 characters"),
        ("gate", vec![], "WAVEGLASS_GATE_UPLINK is"),
        ("gate", vec![("WAVEGLASS_GATE_UPLINK", &digest(SECRET)), ("PORT", "none")], "waveglass gate:"),
        ("nothing", vec![], "usage: waveglass mcp"),
    ] {
        let out = program(what, &env).output().unwrap();
        assert!(!out.status.success());
        assert!(String::from_utf8_lossy(&out.stderr).contains(why), "{what}: {}", String::from_utf8_lossy(&out.stderr));
    }
}

#[test]
fn requests_that_come_together_are_each_answered_at_once() {
    for round in 0..60 {
        let door = Door::at("127.0.0.1:0", Times { hold: Duration::from_secs(6), ..quick() });
        let host = door.1.strip_prefix("http://").unwrap().to_owned();
        // home opens all its questions together and they are held; none of that may keep a page waiting
        let held: Vec<_> = (0..WORKERS).map(|worker| {
            let mut s = TcpStream::connect(&host).unwrap();
            let body = json!({ "worker": worker }).to_string();
            write!(s, "POST /uplink/next HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {SECRET}\r\nContent-Length: {}\r\n\r\n{body}", body.len()).unwrap();
            s
        }).collect();
        let pages: Vec<_> = (0..4).map(|_| { let url = format!("{}/healthz", door.1); spawn(move || { let at = Instant::now(); (ask("GET", &url, "", "").0, at.elapsed()) }) }).collect();
        for page in pages {
            let (status, took) = page.join().expect("answered");
            assert!(status == 200 && took < Duration::from_secs(2), "round {round}: {status} after {took:?}");
        }
        drop(held);
    }
}

#[test]
fn a_body_comes_whole_in_chunks_or_not_at_all() {
    let door = Door::new();
    let host = door.1.strip_prefix("http://").unwrap();
    let send = |body: &str| raw(host, format!("POST /uplink/answer HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {SECRET}\r\n{body}").as_bytes()).0;
    assert_eq!(send("Transfer-Encoding: chunked\r\n\r\n5\r\n{\"n\":\r\n4\r\n\"1\"}\r\n0\r\n\r\n"), 204);
    assert_eq!(send("Transfer-Encoding: chunked\r\n\r\nfffff\r\n"), 413);
    assert_eq!(send(&format!("Transfer-Encoding: chunked\r\n\r\n5;{}", "x".repeat(17 * 1024))), 400);
    assert_eq!(send("Content-Length: many\r\n\r\n"), 400);
    // in parts, as a network brings it
    let mut s = TcpStream::connect(host).unwrap();
    for part in ["GET /heal", "thz HTTP/1.1\r\nHost: x\r\n", "\r\n"] {
        s.write_all(part.as_bytes()).unwrap();
        sleep(MS(30));
    }
    let mut said = String::new();
    s.read_to_string(&mut said).unwrap();
    assert!(said.starts_with("HTTP/1.1 200 "), "{said}");
    // no request, a head without an end and a body that breaks off
    for (bytes, status) in [("no request\r\n\r\n".into(), None), (format!("GET / HTTP/1.1\r\nX: {}", "x".repeat(20 * 1024)), None),
        ("POST /radios/attic/call HTTP/1.1\r\nContent-Length: 9\r\n\r\n{}".to_owned(), Some("HTTP/1.1 400 "))] {
        let mut s = TcpStream::connect(host).unwrap();
        s.write_all(bytes.as_bytes()).unwrap();
        let _ = s.shutdown(Shutdown::Write); // it may be closed already
        let mut said = String::new();
        let _ = s.read_to_string(&mut said); // a refused head may end in a reset
        assert_eq!(said.get(..13), status, "{said}");
    }
}

#[test]
fn only_so_many_connections_are_kept_and_the_rest_are_closed() {
    let door = Door::new();
    let host = door.1.strip_prefix("http://").unwrap();
    let silent: Vec<_> = (0..256).map(|_| TcpStream::connect(host).unwrap()).collect();
    let mut one_more = TcpStream::connect(host).unwrap();
    one_more.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    assert_eq!(one_more.read(&mut [0; 1]).unwrap_or(0), 0); // closed at once, not held
    drop(silent);
    until("a place", || TcpStream::connect(host).and_then(|mut s| { s.write_all(b"GET /healthz HTTP/1.1\r\n\r\n")?; let mut b = [0; 4]; s.read_exact(&mut b)?; Ok(b) }).is_ok());
}

#[test]
fn a_gate_that_holds_all_it_can_says_so() {
    let door = Door::new();
    let host = door.1.strip_prefix("http://").unwrap();
    let slow: Vec<_> = (0..80).map(|_| {
        let mut s = TcpStream::connect(host).unwrap();
        s.write_all(b"POST /radios/attic/call HTTP/1.1\r\nContent-Length: 2\r\n\r\n").unwrap();
        s
    }).collect();
    let status = || ask("GET", &format!("{}/healthz", door.1), "", "").0;
    until("full", || status() == 429);
    drop(slow);
    until("free again", || status() == 200);
}

#[test]
fn two_pages_meet_at_the_gate_though_nobody_is_home() {
    let gate = Door::new();
    let room = format!("{}/rooms/0123456789abcdef0123456789abcdef", gate.1);
    let said = |side: &str, body: &str| ask("POST", &format!("{room}/{side}"), body, "");
    assert_eq!(said("guest", r#"{"say":[]}"#).0, 404);
    assert_eq!(said("host", r#"{"say":["sealed"]}"#).0, 200);
    assert_eq!(said("guest", r#"{"after":0,"say":[]}"#).2, json!({ "at": 1, "heard": ["sealed"] }));
    assert_eq!(ask("GET", &format!("{room}/host"), "", "").0, 404, "a room is not read by its address");
}
