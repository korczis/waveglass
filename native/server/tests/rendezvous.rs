//! The rendezvous over real sockets: who may wait, what a page finds, how a call goes there and back, and
//! what bounds it.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::io::{BufRead, BufReader, Write};
use std::net::TcpStream;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::thread::{sleep, spawn, JoinHandle};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::http::{digest, Server};
use waveglass::rendezvous::{serve, Desk, Times, OPEN_MAX, PER_MINUTE};

mod http;
use http::{ask, until, MS};

const SECRET: &str = "ssssssssssssssssssssssssssssssssssssssss";
const OFFER: &str = "v=0\r\na=fingerprint:sha-256 AA:BB\r\n";

/// A rendezvous in this process, gone when dropped.
struct Place(Arc<Server>, String);
impl Drop for Place {
    fn drop(&mut self) {
        self.0.stop();
    }
}
fn quick() -> Times {
    Times { wait: MS(60), answer: MS(300), seen: MS(60_000), minute: MS(60_000) }
}
fn enrolled() -> String {
    format!("attic:{}, cellar:{},", digest(SECRET), digest("another"))
}
fn place(times: Times) -> Place {
    let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
    let (s, desk) = (server.clone(), Arc::new(Desk::new(&enrolled(), times).unwrap()));
    spawn(move || serve(&s, desk));
    let base = format!("http://{}", server.addr());
    Place(server, base)
}
fn about() -> Value {
    json!({ "schema": "waveglass-remote-radio/1", "id": "attic", "name": "Attic", "driver": "sim", "device": "Simulated radio",
        "simulated": true, "covers": [1, 6000], "modes": ["wfm", "nfm", "am"], "listen": "all", "tune": "key" })
}
impl Place {
    fn get(&self, path: &str) -> (u16, String, Value) {
        ask("GET", &format!("{}{path}", self.1), "", "")
    }
    fn wait(&self, about: &Value) -> (u16, Value) {
        let (status, _, said) = ask("POST", &format!("{}/radios/attic/wait", self.1), &about.to_string(), SECRET);
        (status, said)
    }
    fn answer(&self, said: &Value) -> u16 {
        ask("POST", &format!("{}/radios/attic/answer", self.1), &said.to_string(), SECRET).0
    }
    fn call(&self, offer: Value) -> (u16, Value) {
        let (status, _, said) = ask("POST", &format!("{}/radios/attic/call", self.1), &offer.to_string(), "");
        (status, said)
    }
    fn here(&self, query: &str) -> usize {
        self.get(&format!("/radios{query}")).2["radios"].as_array().unwrap().len()
    }
    /// The radio: it takes one call, answers it with `said` and tells what it was given.
    fn radio(self: &Arc<Self>, said: Value) -> JoinHandle<Value> {
        assert_eq!(self.wait(&about()).0, 204);
        let me = self.clone();
        spawn(move || loop {
            let (status, call) = me.wait(&about());
            if status == 200 {
                let mut said = said.clone();
                said["call"] = call["call"].clone();
                assert_eq!(me.answer(&said), 204);
                return call;
            }
        })
    }
}

#[test]
fn a_page_finds_a_radio_by_what_it_can_do() {
    let p = place(Times { seen: MS(1500), ..quick() });
    assert_eq!(p.here(""), 0, "enrolled is not here yet");
    assert_eq!(p.wait(&about()), (204, Value::Null));
    let (status, head, said) = p.get("/radios");
    assert_eq!((status, said), (200, json!({ "schema": "waveglass-rendezvous/1", "radios": [about()] })));
    assert!(head.contains("access-control-allow-origin: *"), "the page is on another origin");
    for (query, found) in [("?covers=98.5", 1), ("?covers=7000", 0), ("?covers=0.5", 0), ("?mode=am", 1), ("?mode=cw", 0), ("?listen=all", 1),
        ("?listen=key", 0), ("?simulated=0", 0), ("?simulated=1", 1), ("?covers=&mode=", 1), ("?covers=98&mode=wfm&covers=7000", 1), ("?x", 1)] {
        assert_eq!(p.here(query), found, "{query}");
    }
    assert_eq!(p.get("/radios?covers=here").0, 400);
    // a private radio does not say what it receives: a page that asks for such gets it, whatever else it looks for
    let private = json!({ "schema": "waveglass-remote-radio/1", "id": "attic", "name": "Attic", "listen": "key", "tune": "key" });
    assert_eq!(p.wait(&private), (204, Value::Null));
    for (query, found) in [("?private=1", 1), ("?covers=98.5&mode=am&simulated=0&private=1", 1), ("?listen=key&private=1", 1), ("?listen=all&private=1", 0)] { assert_eq!(p.here(query), found, "{query}"); }
    // the requests of a page from before such radios, which reads the range of every radio it is given: it gets the others
    for query in ["", "?", "?covers=98&mode=wfm", "?listen=key", "?private=0"] { assert_eq!(p.here(query), 0, "{query}"); }
    until("gone, for it stopped asking", || p.here("?private=1") == 0);
    assert_eq!(p.call(json!({ "sdp": OFFER })), (503, json!({ "error": "that radio is not here now" })));
}

#[test]
fn only_an_enrolled_radio_waits_and_says_only_what_the_schema_allows() {
    let p = place(quick());
    let post = |path: &str, secret: &str| ask("POST", &format!("{}{path}", p.1), &about().to_string(), secret).0;
    for (path, secret) in [("/radios/attic/wait", "guess"), ("/radios/attic/wait", ""), ("/radios/cellar/wait", SECRET), ("/radios/nobody/wait", SECRET), ("/radios/attic/answer", "guess")] {
        assert_eq!(post(path, secret), 401, "{path}");
    }
    let (mut more, mut other) = (about(), about());
    more["address"] = json!("somewhere");
    other["id"] = json!("other");
    assert_eq!(p.wait(&more), (400, json!({ "error": "the radio has no field \"address\"" })));
    assert_eq!(p.wait(&other), (400, json!({ "error": "the radio says another id" })));
    assert_eq!(p.here(""), 0);
    let zeros = "0".repeat(64);
    for bad in ["attic".into(), "attic:short".into(), format!("At tic:{zeros}"), format!("-a:{zeros}"), format!("attic:{}", "G".repeat(64)), format!("{}:{zeros}", "a".repeat(33))] {
        assert!(Desk::new(&bad, quick()).is_err(), "{bad}");
    }
}

#[test]
fn a_call_gets_the_radio_s_answer() {
    let p = Arc::new(place(quick()));
    let radio = p.radio(json!({ "sdp": "v=0 answer", "proof": "p" }));
    assert_eq!(p.call(json!({ "sdp": OFFER, "proof": "q".repeat(200) })), (200, json!({ "sdp": "v=0 answer", "proof": "p" })));
    let got = radio.join().unwrap();
    assert_eq!((&got["sdp"], &got["proof"]), (&json!(OFFER), &json!("q".repeat(128))));
    assert_eq!(p.answer(&json!({ "call": got["call"] })), 204, "a caller that left: nothing happens");
    assert_eq!(p.answer(&json!({ "call": 7 })), 204);
}

#[test]
fn a_refusal_is_told_and_a_silent_radio_is_absent() {
    let p = Arc::new(place(quick()));
    for (code, status) in [(json!(null), 429), (json!(401), 401), (json!(503), 503), (json!(200), 429), (json!("401"), 429)] {
        let radio = p.radio(json!({ "error": "no", "code": code }));
        assert_eq!(p.call(json!({ "sdp": OFFER })), (status, json!({ "error": "no" })), "{code}");
        radio.join().unwrap();
    }
    assert_eq!(p.call(json!({ "sdp": OFFER })), (503, json!({ "error": "that radio did not answer" })));
    assert_eq!(p.wait(&about()).0, 204, "nothing is kept of the call that ended");
    for offer in [json!({ "sdp": "hello" }), json!({ "sdp": 5 }), json!({})] {
        assert_eq!(p.call(offer).0, 400);
    }
}

#[test]
fn a_radio_that_is_full_does_not_use_up_its_calls() {
    let p = Arc::new(place(quick()));
    for i in 0..PER_MINUTE + 5 {
        let radio = p.radio(json!({ "error": "as many listeners as this radio takes", "code": 429 }));
        assert!(p.call(json!({ "sdp": OFFER })).1["error"].as_str().unwrap().contains("as many listeners"), "call {i}");
        radio.join().unwrap();
    }
}

#[test]
fn a_radio_that_asks_anew_gets_the_caller_not_its_older_question() {
    let p = Arc::new(place(Times { wait: MS(4000), ..quick() }));
    let question = || { let p = p.clone(); spawn(move || p.wait(&about())) };
    let older = question();
    until("asked", || p.here("") == 1);
    let start = Instant::now();
    let newer = loop {
        let next = question();
        sleep(MS(100));
        if older.is_finished() {
            break next;
        }
    };
    assert_eq!(older.join().unwrap().0, 204);
    assert!(start.elapsed() < MS(3000), "the older question is over at once");
    assert_eq!(p.call(json!({ "sdp": OFFER })).0, 503); // it is taken, and nobody answers it
    let (status, call) = newer.join().unwrap();
    assert_eq!((status, &call["sdp"]), (200, &json!(OFFER)));
}

#[test]
fn calls_are_bounded() {
    let p = Arc::new(place(Times { answer: MS(1500), minute: MS(3000), ..quick() }));
    assert_eq!(p.wait(&about()).0, 204);
    let many: Vec<_> = (0..OPEN_MAX + 3).map(|_| { let p = p.clone(); spawn(move || p.call(json!({ "sdp": OFFER })).0) }).collect();
    let mut said: Vec<u16> = many.into_iter().map(|c| c.join().unwrap()).collect();
    said.sort();
    assert_eq!(said, [vec![429; 3], vec![503; OPEN_MAX]].concat(), "it has so many open at once");

    let p = place(Times { answer: MS(0), minute: MS(2000), ..quick() });
    assert_eq!(p.wait(&about()).0, 204);
    let start = Instant::now();
    for i in 0..PER_MINUTE {
        assert_eq!(p.call(json!({ "sdp": OFFER })).0, 503, "call {i}");
    }
    assert!(start.elapsed() < MS(2000), "the machine is too slow for this test");
    assert_eq!(p.call(json!({ "sdp": OFFER })).0, 429);
    until("a minute later it may be called again", || p.call(json!({ "sdp": OFFER })).0 == 503);
}

/// The pages that wait for a place would else keep out the one who calls when it is free.
#[test]
fn it_answers_any_page_and_refuses_what_is_no_request() {
    let p = place(quick());
    let (status, head, _) = ask("OPTIONS", &format!("{}/radios/attic/call", p.1), "", "");
    assert!(status == 204 && head.contains("access-control-allow-headers: content-type"));
    assert_eq!(p.get("/healthz").2["ok"], true);
    assert_eq!(p.get("/").2["radios"], "/radios");
    let big = "x".repeat(40_000);
    for (method, path, body, status) in [
        ("GET", "/nothing", "", 404), ("POST", "/nothing", "{}", 404), ("POST", "/radios/attic/dance", "{}", 404), ("POST", "/radios/A/call", "{}", 404),
        ("GET", "/radios/attic/call", "", 404), ("DELETE", "/radios", "", 404),
        ("POST", "/radios/attic/call", "[1]", 400), ("POST", "/radios/attic/call", "{", 400), ("POST", "/radios/attic/call", "", 400), ("POST", "/radios/attic/call", &big, 413),
    ] {
        assert_eq!(ask(method, &format!("{}{path}", p.1), body, "").0, status, "{method} {path}");
    }
    let host = p.1.strip_prefix("http://").unwrap();
    assert_eq!(http::raw(host, b"POST /radios/attic/call HTTP/1.1\r\nContent-Length: x\r\n\r\n").0, 400);
}

#[test]
fn a_radio_that_leaves_before_the_answer_harms_nobody() {
    let p = place(Times { wait: MS(500), ..quick() });
    let body = about().to_string();
    for _ in 0..4 { // each new question ends the one before, whose reader has left
        let mut s = TcpStream::connect(p.1.strip_prefix("http://").unwrap()).unwrap();
        write!(s, "POST /radios/attic/wait HTTP/1.1\r\nAuthorization: Bearer {SECRET}\r\nContent-Length: {}\r\n\r\n{body}", body.len()).unwrap();
        sleep(MS(50));
    }
    assert_eq!(p.wait(&about()).0, 204);
    assert_eq!(p.get("/radios").2["radios"], json!([about()]));
}

#[test]
fn the_program_listens_where_it_is_told() {
    let run = |radios: &str, port: &str| Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("rendezvous")
        .env("WAVEGLASS_ADDR", "127.0.0.1").env("PORT", port).env("WAVEGLASS_RADIOS", radios).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
    let mut child = run(&enrolled(), "0");
    let mut line = String::new();
    let mut out = BufReader::new(child.stdout.take().unwrap());
    out.read_line(&mut line).unwrap();
    let base = line.trim().strip_prefix("rendezvous on ").unwrap().to_owned();
    assert_eq!(ask("GET", &format!("{base}/radios"), "", "").0, 200);
    let taken = base.rsplit(':').next().unwrap();
    for (radios, port, why) in [("attic", "0", "WAVEGLASS_RADIOS is id:sha256"), ("", taken, "")] {
        let out = run(radios, port).wait_with_output().unwrap();
        assert!(!out.status.success() && String::from_utf8_lossy(&out.stderr).contains(&format!("waveglass rendezvous: {why}")));
    }
    child.kill().unwrap();
    child.wait().unwrap();
    let t = Times::default();
    assert!(t.seen > t.wait && t.answer < t.wait && t.wait < Duration::from_secs(30), "a proxy cuts a silent request after 30 s");
}
