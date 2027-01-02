//! The web server's way to other radios, over real sockets: what a bridge may answer besides the truth, and
//! what a beacon can and cannot bring about.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::io::{Read, Write};
use std::net::{Ipv4Addr, Shutdown, TcpListener};
use std::sync::{Arc, Mutex};
use std::thread::{sleep, spawn};
use std::time::Instant;

use serde_json::{json, Value};
use spectrum_core::sound::{Numbers, Piece, MEDIA};
use waveglass::discovery::{beacon, Table};
use waveglass::gateway::{Bridge, Gateway, Kind, Refused, Times, ANSWER_MAX, ERROR_MAX};
use waveglass::http::Server;

mod http;
use http::{until, MS};

fn about(id: &str) -> Value {
    json!({ "id": id, "name": "Bench", "driver": "sim", "device": "Simulated radio", "simulated": true, "frame": "frame/1", "tune_needs_token": false })
}
fn with(mut v: Value, key: &str, value: Value) -> Value {
    v[key] = value;
    v
}
fn quick() -> Times {
    Times { prove_gap: MS(10), ..Times::default() }
}

/// A radio that is away. The system gives nobody port 1 by itself: one that was free a moment ago may already be the
/// machine of a test beside this one.
const AWAY: &str = "http://127.0.0.1:1";

/// A server that gives each connection the next raw answer, then closes it.
fn canned(answers: Vec<Vec<u8>>) -> String {
    let s = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", s.local_addr().unwrap());
    spawn(move || for answer in answers {
        let mut conn = s.accept().unwrap().0;
        let mut asked = [0; 4096];
        assert!(conn.read(&mut asked).unwrap() > 0);
        let _ = conn.write_all(&answer);
        let _ = conn.shutdown(Shutdown::Write);
        while conn.read(&mut asked).is_ok_and(|n| n > 0) {} // closing on what is unread would reset the answer
    });
    base
}
fn answer(status: u16, body: impl AsRef<[u8]>) -> Vec<u8> {
    [format!("HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n").as_bytes(), body.as_ref()].concat()
}
fn says(status: u16, body: Value) -> Vec<u8> {
    answer(status, body.to_string())
}
fn bench(answers: Vec<Vec<u8>>) -> Bridge {
    Bridge::new(&canned(answers), "Bench", true, false, &Times::default()).unwrap()
}
fn no(status: u16, error: &str) -> Refused {
    Refused::new(status, error)
}
const SILENT: &str = "the radio bridge Bench does not answer";

#[test]
fn refusals_are_the_radios_own_and_carry_only_what_a_radio_may_add() {
    let radio = json!({ "device": "busy" });
    let b = bench(vec![
        says(400, json!({ "error": "bad", "message": "x" })), says(401, json!({ "error": "key" })), says(429, json!({ "error": "slow" })), says(500, json!({})),
        says(503, json!({ "error": "gone", "code": 200, "schema": "x", "radio": radio })), says(400, json!({ "error": ["no"], "radio": "text" })), says(429, json!({ "error": "x".repeat(5000) })),
    ]);
    let asked = || b.tune(&json!({}), "").unwrap_err();
    assert_eq!([asked(), asked(), asked(), asked()], [no(400, "bad"), no(401, "key"), no(429, "slow"), no(503, SILENT)]);
    assert_eq!(asked(), Refused { radio: Some(radio), ..no(503, "gone") });
    assert_eq!(asked(), no(400, SILENT));
    assert_eq!(asked().error.len(), ERROR_MAX);
}

#[test]
fn what_is_no_answer_is_a_silent_bridge() {
    let big = format!("[{}]", " ".repeat(ANSWER_MAX as usize));
    let moved = b"HTTP/1.1 302 X\r\nLocation: http://127.0.0.1:1/\r\nConnection: close\r\n\r\n{}".to_vec();
    let b = bench(vec![b"garbage\r\n\r\n".to_vec(), answer(200, "<html>"), says(200, json!([1])), answer(200, big), moved, says(500, json!({}))]);
    for i in 0..5 {
        assert_eq!(b.status(), Err(no(503, SILENT)), "answer {i}");
    }
    assert_eq!(b.stream(Kind::Audio).err(), Some(no(503, SILENT)));
    assert_eq!(b.tuning(), Err(no(503, SILENT)), "nobody listens any more");
}

#[test]
fn a_radio_says_whether_it_is_ready_and_gives_a_frame() {
    let b = bench(vec![says(503, json!({ "ok": false, "streaming": false })), says(200, json!({ "ok": true })), says(200, json!({ "schema": "frame/1" }))]);
    assert_eq!(b.ready(), Ok((false, json!({ "ok": false, "streaming": false }))));
    assert_eq!(b.ready(), Ok((true, json!({ "ok": true }))));
    assert_eq!(b.snapshot(), Ok(json!({ "schema": "frame/1" })));
}

#[test]
fn a_stream_passes_keepalives_and_drops_a_frame_cut_short() {
    let b = bench(vec![answer(200, ": keepalive\n\nevent: x\ndata: {\"a\": 1}\r\n\ndata: {\"a\""), answer(200, [7; 5])]);
    assert_eq!(b.stream(Kind::Frames).unwrap().collect::<Vec<_>>(), [None, Some(b"{\"a\": 1}".to_vec())]);
    assert_eq!(b.stream(Kind::Iq).unwrap().flatten().flatten().collect::<Vec<_>>(), [7; 5]);
}

#[test]
fn a_stream_comes_as_it_is_made_ends_when_it_falls_silent_and_its_reader_can_leave() {
    let s = TcpListener::bind("127.0.0.1:0").unwrap();
    let b = Bridge::new(&format!("http://{}", s.local_addr().unwrap()), "x", true, false, &Times { read: MS(300), ..Times::default() }).unwrap();
    let radio = spawn(move || {
        let mut left = Vec::new();
        for _ in 0..2 {
            let mut conn = s.accept().unwrap().0;
            assert!(conn.read(&mut [0; 4096]).unwrap() > 0);
            conn.write_all(&answer(200, "abcd")).unwrap(); // and nothing more, with the connection open
            left.push(conn.read(&mut [0; 9]).unwrap_or(0)); // 0 when the reader has left
        }
        left
    });
    let start = Instant::now();
    let mut stream = b.stream(Kind::Audio).unwrap();
    assert_eq!(stream.next(), Some(Some(b"abcd".to_vec())));
    assert!(start.elapsed() < MS(250), "at once");
    assert_eq!(stream.next(), None);
    drop(stream);
    assert!(start.elapsed() < MS(3000));
    b.stream(Kind::Audio).unwrap().next();
    assert_eq!(radio.join().unwrap(), [0, 0]);
}

#[test]
fn a_stream_says_whether_its_samples_are_numbered_and_a_piece_is_asked_for_again() {
    let block = Numbers::new(48_000, 7).block(b"left", 5);
    let as_numbered = |body: &[u8]| [format!("HTTP/1.1 200 X\r\nContent-Type: {MEDIA}\r\nConnection: close\r\n\r\n").as_bytes(), body].concat();
    let b = bench(vec![as_numbered(&block), as_numbered(&block), answer(200, "left"), as_numbered(&block), says(404, json!({ "error": "not found" }))]);
    for (kind, media) in [(Kind::Audio, MEDIA), (Kind::Iq, MEDIA), (Kind::Audio, "audio/L16; rate=48000; channels=2")] {
        assert_eq!(b.numbered(kind).unwrap().media(), media);
    }
    let piece = Piece { run: 7, first: 0, count: 1 };
    assert_eq!(b.again(piece), Ok(block));
    assert_eq!(b.again(piece), Err(no(503, SILENT)), "a radio from before that has none");
}

#[test]
fn only_an_address_is_a_bridge() {
    let new = |base: &str| Bridge::new(base, "x", true, false, &Times::default());
    for base in ["ftp://radio.example", "radio.example:8073", "http://radio.example/other", "http://radio.example/?x", "http://u@[::1]", "http://", ""] {
        assert_eq!(new(base).err(), Some(format!("a bridge is http://host:port, not {base}")));
    }
    for base in ["https://radio.example:8443/", "http://[::1]:8073", "http://radio.example"] {
        assert!(new(base).is_ok(), "{base}");
    }
    assert!(Gateway::new(&["radio.example"], Arc::default(), quick()).is_err());
}

#[test]
fn a_smooth_stream_is_asked_for_and_read_as_frames() {
    let s = TcpListener::bind("127.0.0.1:0").unwrap();
    let b = Bridge::new(&format!("http://{}", s.local_addr().unwrap()), "x", true, false, &Times::default()).unwrap();
    let radio = spawn(move || {
        let (mut conn, mut asked) = (s.accept().unwrap().0, [0; 4096]);
        let n = conn.read(&mut asked).unwrap();
        conn.write_all(&answer(200, "data: {\"between\":true}\n\n")).unwrap();
        String::from_utf8_lossy(&asked[..n]).lines().next().unwrap().to_owned()
    });
    assert_eq!(b.stream(Kind::Smooth).unwrap().collect::<Vec<_>>(), [Some(b"{\"between\":true}".to_vec())]);
    assert_eq!(radio.join().unwrap(), "GET /api/stream?smooth=1 HTTP/1.1");
}

/// A machine of the network with an HTTP server that says it is `about`, and keeps what it was asked.
struct Machine {
    about: Arc<Mutex<Value>>,
    asked: Arc<Mutex<Vec<String>>>,
    port: u16,
    server: Arc<Server>,
}
impl Machine {
    fn new(about: Value, wait: u64) -> Self {
        let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
        let (about, asked) = (Arc::new(Mutex::new(about)), Arc::<Mutex<Vec<String>>>::default());
        let (s, says, kept) = (server.clone(), about.clone(), asked.clone());
        spawn(move || s.serve(&[], move |r| {
            kept.lock().unwrap().push(format!("{} {} {}", r.method, r.path, r.header("authorization")).trim_end().to_owned());
            r.body(1 << 16).unwrap();
            sleep(MS(wait));
            let said = if r.path == "/api/bridges" { json!({ "bridges": [*says.lock().unwrap()] }) } else { json!({ "ok": true }) };
            (200, Some(said.to_string()))
        }));
        Self { about, asked, port: server.addr().port(), server }
    }
    fn base(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }
    fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }
}
impl Drop for Machine {
    fn drop(&mut self) {
        self.server.stop();
    }
}
fn hear(table: &Table, machine: &Machine, about: Option<Value>) {
    let said = about.unwrap_or_else(|| machine.about.lock().unwrap().clone());
    assert!(table.hear(&beacon(&said, machine.port).unwrap(), Ipv4Addr::LOCALHOST.into(), Instant::now()));
}
fn listed(g: &Gateway) -> Vec<(String, String, bool)> {
    g.bridges().iter().map(|b| (b["id"].as_str().unwrap().into(), b["name"].as_str().unwrap().into(), b["online"] == true)).collect()
}
fn entry(id: &str, name: &str, online: bool) -> (String, String, bool) {
    (id.into(), name.into(), online)
}

#[test]
fn a_token_never_goes_to_a_bridge_that_was_only_heard() {
    let guarded = with(about("guarded"), "tune_needs_token", json!(true));
    let (open, trap, named) = (Machine::new(about("open"), 0), Machine::new(with(guarded.clone(), "name", json!("Trap")), 0), Machine::new(with(guarded, "id", json!("named")), 0));
    let table = Arc::new(Table::default());
    hear(&table, &open, None);
    hear(&table, &trap, None);
    let g = Gateway::new(&[&named.base()], table, quick()).unwrap();
    until("three", || g.bridges().iter().filter(|b| b["online"] == true).count() == 3);
    let lna = json!({ "lna": 8 });
    assert_eq!(g.find("open").unwrap().tune(&lna, "Bearer secret"), Ok(json!({ "ok": true })));
    assert!(open.asked().contains(&"POST /api/tune".into()));
    let refused = g.find("guarded").unwrap().tune(&lna, "Bearer secret").unwrap_err();
    assert_eq!((refused.status, refused.error.starts_with("tuning Trap needs a token, and a token goes only to a bridge of this server's configuration")), (401, true));
    assert!(trap.asked().iter().all(|a| a == "GET /api/bridges"), "refused before anything left");
    g.find("configured-1").unwrap().tune(&lna, "Bearer secret").unwrap();
    assert!(named.asked().contains(&"POST /api/tune Bearer secret".into()));
    assert!(![open.asked(), trap.asked()].concat().iter().any(|a| a.contains("secret")));
}

#[test]
fn a_radio_at_work_says_so_through_the_gateway() {
    let s = TcpListener::bind("127.0.0.1:0").unwrap();
    let b = Bridge::new(&format!("http://{}", s.local_addr().unwrap()), "x", true, false, &Times::default()).unwrap();
    spawn(move || {
        let mut conn = s.accept().unwrap().0;
        assert!(conn.read(&mut [0; 4096]).unwrap() > 0);
        conn.write_all(&answer(409, r#"{"job":"watch","error":"this radio works for its job watch: take it over first, with take"}"#)).unwrap();
    });
    let no = b.tune(&json!({ "freq": 1 }), "").unwrap_err();
    assert_eq!((no.status, no.error.as_str()), (409, "this radio works for its job watch: take it over first, with take"));
}

#[test]
fn a_heard_bridge_never_becomes_the_default_of_a_configured_one() {
    let (heard, table) = (Machine::new(about("eager"), 0), Arc::new(Table::default()));
    hear(&table, &heard, None);
    let g = Gateway::new(&[AWAY], table, quick()).unwrap(); // configured, and away
    until("both", || g.bridges().len() == 2);
    assert_eq!(listed(&g), [entry("configured-1", "bridge 1", false), entry("eager", "Bench", true)]);
    assert_eq!(g.find("").unwrap().status(), Err(no(503, "the radio bridge 1 does not answer")));
    assert!(heard.asked().iter().all(|a| a == "GET /api/bridges"));
}

#[test]
fn nothing_is_listed_before_the_machine_answers_as_that_bridge() {
    let (other, table) = (Machine::new(about("another"), 0), Arc::new(Table::default()));
    for n in 0..20 { // many claims of one forged source
        hear(&table, &other, Some(about(&format!("claim-{n}"))));
    }
    let real = Machine::new(with(about("b1"), "name", json!("As it says itself")), 0);
    hear(&table, &real, Some(with(about("b1"), "name", json!("As the beacon says"))));
    let g = Gateway::new(&[], table, Times { prove_gap: MS(50), ..quick() }).unwrap();
    assert_eq!(g.find("").unwrap_err(), no(503, "no radio bridge is known yet"));
    until("listed", || !g.bridges().is_empty());
    until("asked", || !other.asked().is_empty());
    sleep(MS(300));
    assert_eq!(listed(&g), [entry("b1", "As it says itself", true)]);
    assert_eq!(g.find("claim-3").unwrap_err(), no(503, "no radio bridge claim-3 is known here"));
    assert_eq!(other.asked(), ["GET /api/bridges"], "one question for all of them");
}

#[test]
fn a_bridge_that_stops_answering_leaves_the_list_though_its_beacons_go_on() {
    let (real, table) = (Machine::new(about("b1"), 0), Arc::new(Table::default()));
    hear(&table, &real, None);
    let g = Gateway::new(&[], table.clone(), Times { prove_every: MS(100), ..quick() }).unwrap();
    until("listed", || !g.bridges().is_empty());
    *real.about.lock().unwrap() = about("someone-else");
    until("gone", || g.bridges().is_empty());
    assert_eq!(table.bridges(Instant::now()).len(), 1);
    *real.about.lock().unwrap() = about("b1");
    until("listed again", || !g.bridges().is_empty());
}

#[test]
fn an_old_answer_proves_nothing() {
    let (real, table) = (Machine::new(about("b1"), 0), Arc::new(Table::default()));
    hear(&table, &real, None);
    let g = Gateway::new(&[], table, Times { proof: MS(300), ..quick() }).unwrap();
    until("listed", || !g.bridges().is_empty());
    until("asked anew once the answer is too old", || real.asked().len() > 1);
}

#[test]
fn the_questions_are_bounded_in_number_rate_and_time() {
    let (slow, table): (Vec<_>, _) = ((0..5).map(|n| Machine::new(about(&format!("slow-{n}")), 1500)).collect(), Arc::new(Table::default()));
    for m in &slow {
        hear(&table, m, None);
    }
    let _g = Gateway::new(&[], table, Times { prove_gap: MS(20), prove_max: 2, about: MS(400), ..quick() }).unwrap();
    sleep(MS(300));
    assert_eq!(slow.iter().map(|m| m.asked().len()).sum::<usize>(), 2, "the others wait for those two");
    until("all", || slow.iter().all(|m| !m.asked().is_empty())); // cut off after 0.4 s, not after their 1.5 s
    assert_eq!(slow.iter().map(|m| m.asked().len()).collect::<Vec<_>>(), [1; 5]);
}

#[test]
fn an_answer_that_drips_is_cut_off() {
    let s = TcpListener::bind("127.0.0.1:0").unwrap();
    let b = Bridge::new(&format!("http://{}", s.local_addr().unwrap()), "x", true, false, &Times { about: MS(300), ..Times::default() }).unwrap();
    spawn(move || {
        let mut conn = s.accept().unwrap().0;
        conn.write_all(b"HTTP/1.1 200 OK\r\n\r\n").unwrap();
        while conn.write_all(b" ").is_ok() { // each byte well within the wait for one read
            sleep(MS(50));
        }
    });
    let began = Instant::now();
    assert_eq!(b.about(), Err("the radio bridge x does not answer".into()));
    assert!(began.elapsed() < MS(2000));
}

#[test]
fn a_piece_asked_for_again_has_its_time_however_slowly_it_drips() {
    let s = TcpListener::bind("127.0.0.1:0").unwrap();
    let b = Bridge::new(&format!("http://{}", s.local_addr().unwrap()), "x", true, false, &Times { again: MS(300), ..Times::default() }).unwrap();
    let cut = spawn(move || {
        let mut conn = s.accept().unwrap().0;
        conn.write_all(b"HTTP/1.1 200 OK\r\n\r\n").unwrap();
        for _ in 0..200 {
            if conn.write_all(b" ").is_err() { return true; }
            sleep(MS(50));
        }
        false
    });
    let began = Instant::now();
    assert_eq!(b.again(Piece { run: 7, first: 0, count: 960 }), Err(no(503, "the radio bridge x does not answer")));
    assert!(began.elapsed() < MS(2000));
    assert!(cut.join().unwrap(), "and the bridge is told that nobody waits");
}

#[test]
fn a_bridge_configured_and_heard_is_one_and_a_newer_frame_is_said() {
    let (real, table) = (Machine::new(about("b1"), 0), Arc::new(Table::default()));
    let newer = Machine::new(with(with(about("b2"), "frame", json!("frame/2")), "name", json!("Newer")), 0);
    let twin = Machine::new(about("configured-1"), 0); // it takes the name of another's entry
    for m in [&real, &newer, &twin] {
        hear(&table, m, None);
    }
    let g = Gateway::new(&[AWAY, &real.base()], table, quick()).unwrap();
    until("asked", || g.bridges().len() == 3 && g.bridges()[0]["online"] == true && !twin.asked().is_empty());
    sleep(MS(100));
    assert_eq!(listed(&g), [entry("configured-2", "Bench", true), entry("configured-1", "bridge 1", false), entry("b2", "Newer", true)]);
    let seen: Vec<_> = g.bridges().iter().map(|b| (b["source"].clone(), b["last_seen_s"].is_null())).collect();
    assert_eq!(seen, [(json!("config"), false), (json!("config"), true), (json!("beacon"), false)]);
    assert_eq!(g.find("").unwrap().name, "Bench");
    assert_eq!(g.find("b2").unwrap_err(), no(503, "the radio bridge Newer sends frame/2, and this server reads frame/1"));
}

#[test]
fn a_server_that_is_no_bridge_is_refused_and_a_configured_one_is_asked_again() {
    let own = with(about("b1"), "source", json!("self"));
    for said in [json!({}), json!({ "bridges": [own, own] }), json!({ "bridges": [5] }), json!({ "bridges": [with(own.clone(), "name", json!("a\nb"))] })] {
        assert!(bench(vec![says(200, said.clone())]).about().is_err(), "{said}");
    }
    assert_eq!(bench(vec![says(200, json!({ "bridges": [own] }))]).about(), Ok(about("b1")), "nothing but what a beacon says");
    let base = canned(vec![says(200, json!({})), says(200, json!({ "bridges": [own] }))]);
    let g = Gateway::new(&[&base], Arc::default(), Times { ask: MS(20), ..quick() }).unwrap();
    until("asked again", || !g.bridges()[0]["last_seen_s"].is_null());
}
