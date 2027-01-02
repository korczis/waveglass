//! The radio's side of a connection from anywhere, against a radio made of plain sockets, the real
//! rendezvous and a WebRTC peer in the page's place. test/remote.cjs holds it to a browser.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;
mod volts;

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::thread::{sleep, spawn};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use spectrum_core::sound::{split, Head, MEDIA};
use tokio::runtime::Runtime;
use tokio::sync::watch;
use tokio::time::timeout;
use waveglass::guests::{now, Guests};
use waveglass::http::{digest, Server};
use waveglass::remote::{enough, older, without_names, ports, proof, public, Reception, Settings, Times, BLOCK, RELAY_TTL_S, unpowered};
use waveglass::rendezvous::{self, Desk};
use webrtc::data_channel::{DataChannel, DataChannelEvent};
use webrtc::peer_connection::{
    PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler, RTCIceGatheringState, RTCSessionDescription,
};

mod http;
use http::{ask, until, MS};

const SECRET: &str = "ssssssssssssssssssssssssssssssssssssssss";
const KEY: &str = "correct horse battery";
const LONG: Duration = Duration::from_secs(10);

/// A radio with the HTTP API of a bridge, and what it was asked.
struct Radio {
    at: String,
    asked: Arc<Mutex<Vec<String>>>,
    /// It answers; else it hangs up.
    on: Arc<AtomicBool>,
    /// It numbers its sound, and there is none: every now and then it says so.
    still: Arc<AtomicBool>,
    /// What it calls numbered sound is none.
    wild: Arc<AtomicBool>,
    /// It numbers its sound and has a second of it for whoever asks.
    full: Arc<AtomicBool>,
}
impl Radio {
    fn new() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let radio = Self { at: format!("http://{}", listener.local_addr().unwrap()), asked: Arc::default(), on: Arc::new(AtomicBool::new(true)), still: Arc::default(), wild: Arc::default(), full: Arc::default() };
        let (asked, on, still, wild, full) = (radio.asked.clone(), radio.on.clone(), radio.still.clone(), radio.wild.clone(), radio.full.clone());
        spawn(move || for stream in listener.incoming() {
            let (asked, on, still, wild, full) = (asked.clone(), on.clone(), still.clone(), wild.clone(), full.clone());
            spawn(move || one(stream.unwrap(), &asked, &on, still.load(SeqCst), wild.load(SeqCst), full.load(SeqCst)));
        });
        radio
    }
    fn asked(&self) -> String {
        self.asked.lock().unwrap().join("\n")
    }
}
fn one(mut to: TcpStream, asked: &Mutex<Vec<String>>, on: &AtomicBool, still: bool, wild: bool, full: bool) {
    let mut from = BufReader::new(to.try_clone().unwrap());
    let (mut head, mut length) = (String::new(), 0);
    while from.read_line(&mut head).unwrap() > 2 {
        if let Some(n) = head.lines().last().unwrap().to_lowercase().strip_prefix("content-length: ") {
            length = n.parse().unwrap();
        }
    }
    let mut body = vec![0; length];
    from.read_exact(&mut body).unwrap();
    if !on.load(SeqCst) {
        return;
    }
    let path = head.split(' ').nth(1).unwrap().to_owned();
    let token = head.lines().find(|l| l.to_lowercase().starts_with("authorization")).unwrap_or("").to_owned();
    asked.lock().unwrap().push(format!("{path} {token} {}", String::from_utf8_lossy(&body)));
    let media = if still || wild || full { MEDIA } else { "text/plain" };
    let _ = to.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: {media}\r\nConnection: close\r\n\r\n").as_bytes());
    let sound = |first, count: u32| Head { run: 9, count, first, at: 1 }.with(&vec![1; count as usize * 4]);
    if path.starts_with("/api/audio/again") {
        let _ = to.write_all(&[sound(0, 48_000), sound(48_000, 0)].concat());
        return;
    }
    let said = match path.as_str() {
        "/api/bridges" => json!({ "bridges": [{ "id": "b1", "name": "Bench", "driver": "sim", "device": "Simulated radio", "simulated": true,
            "frame": "frame/1", "tune_needs_token": false }] }),
        "/api/status" => json!({ "name": "waveglass", "driver": "sim", "job": { "kind": "watch", "state": "running" }, "now": 1_766_700_000.5, "host": "private-host", "kernel": "k", "params": { "freq": 98_000_000, "switches": { "amp": false, "volts": false, "mast": true } },
            "devices": [{ "driver": "sim", "label": "Simulated radio", "serial": "0001" }], "services": { "x": "active" },
            "limits": { "freq": [1_000_000, 6_000_000_000_u64], "switches": [{ "id": "amp", "label": "Amplifier", "powers_antenna": false },
                { "id": "volts", "label": "Bias tee", "powers_antenna": true }, { "id": "mast", "label": "Mast supply", "powers_antenna": true },
                { "id": "lna", "label": "Mast preamplifier", "powers_antenna": true }],
                "params": [{ "key": "taper", "name": "Taper", "powers": false }, { "key": "feed", "name": "Feed" }], "iq_rate": [1], "modes": { "wfm": {}, "am": {}, "usb": {} } } }),
        "/api/params" => json!({ "freq": 98_000_000 }),
        "/api/plan" => json!({ "configuration": 7 }),
        "/api/readings?limit=100" => json!({ "schema": "waveglass-readings/1", "readings": [] }),
        "/api/tune" => json!({ "listen": 99_100_000 }),
        _ => {
            let mut n = 0_u8;
            while on.load(SeqCst) { // frames and a word of silence, or sound in pieces of no whole block
                n = n.wrapping_add(1);
                let part = if full { sound(u64::from(n) * 960, 960) } else if wild { vec![255; 5000] } else if still { Head::default().bytes().to_vec() } else if path == "/api/stream" { format!(": keepalive\n\ndata: {{\"schema\":\"frame/1\",\"n\":{n}}}\n\n").into_bytes() } else { vec![n; 5000] };
                if to.write_all(&part).is_err() {
                    return asked.lock().unwrap().push(format!("{path} left"));
                }
                sleep(MS(5));
            }
            return;
        }
    };
    let _ = to.write_all(said.to_string().as_bytes());
}

/// A rendezvous in this process.
struct Place(Arc<Server>, String);
impl Drop for Place {
    fn drop(&mut self) {
        self.0.stop();
    }
}
fn place() -> Place {
    let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
    let times = rendezvous::Times { wait: MS(200), answer: LONG, seen: MS(60_000), minute: MS(1) };
    let (s, desk) = (server.clone(), Arc::new(Desk::new(&format!("attic:{}", digest(SECRET)), times).unwrap()));
    spawn(move || rendezvous::serve(&s, desk));
    let base = format!("http://{}", server.addr());
    Place(server, base)
}
impl Place {
    fn radios(&self) -> Vec<Value> {
        ask("GET", &format!("{}/radios?private=1", self.1), "", "").2["radios"].as_array().unwrap().clone()
    }
    fn call(&self, offer: &Value) -> (u16, Value) {
        let (status, _, said) = ask("POST", &format!("{}/radios/attic/call", self.1), &offer.to_string(), "");
        (status, said)
    }
}

fn settings(radio: &Radio, at: &Place) -> Settings {
    Settings { radio: radio.at.clone(), rendezvous: at.1.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(),
        secret: SECRET.into(), key: KEY.into(), ..Settings::default() }
}
fn quick() -> Times {
    Times { retry: (MS(10), MS(40)), ..Times::default() }
}
/// The radio's side, waiting at the rendezvous.
fn remote(at: &Place, s: &Settings, times: Times) {
    let reception = Reception::new(s, times).unwrap();
    spawn(move || reception.run());
    until("the radio is there", || !at.radios().is_empty());
}

struct Gathered(watch::Sender<bool>);
#[async_trait::async_trait]
impl PeerConnectionEventHandler for Gathered {
    async fn on_ice_gathering_state_change(&self, state: RTCIceGatheringState) {
        self.0.send_replace(state == RTCIceGatheringState::Complete);
    }
}
/// The page's end: its channel of questions and the streams it opens.
struct Page {
    on: Runtime,
    pc: Box<dyn PeerConnection>,
    api: Arc<dyn DataChannel>,
    offer: String,
    n: u32,
}
impl Page {
    fn new() -> Self {
        let on = Runtime::new().unwrap();
        let (pc, api, offer) = on.block_on(async {
            let (tell, mut all) = watch::channel(false);
            let pc = PeerConnectionBuilder::new().with_handler(Arc::new(Gathered(tell))).with_udp_addrs(vec!["0.0.0.0:0"]).build().await.unwrap();
            let api = pc.create_data_channel("api", None).await.unwrap();
            pc.set_local_description(pc.create_offer(None).await.unwrap()).await.unwrap();
            timeout(LONG, all.wait_for(|all| *all)).await.unwrap().unwrap();
            let offer = pc.local_description().await.unwrap().sdp;
            (Box::new(pc) as Box<dyn PeerConnection>, api, offer)
        });
        Self { on, pc, api, offer, n: 0 }
    }
    fn asks(&self, key: &str) -> Value {
        if key.is_empty() { json!({ "sdp": self.offer }) } else { json!({ "sdp": self.offer, "proof": proof(key, "page", &self.offer) }) }
    }
    fn takes(&self, answer: &str) {
        self.on.block_on(async {
            self.pc.set_remote_description(RTCSessionDescription::answer(answer.into()).unwrap()).await.unwrap();
            while !matches!(timeout(LONG, self.api.poll()).await.expect("it opens"), Some(DataChannelEvent::OnOpen)) {}
        });
    }
    /// A page connected to the radio at `at`, and what it was answered.
    fn at(at: &Place, key: &str) -> (Self, Value) {
        let page = Self::new();
        let (status, said) = at.call(&page.asks(key));
        assert_eq!(status, 200, "{said}");
        page.takes(said["sdp"].as_str().unwrap());
        (page, said)
    }
    fn send(&self, text: &str) -> Value {
        self.on.block_on(async {
            self.api.send_text(text).await.unwrap();
            loop {
                if let Some(DataChannelEvent::OnMessage(said)) = timeout(LONG, self.api.poll()).await.expect("an answer") {
                    return serde_json::from_slice(&said.data).unwrap();
                }
            }
        })
    }
    fn ask(&mut self, what: &str, update: Value) -> Value {
        self.n += 1;
        let said = self.send(&json!({ "n": self.n, "do": what, "update": update }).to_string());
        assert_eq!(said["n"], self.n);
        said
    }
    fn opens(&self, label: &str) -> Arc<dyn DataChannel> {
        self.on.block_on(self.pc.create_data_channel(label, None)).unwrap()
    }
    /// So many messages of a stream, whether each is text.
    fn hears(&self, from: &dyn DataChannel, count: usize) -> Vec<(bool, Vec<u8>)> {
        let mut got = Vec::new();
        while got.len() < count {
            if let Some(DataChannelEvent::OnMessage(m)) = self.on.block_on(async { timeout(LONG, from.poll()).await }).expect("a message") {
                got.push((m.is_string, m.data.to_vec()));
            }
        }
        got
    }
    fn ends(&self, of: &dyn DataChannel) {
        self.on.block_on(async {
            while !matches!(timeout(LONG, of.poll()).await.expect("it ends"), None | Some(DataChannelEvent::OnClose)) {}
        });
    }
    fn leaves(self) {
        self.on.block_on(self.pc.close()).unwrap();
    }
}
/// The first answer to a call that is not about the room: a page that left is noticed a moment later.
fn once_there_is_room(at: &Place, offer: &Value) -> Value {
    let end = Instant::now() + LONG;
    loop {
        let said = at.call(offer).1;
        if !said["error"].as_str().unwrap_or("").contains("as many listeners") {
            return said;
        }
        assert!(Instant::now() < end, "its place is never free");
        sleep(MS(50));
    }
}

#[test]
fn a_private_radio_is_shown_the_key_to_listen_and_the_token_to_tune() {
    for key in ["", "a key to listen"] {
        let (radio, at) = (Radio::new(), place());
        remote(&at, &Settings { token: "hush".into(), listen_key: key.into(), ..settings(&radio, &at) }, quick());
        let (mut page, _) = Page::at(&at, KEY);
        assert_eq!(page.ask("tuning", Value::Null)["ok"]["freq"], 98_000_000);
        assert_eq!(page.ask("tune", json!({ "listen": 99_100_000 }))["ok"]["listen"], 99_100_000);
        let asked = radio.asked().to_lowercase();
        let shown = |path: &str| asked.lines().filter(|l| l.starts_with(path)).map(|l| l.split_once(' ').unwrap().1.trim().to_owned()).collect::<Vec<_>>();
        let bearer = if key.is_empty() { String::new() } else { format!("authorization: bearer {key}") };
        for path in ["/api/status", "/api/params"] {
            assert!(!shown(path).is_empty() && shown(path).iter().all(|s| *s == bearer), "{asked}");
        }
        assert!(shown("/api/tune").iter().all(|s| s.starts_with("authorization: bearer hush ")), "{asked}");
        // everybody at the rendezvous reads what it says of itself: a private one its id alone, and the rest to who was let in
        let (known, told) = (at.radios(), page.ask("hello", Value::Null)["ok"]["radio"].clone());
        assert_eq!(told["driver"], "sim");
        if key.is_empty() { assert_eq!(known, [told]); } else { assert_eq!(known, [json!({ "schema": "waveglass-remote-radio/1", "id": "attic", "name": "attic", "listen": told["listen"], "tune": "key" })]); }
    }
}

#[test]
fn everybody_sees_and_hears_and_only_the_key_tunes() {
    let (radio, at) = (Radio::new(), place());
    remote(&at, &Settings { token: "hush".into(), ..settings(&radio, &at) }, quick());
    let known = at.radios();
    assert_eq!((&known[0]["name"], &known[0]["covers"], &known[0]["modes"]), (&json!("Simulated radio"), &json!([1.0, 6000.0]), &json!(["wfm", "am", "usb"])));

    let (mut page, said) = Page::at(&at, "");
    let sdp = said["sdp"].as_str().unwrap();
    assert!(!sdp.contains("typ host") && said["proof"] == "", "{sdp} {}", said["proof"]);
    let hello = page.ask("hello", Value::Null);
    assert_eq!(hello["ok"]["key"], Value::Null, "it brought none");
    assert_eq!((&hello["ok"]["tune"], &hello["ok"]["radio"]), (&json!(false), &known[0]));
    let status = page.ask("status", Value::Null)["ok"].clone();
    for private in ["private-host", "kernel", "serial", "0001", "iq_rate", "active"] {
        assert!(!status.to_string().contains(private), "{private} stays at home");
    }
    assert_eq!((&status["job"]["state"], &status["now"]), (&json!("running"), &json!(1_766_700_000.5)), "whoever sees the radio sees what it is for, and by which clock");
    assert_eq!((&status["devices"][0]["label"], &status["station"]), (&json!("Simulated radio"), &json!("Simulated radio")));
    assert_eq!(page.ask("tuning", Value::Null)["ok"]["freq"], 98_000_000);
    assert_eq!(page.ask("tune", json!({ "freq": 1 })), json!({ "n": 4, "error": "tuning this radio needs its key", "code": 401 }));
    assert_eq!(page.ask("readings", Value::Null)["ok"]["schema"], "waveglass-readings/1", "a guest without a key reads them");
    let frames = page.opens("frames");
    let (text, frame) = page.hears(&*frames, 3).remove(2);
    assert!(text && serde_json::from_slice::<Value>(&frame).unwrap()["schema"] == "frame/1");
    let again = page.opens("frames");
    page.ends(&*again); // one of each

    let (mut owner, said) = Page::at(&at, KEY);
    let sdp = said["sdp"].as_str().unwrap();
    assert!(sdp.contains("typ host") && said["proof"] == proof(KEY, "radio", sdp), "the radio proves the key too");
    assert_eq!(owner.ask("tune", json!({ "listen": 99_100_000 }))["ok"]["listen"], 99_100_000);
    assert!(radio.asked().to_lowercase().contains("/api/tune authorization: bearer hush {\"listen\":99100000}"));
    // whoever takes a radio over from far away is said to be far away, whatever they say of themselves
    owner.ask("tune", json!({ "listen": 99_100_000, "take": "page" }));
    assert!(radio.asked().contains("\"take\":\"remote\"") && !radio.asked().contains("\"take\":\"page\""), "{}", radio.asked());
    assert_eq!(owner.ask("plan", Value::Null)["ok"]["configuration"], 7, "what runs, and what would");
    assert_eq!(owner.ask("tune", json!(3))["error"], "a tune carries what to change");
    assert_eq!(owner.ask("dance", Value::Null)["code"], 400);
    assert_eq!(owner.send("no question"), json!({ "n": null, "error": "a question is a JSON object with n and do", "code": 400 }));
    let sound = owner.opens("audio");
    assert!(owner.hears(&*sound, 25).iter().all(|(text, block)| !text && block.len() == BLOCK));
    owner.on.block_on(sound.close()).unwrap();
    // a radio without numbers: they are given on the way, of run 0, and nothing of it can be had again
    let sound = owner.opens("sound");
    let heads: Vec<_> = owner.hears(&*sound, 25).iter().map(|(text, block)| { assert!(!text); split(block).expect("numbered").0 }).collect();
    assert!(heads[0].first == 0 && heads.iter().all(|h| (h.run, h.count as usize * 4) == (0, BLOCK)), "{heads:?}");
    let again = owner.opens("again");
    owner.on.block_on(async {
        while !matches!(timeout(LONG, again.poll()).await.expect("it opens"), Some(DataChannelEvent::OnOpen)) {}
        again.send_text("no question").await.unwrap();
        again.send_text(r#"{"n":5,"run":0,"first":960,"count":960}"#).await.unwrap();
    });
    let (text, end) = owner.hears(&*again, 1).remove(0);
    assert_eq!((text, serde_json::from_slice::<Value>(&end).unwrap()), (true, json!({ "n": 5, "now": { "run": 0, "first": 0, "at": 0 } })), "there is no more");
    assert!(owner.ask("hello", Value::Null)["ok"]["sound"] == 1 && !radio.asked().contains("/again"));
    owner.on.block_on(sound.close()).unwrap();
    // and while a radio says nothing, a guest who left is noticed all the same: the radio would be held for them for ever
    radio.still.store(true, SeqCst);
    let left = || radio.asked().matches("/api/audio?numbered=1 left").count();
    until("the radio is told that nobody listens", || left() == 1);
    let still = owner.opens("sound");
    until("the still radio is heard", || radio.asked().matches("/api/audio?numbered=1 ").count() >= 3);
    owner.on.block_on(still.close()).unwrap();
    until("the guest is gone", || left() == 2);
    radio.still.store(false, SeqCst);
    // what is no numbered sound ends the channel, and nothing of it is gathered: the page opens another
    radio.wild.store(true, SeqCst);
    let wild = owner.opens("sound");
    owner.ends(&*wild);
    until("nobody listens to it", || left() == 3);
    radio.wild.store(false, SeqCst);
    let secrets = owner.opens("secrets");
    owner.ends(&*secrets); // no other stream is given
    until("the radio is told that nobody listens", || radio.asked().contains("/api/audio left") && radio.asked().contains("/api/audio?numbered=1 left"));
}

#[test]
fn an_answer_the_page_does_not_take_holds_nothing_up() {
    for (reply, ends) in [(LONG, false), (Duration::ZERO, true)] {
        let (radio, at) = (Radio::new(), place());
        radio.full.store(true, SeqCst);
        remote(&at, &settings(&radio, &at), Times { reply, ..quick() });
        let (page, _) = Page::at(&at, KEY);
        let sound = page.opens("sound");
        page.hears(&*sound, 1);
        let again = page.opens("again");
        page.on.block_on(async {
            while !matches!(timeout(LONG, again.poll()).await.expect("it opens"), Some(DataChannelEvent::OnOpen)) {}
            // six seconds of sound in one go: more than what may wait for the line
            for n in 0..6 { again.send_text(&json!({ "n": n, "run": 9, "first": 0, "count": 48_000 }).to_string()).await.unwrap(); }
        });
        if ends {
            page.ends(&*again);
            continue;
        }
        let all = page.hears(&*again, 6 * (48_000 * 4 / BLOCK + 1));
        assert_eq!(all.iter().filter(|(text, _)| *text).count(), 6, "each answer is whole, and its end says whose it is");
        assert_eq!(all.iter().filter_map(|(text, b)| (!text).then(|| split(b).unwrap().0.count)).sum::<u32>(), 6 * 48_000);
    }
}

#[test]
fn an_answer_to_a_question_has_its_time_as_the_pieces_of_sound_have() {
    for (reply, ends) in [(LONG, false), (Duration::ZERO, true)] {
        let (radio, at) = (Radio::new(), place());
        remote(&at, &settings(&radio, &at), Times { reply, ..quick() });
        let (page, _) = Page::at(&at, KEY);
        // what a question is called comes back with its answer: together more than what may wait for the line
        let name = "n".repeat(50_000);
        page.on.block_on(async {
            for _ in 0..200 { let _ = page.api.send_text(&json!({ "n": name, "do": "hello" }).to_string()).await; }
        });
        if ends {
            page.ends(&*page.api);
            continue;
        }
        let all = page.hears(&*page.api, 200);
        assert!(all.iter().all(|(_, said)| serde_json::from_slice::<Value>(said).unwrap()["n"] == name.as_str()), "each answer is whole");
    }
}

#[test]
fn a_radio_for_the_key_alone_refuses_the_others_and_gives_a_place_back() {
    let (radio, at) = (Radio::new(), place());
    remote(&at, &Settings { listen: "key".into(), callers: "1".into(), name: "By the sea".into(), ..settings(&radio, &at) }, quick());
    let page = Page::new();
    for key in ["", "another key altogether"] {
        assert_eq!(at.call(&page.asks(key)), (401, json!({ "error": "this radio needs its key" })));
    }
    assert_eq!(at.call(&json!({ "sdp": "v=0" })).1["error"], "that offer names no certificate");
    let (mut first, _) = Page::at(&at, KEY);
    assert_eq!(first.ask("hello", Value::Null)["ok"]["radio"]["name"], "By the sea");
    let (_second, _) = Page::at(&at, KEY); // the place kept for the key, and the one for anybody
    assert_eq!(at.call(&page.asks(KEY)), (429, json!({ "error": "as many listeners as this radio takes: try again later" })));
    first.leaves();
    let bad = "v=0\r\na=fingerprint:sha-256 AA:BB\r\nm=nothing\r\n";
    assert_eq!(once_there_is_room(&at, &json!({ "sdp": bad, "proof": proof(KEY, "page", bad) }))["error"], "that offer cannot be answered");
    let (mut next, _) = Page::at(&at, KEY);
    assert_eq!(next.ask("hello", Value::Null)["ok"]["tune"], true);
}

#[test]
fn strangers_cannot_take_the_last_place_from_who_holds_the_key() {
    let (radio, at) = (Radio::new(), place());
    remote(&at, &Settings { callers: "1".into(), ..settings(&radio, &at) }, quick());
    let (mut stranger, _) = Page::at(&at, "");
    assert_eq!(at.call(&Page::new().asks("")).0, 429);
    let (mut owner, _) = Page::at(&at, KEY);
    assert_eq!(owner.ask("hello", Value::Null)["ok"]["tune"], true);
    assert_eq!(stranger.ask("hello", Value::Null)["ok"]["tune"], false);
}

#[test]
fn nobody_who_never_comes_is_waited_for() {
    let (radio, at) = (Radio::new(), place());
    remote(&at, &Settings { callers: "1".into(), ..settings(&radio, &at) }, Times { connect: MS(300), ..quick() });
    let page = Page::new();
    assert_eq!(at.call(&page.asks("")).0, 200); // and it does not take the answer
    let bad = json!({ "sdp": "v=0\r\na=fingerprint:sha-256 AA:BB\r\nm=nothing\r\n" });
    assert_eq!(at.call(&bad).0, 429, "the place is taken while it may still come");
    assert_eq!(once_there_is_room(&at, &bad)["error"], "that offer cannot be answered");
}

/// A rendezvous that has a caller for every question and takes no answer; it keeps what it was told.
fn deaf(offer: &str) -> (String, Arc<Mutex<Vec<Value>>>) {
    let (door, told) = (TcpListener::bind("127.0.0.1:0").unwrap(), Arc::new(Mutex::new(Vec::new())));
    let (base, keeps) = (format!("http://{}", door.local_addr().unwrap()), told.clone());
    let call = json!({ "call": "c", "sdp": offer }).to_string();
    spawn(move || for to in door.incoming() {
        let mut to = BufReader::new(to.unwrap());
        let (mut first, mut long) = (String::new(), 0);
        to.read_line(&mut first).unwrap();
        for line in to.by_ref().lines().map_while(Result::ok).take_while(|l| !l.is_empty()) {
            if let Some(n) = line.to_lowercase().strip_prefix("content-length:") {
                long = n.trim().parse().unwrap();
            }
        }
        let mut body = vec![0; long];
        to.read_exact(&mut body).unwrap();
        let answer = first.contains("/answer ");
        if answer {
            keeps.lock().unwrap().push(serde_json::from_slice(&body).unwrap());
        } else {
            sleep(MS(50));
        }
        let (status, said) = if answer { (502, "") } else { (200, call.as_str()) };
        write!(to.get_mut(), "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{said}", said.len()).unwrap();
    });
    (base, told)
}
#[test]
fn an_answer_the_rendezvous_does_not_take_gives_the_place_back_at_once() {
    let (radio, at) = (Radio::new(), place());
    let (base, told) = deaf(&Page::new().offer);
    let s = Settings { callers: "1".into(), rendezvous: base, ..settings(&radio, &at) };
    // nobody can come on an answer that reached nobody, so the hour in which one might is not waited for
    let reception = Reception::new(&s, Times { connect: MS(3_600_000), ..quick() }).unwrap();
    spawn(move || reception.run());
    until("two callers in turn had the one place", || told.lock().unwrap().iter().filter(|t| t["sdp"].is_string()).count() > 1);
}

#[test]
fn a_radio_that_stops_ends_the_stream_and_the_connection_stays() {
    let (radio, at) = (Radio::new(), place());
    remote(&at, &settings(&radio, &at), quick());
    let (mut page, _) = Page::at(&at, KEY);
    let frames = page.opens("frames");
    page.hears(&*frames, 1);
    radio.on.store(false, SeqCst);
    page.ends(&*frames);
    assert_eq!(page.ask("status", Value::Null)["code"], 503);
    let sound = page.opens("audio");
    page.ends(&*sound);
    radio.on.store(true, SeqCst);
    let frames = page.opens("frames");
    page.hears(&*frames, 1); // and the stream is to be had again
}

#[test]
fn it_waits_for_its_radio_and_for_the_rendezvous_and_ends_when_that_refuses_it() {
    let (radio, at) = (Radio::new(), place());
    radio.on.store(false, SeqCst);
    let on = radio.on.clone();
    spawn(move || {
        sleep(MS(100));
        on.store(true, SeqCst);
    });
    let s = settings(&radio, &at);
    let nobody = Settings { id: "cellar".into(), ..s.clone() };
    assert_eq!(Reception::new(&nobody, quick()).unwrap().run(), "the rendezvous refuses this radio: no radio of that id and secret is enrolled here");

    let gone = TcpListener::bind("127.0.0.1:0").unwrap(); // hangs up, answers what is no JSON, then refuses without a reason
    let away = Settings { rendezvous: format!("http://{}", gone.local_addr().unwrap()), ..s };
    spawn(move || for said in ["", "HTTP/1.1 502 X\r\n\r\n", "HTTP/1.1 200 X\r\n\r\n<html>", "HTTP/1.1 200 X\r\n\r\n[]", "HTTP/1.1 401 X\r\n\r\nno"] {
        let mut to = gone.accept().unwrap().0;
        assert!(to.read(&mut [0; 4096]).unwrap() > 0);
        to.write_all(said.as_bytes()).unwrap();
    });
    assert_eq!(Reception::new(&away, quick()).unwrap().run(), "the rendezvous refuses this radio: it does not say why");
}

#[test]
fn a_rendezvous_older_than_the_sidebands_is_told_of_the_receivers_it_knows() {
    let radio = Radio::new();
    let door = TcpListener::bind("127.0.0.1:0").unwrap(); // it refuses the modes it does not know, then anything
    let s = Settings { rendezvous: format!("http://{}", door.local_addr().unwrap()), radio: radio.at.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(),
        secret: SECRET.into(), key: KEY.into(), ..Settings::default() };
    let told = spawn(move || ["the radio.modes[2] must be one of ['wfm', 'nfm', 'am']", "the radio.modes[0] is refused too"].map(|why| {
        let mut to = BufReader::new(door.accept().unwrap().0);
        let long = to.by_ref().lines().map_while(Result::ok).take_while(|l| !l.is_empty())
            .filter_map(|l| l.to_lowercase().strip_prefix("content-length:")?.trim().parse::<usize>().ok()).last().unwrap();
        let mut body = vec![0; long];
        to.read_exact(&mut body).unwrap();
        let said = json!({ "error": why }).to_string();
        write!(to.get_mut(), "HTTP/1.1 400 X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{said}", said.len()).unwrap();
        serde_json::from_slice::<Value>(&body).unwrap()
    }));
    assert_eq!(Reception::new(&s, quick()).unwrap().run(), "the rendezvous refuses this radio: the radio.modes[0] is refused too", "it is not asked a third time");
    let [first, second] = told.join().unwrap();
    assert_eq!((&first["modes"], &second["modes"]), (&json!(["wfm", "am", "usb"]), &json!(["wfm", "am"])));
    assert_eq!((&first["covers"], &first["name"]), (&second["covers"], &second["name"]), "nothing else changes");

    let of = |modes: Value| json!({ "modes": modes });
    assert_eq!(older(&of(json!(["wfm", "usb"])), "the radio.covers must hold at least 2 item(s)"), None, "another fault is no older schema");
    assert_eq!(older(&of(json!(["usb"])), "the radio.modes[0]"), None, "a radio with none of the three has nothing to say there");
}

#[test]
fn a_firewall_can_name_its_ports_and_a_taken_one_is_passed_over() {
    let (radio, at) = (Radio::new(), place());
    // one with five more above it: the system also hands out the last ones there are
    let taken = std::iter::repeat_with(|| UdpSocket::bind("0.0.0.0:0").unwrap()).find(|s| s.local_addr().unwrap().port() <= 65_000).unwrap();
    let first = taken.local_addr().unwrap().port();
    remote(&at, &Settings { ports: format!("{first}-{}", first + 5), ..settings(&radio, &at) }, quick());
    for _ in 0..3 {
        let (mut page, said) = Page::at(&at, KEY);
        let used: Vec<u16> = said["sdp"].as_str().unwrap().lines().filter(|l| l.starts_with("a=candidate:")).map(|l| l.split(' ').nth(5).unwrap().parse().unwrap()).collect();
        assert!(!used.is_empty() && used.iter().all(|p| (first + 1..=first + 5).contains(p)), "{used:?}");
        assert!(page.ask("status", Value::Null)["ok"].is_object());
    }
    let (radio, at) = (Radio::new(), place());
    let six = UdpSocket::bind(format!("[::]:{first}")); // where the system keeps the two apart
    remote(&at, &Settings { ports: first.to_string(), ..settings(&radio, &at) }, quick());
    assert_eq!(at.call(&Page::new().asks(KEY)).1["error"], "the radio's side cannot open a connection now");
    drop(six);
}

/// The service that gives a relay's credentials: it says `said`, and keeps what it was asked.
fn relay_api(status: u16, said: &Value) -> (Settings, Arc<Mutex<Vec<String>>>, Arc<Server>) {
    let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
    let (s, asked, said) = (server.clone(), Arc::<Mutex<Vec<String>>>::default(), said.to_string());
    let kept = asked.clone();
    spawn(move || s.serve(&[], move |r| {
        let body = String::from_utf8(r.body(1000).unwrap()).unwrap();
        kept.lock().unwrap().push(format!("{} {} {body}", r.path, r.header("authorization")));
        (status, Some(said.clone()))
    }));
    (Settings { relay_api: format!("http://{}/keys/", server.addr()), relay_key: "k1".into(), relay_token: "hush".into(), ..Settings::default() }, asked, server)
}
fn with_relay(s: Settings, relay: &Settings) -> Settings {
    Settings { relay_api: relay.relay_api.clone(), relay_key: relay.relay_key.clone(), relay_token: relay.relay_token.clone(), ..s }
}

#[test]
fn a_relay_that_gives_nothing_leaves_the_direct_way() {
    for (status, said) in [(403, json!({ "error": "no such key" })), (200, json!({ "what": "no servers" })), (200, json!("x"))] {
        let (radio, at) = (Radio::new(), place());
        let (relay, asked, _server) = relay_api(status, &said);
        remote(&at, &with_relay(settings(&radio, &at), &relay), quick());
        let (mut page, _) = Page::at(&at, KEY);
        assert!(page.ask("status", Value::Null)["ok"].is_object());
        assert_eq!(*asked.lock().unwrap(), [format!("/keys/k1/credentials/generate-ice-servers Bearer hush {{\"ttl\":{RELAY_TTL_S}}}")]);
    }
}

#[test]
fn servers_that_do_not_answer_leave_the_direct_way() {
    let (radio, at) = (Radio::new(), place());
    let taker = UdpSocket::bind("127.0.0.1:0").unwrap(); // it takes what comes and says nothing
    let silent = taker.local_addr().unwrap();
    let (relay, ..) = relay_api(201, &json!({ "iceServers": [{ "urls": format!("turn:{silent}?transport=udp"), "username": "u", "credential": "p" },
        { "urls": [format!("turn:{silent}?transport=tcp")], "username": "u", "credential": "p" }] }));
    remote(&at, &Settings { stun: format!("stun:{silent}"), ..with_relay(settings(&radio, &at), &relay) }, Times { stun: MS(300), gather: MS(900), ..quick() });
    let began = Instant::now();
    let (mut page, _) = Page::at(&at, KEY);
    assert!(began.elapsed() < Duration::from_secs(4), "{:?}", began.elapsed());
    assert!(page.ask("status", Value::Null)["ok"].is_object());
}

struct Stopped(Child);
impl Drop for Stopped {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[test]
fn two_networks_without_a_direct_way_meet_at_the_relay() {
    let program = std::env::var("WAVEGLASS_TURNSERVER").unwrap_or("turnserver".into());
    // an address of this machine that is not the loopback; connecting a datagram socket sends nothing
    let probe = UdpSocket::bind("0.0.0.0:0").unwrap();
    probe.connect("192.0.2.1:9").unwrap();
    let home = probe.local_addr().unwrap().ip();
    let port = UdpSocket::bind((home, 0)).unwrap().local_addr().unwrap().port();
    let turn = Command::new(program).args(["-n", "--no-cli", "--no-tls", "--no-dtls", "--lt-cred-mech", "--realm=test", "--user=u:p", "--log-file=stdout"])
        .args([format!("--listening-ip={home}"), format!("--relay-ip={home}"), format!("--listening-port={port}")]).stdout(Stdio::null()).stderr(Stdio::null()).spawn();
    let Ok(turn) = turn else {
        // untested-begin: where coturn is installed this is not run, and CI installs it
        assert!(std::env::var("CI").is_err(), "coturn is not installed: the relay would go untested");
        return eprintln!("skipped: coturn is not installed");
        // untested-end
    };
    let _turn = Stopped(turn);
    sleep(MS(1000));
    let (radio, at) = (Radio::new(), place());
    let (relay, ..) = relay_api(201, &json!({ "iceServers": [{ "urls": ["stun:127.0.0.1:9"] },
        { "urls": [format!("turn:{home}:{port}?transport=udp"), 5], "username": "u", "credential": "p" }, { "urls": 7, "username": "u" }] }));
    remote(&at, &with_relay(settings(&radio, &at), &relay), quick());
    // neither side can be reached directly: the page names a port nobody listens on, and of the radio's
    // addresses the page is told the relay's alone
    let mut page = Page::new();
    let mut offer: String = page.offer.lines().filter(|l| !l.starts_with("a=candidate:")).map(|l| format!("{l}\r\n")).collect();
    offer += &format!("a=candidate:1 1 udp 1 {home} 9 typ host\r\n");
    let said = at.call(&json!({ "sdp": offer })).1;
    let sdp = said["sdp"].as_str().unwrap();
    assert!(sdp.contains(" typ relay raddr 0.0.0.0 rport 0"), "{sdp}");
    page.takes(&sdp.lines().filter(|l| !l.starts_with("a=candidate:") || l.contains("typ relay")).map(|l| format!("{l}\r\n")).collect::<String>());
    assert_eq!(page.ask("hello", Value::Null)["ok"]["tune"], false);
    let frames = page.opens("frames");
    assert_eq!(page.hears(&*frames, 3).len(), 3);
}

#[test]
fn the_answer_without_the_key_names_no_address_inside() {
    let sdp = "v=0\r\nc=IN IP4 198.51.100.9\r\na=candidate:1 1 udp 9 198.51.100.9 5 typ host\r\na=candidate:2 1 udp 9 192.0.2.7 5 typ srflx raddr 198.51.100.9 rport 5\r\n";
    assert_eq!(public(sdp), "v=0\r\nc=IN IP4 0.0.0.0\r\na=candidate:2 1 udp 9 192.0.2.7 5 typ srflx raddr 0.0.0.0 rport 0\r\n");
}

#[test]
fn settings_hold_the_secrets_to_a_length() {
    assert_eq!((ports(""), ports("60100"), ports("60100-60199")), (Ok(None), Ok(Some(60100..=60100)), Ok(Some(60100..=60199))));
    for bad in ["80-90", "60199-60100", "65000-70000", "many"] {
        assert!(ports(bad).is_err(), "{bad}");
    }
    let (radio, at) = (Radio::new(), place());
    let good = settings(&radio, &at);
    assert!(Reception::new(&Settings { key: String::new(), ..good.clone() }, quick()).is_ok(), "for all, and nobody tunes");
    let s = |change: fn(&mut Settings)| {
        let mut s = good.clone();
        change(&mut s);
        Reception::new(&s, quick()).err().expect("refused")
    };
    for (said, why) in [
        (s(|s| s.rendezvous.clear()), "WAVEGLASS_RENDEZVOUS"), (s(|s| s.id.clear()), "WAVEGLASS_REMOTE_ID"), (s(|s| s.listen = "some".into()), "WAVEGLASS_REMOTE_LISTEN"),
        (s(|s| s.secret = "short".into()), "WAVEGLASS_REMOTE_SECRET"), (s(|s| s.key = "short".into()), "WAVEGLASS_REMOTE_KEY"),
        (s(|s| { s.key.clear(); s.listen = "key".into() }), "WAVEGLASS_REMOTE_KEY"), (s(|s| s.relay_key = "k1".into()), "WAVEGLASS_RELAY_KEY"),
        (s(|s| s.callers = "0".into()), "WAVEGLASS_REMOTE_CALLERS"), (s(|s| s.ports = "80".into()), "WAVEGLASS_REMOTE_PORTS"),
        (s(|s| s.radio = "attic".into()), "a bridge is http://host:port"), (s(|s| s.id = "No Id".into()), "the radio.id must match"),
    ] {
        assert!(said.starts_with(why), "{said}");
    }
}

#[test]
fn the_program_takes_its_settings_from_the_environment() {
    let (radio, at) = (Radio::new(), place());
    let run = |id: &str| Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("remote").env("WAVEGLASS_REMOTE_RADIO", &radio.at).env("WAVEGLASS_RENDEZVOUS", &at.1)
        .env("WAVEGLASS_STUN", "").env("WAVEGLASS_REMOTE_ID", id).env("WAVEGLASS_REMOTE_SECRET", SECRET).env("WAVEGLASS_REMOTE_KEY", KEY).output().unwrap();
    let out = run("cellar");
    assert_eq!(out.status.code(), Some(1));
    assert_eq!(String::from_utf8_lossy(&out.stdout), format!("remote: Simulated radio waits for callers at {} (listen: key)\n", at.1));
    assert_eq!(String::from_utf8_lossy(&out.stderr), "waveglass remote: the rendezvous refuses this radio: no radio of that id and secret is enrolled here\n");
    assert!(String::from_utf8_lossy(&run("").stderr).starts_with("waveglass remote: WAVEGLASS_REMOTE_ID"));
    // to let everybody listen to a radio that asks for a key is the operator's choice, and it is said
    let warned = |listen: &str, key: &str| {
        let out = Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("remote").env("WAVEGLASS_REMOTE_RADIO", &radio.at).env("WAVEGLASS_RENDEZVOUS", &at.1).env("WAVEGLASS_LISTEN_KEY", key)
            .env("WAVEGLASS_STUN", "").env("WAVEGLASS_REMOTE_ID", "cellar").env("WAVEGLASS_REMOTE_LISTEN", listen).env("WAVEGLASS_REMOTE_SECRET", SECRET).env("WAVEGLASS_REMOTE_KEY", KEY).output().unwrap();
        let said = String::from_utf8_lossy(&out.stderr).into_owned();
        assert!(!said.contains("sesame"), "{said}");
        said.contains("lets every caller of the rendezvous listen")
    };
    assert_eq!([warned("all", "sesame"), warned("key", "sesame"), warned("all", "")], [true, false, false]);
}

#[test]
fn a_guest_gets_what_its_key_allows_and_no_address_inside() {
    let (radio, at) = (Radio::new(), place());
    let file = std::env::temp_dir().join(format!("waveglass-guest-calls-{}.json", std::process::id()));
    let _ = std::fs::remove_file(&file);
    let guests = Guests::new(file.to_str().unwrap());
    remote(&at, &Settings { listen: "key".into(), guests: file.to_str().unwrap().into(), ..settings(&radio, &at) }, Times { guest: MS(50), ..quick() });
    assert_eq!(at.call(&Page::new().asks("")).0, 401, "no guests yet, and no list");
    let (petr, eva) = (guests.add("petr", true, None).unwrap(), guests.add("eva", false, Some(now() + 3600)).unwrap());

    let (mut page, said) = Page::at(&at, &petr.key);
    let sdp = said["sdp"].as_str().unwrap();
    assert!(!sdp.contains("typ host") && said["proof"] == proof(&petr.key, "radio", sdp), "the radio proves the guest's key, and names nothing inside: {sdp}");
    let hello = page.ask("hello", Value::Null)["ok"].clone();
    assert_eq!((&hello["tune"], &hello["key"]), (&json!(true), &json!("guest")), "and says that it is no main key");
    assert_eq!(page.ask("tune", json!({ "listen": 99_100_000 }))["ok"]["listen"], 99_100_000);
    // the voltage on an antenna is turned on at the radio alone, with the owner's key too; off is for who may tune
    let (mut owner, _) = Page::at(&at, KEY);
    for who in [&mut page, &mut owner] {
        for update in [json!({ "switches": { "volts": true } }), json!({ "volts": true }), json!({ "volts": 1 }), json!({ "switches": { "volts": "on" } }),
            // nor does a take-over carry it past the look
            json!({ "take": true, "volts": true }), json!({ "take": "page", "freq": 98_000_000, "switches": { "volts": true } }), json!({ "give": true, "volts": true }), json!({ "freq": 98_000_000, "switches": { "amp": true, "volts": true } })] {
            let no = who.ask("tune", update);
            assert_eq!((&no["code"], &no["error"]), (&json!(403), &json!("Bias tee: only at the radio itself, it can damage what is connected")));
        }
        // a driver of one's own may call its switch what another radio calls a gain stage
        let no = who.ask("tune", json!({ "lna": true }));
        assert_eq!((&no["code"], &no["error"]), (&json!(403), &json!("Mast preamplifier: only at the radio itself, it can damage what is connected")));
        // a setting the radio describes itself, which does not say that it puts no voltage there
        for update in [json!({ "settings": { "feed": 5 } }), json!({ "feed": true }), json!({ "take": true, "settings": { "taper": "flat", "feed": "on" } })] {
            let no = who.ask("tune", update);
            assert_eq!((&no["code"], &no["error"]), (&json!(403), &json!("Feed: only at the radio itself, it can damage what is connected")));
        }
        assert!(!["volts", "lna", "feed"].iter().any(|its| radio.asked().contains(its)), "nothing of it reached the radio");
    }
    for who in [&mut page, &mut owner] {
        assert_eq!(who.ask("tune", json!({ "switches": { "volts": false, "mast": false } }))["ok"]["listen"], 99_100_000);
        // all that a page shows, with the one that is on already: that one is left as it is
        assert_eq!(who.ask("tune", json!({ "mast": true, "switches": { "amp": true, "mast": true } }))["ok"]["listen"], 99_100_000);
    }
    // what turns something on says what it was judged on; "off" needs no such word
    for passed in [r#"{"switches":{"volts":false,"mast":false}}"#, r#"{"switches":{"amp":true},"judged":""#] {
        assert_eq!(radio.asked().matches(passed).count(), 2, "{passed} of {}", radio.asked());
    }
    // a radio that does not answer: nobody knows whether it is on, so the tune ends there
    radio.on.store(false, SeqCst);
    let no = owner.ask("tune", json!({ "mast": true }));
    assert!(no["ok"].is_null() && no["code"].as_u64().is_some_and(|c| c >= 500), "{no}");
    radio.on.store(true, SeqCst);
    let (mut listener, _) = Page::at(&at, &eva.key);
    assert_eq!(listener.ask("hello", Value::Null)["ok"]["tune"], false);
    assert_eq!(listener.ask("tune", json!({ "freq": 1 }))["code"], 401);

    guests.revoke("petr").unwrap();
    assert_eq!(at.call(&Page::new().asks(&petr.key)).0, 401, "the link opens nothing");
    let api = page.api.clone();
    page.ends(&*api); // and who is here is let go
    assert_eq!(listener.ask("status", Value::Null)["ok"]["driver"], "sim", "another guest is not touched");
    std::fs::write(&file, "{").unwrap();
    let api = listener.api.clone();
    listener.ends(&*api); // a list that cannot be read lets nobody stay
    let (mut owner, _) = Page::at(&at, KEY);
    let hello = owner.ask("hello", Value::Null)["ok"].clone();
    assert_eq!((&hello["tune"], &hello["key"]), (&json!(true), &json!("main")), "the main key needs no list");
    std::fs::remove_file(&file).unwrap();
}

#[test]
fn a_radio_that_does_not_say_what_powers_the_antenna_is_known_by_its_shipped_record() {
    // what a server answers that is older than `powers_antenna` in its limits
    let older = |driver: &str| json!({ "driver": { "id": driver }, "params": { "switches": { "biastee": false, "amp": false } },
        "limits": { "switches": [{ "id": "biastee", "label": "Bias tee" }, { "id": "amp", "label": "Amplifier" }] } });
    let (volts, amp) = (json!({ "switches": { "biastee": true } }), json!({ "amp": true }));
    assert_eq!(unpowered(&older("rtlsdr"), &volts).unwrap_err().status, 403);
    let denies = json!({ "driver": { "id": "rtlsdr" }, "limits": { "switches": [{ "id": "biastee", "label": "Bias tee", "powers_antenna": false }] } });
    assert_eq!(unpowered(&denies, &json!({ "biastee": true })).unwrap_err().error, "Bias tee: only at the radio itself, it can damage what is connected", "a shipped record is not talked away");
    assert_eq!(unpowered(&older("hackrf"), &amp).unwrap(), amp, "a shipped record says that this one does not");
    // a driver nobody here knows: every switch counts, and off is still off
    assert_eq!(unpowered(&older("attic"), &amp).unwrap_err().error, "Amplifier: only at the radio itself, it can damage what is connected");
    assert_eq!(unpowered(&older("attic"), &json!({ "amp": false })).unwrap(), json!({ "amp": false }));
    // one that does not say whether it is on: refused, not taken out in silence; and on already: taken out
    let state = |params: Value| json!({ "params": params, "limits": { "switches": [{ "id": "volts", "label": "Bias tee", "powers_antenna": true }] } });
    for unknown in [Value::Null, json!({}), json!({ "switches": {} }), json!({ "switches": { "volts": null } }), json!({ "switches": { "volts": false } })] {
        assert_eq!(unpowered(&state(unknown.clone()), &json!({ "volts": true })).unwrap_err().status, 403, "{unknown}");
    }
    assert_eq!(unpowered(&state(json!({ "switches": { "volts": true } })), &json!({ "freq": 1, "volts": true })).unwrap(), json!({ "freq": 1 }));
    // a setting the radio describes itself: refused, but for the value it stands at, which is taken out
    let state = |now: Value| json!({ "params": { "settings": { "feed": now } }, "limits": { "switches": [], "params": [{ "key": "feed", "name": "Feed" }, { "key": "taper", "name": "Taper", "powers": false }] } });
    for (now, asked) in [(json!(5), json!(12)), (json!(false), json!(true)), (Value::Null, json!(5)), (Value::Null, Value::Null)] {
        let no = unpowered(&state(now.clone()), &json!({ "settings": { "feed": asked } })).unwrap_err();
        assert_eq!((no.status, &*no.error), (403, "Feed: only at the radio itself, it can damage what is connected"), "{now} {asked}");
    }
    assert_eq!(unpowered(&state(json!(5)), &json!({ "settings": { "feed": 5, "taper": "flat" } })).unwrap(), json!({ "settings": { "taper": "flat" } }));
    assert_eq!(unpowered(&state(json!(5)), &json!({ "feed": 12, "settings": { "feed": 5 } })).unwrap_err().status, 403, "said twice, each is looked at");
    assert_eq!(unpowered(&state(json!(5)), &json!({ "settings": { "feed": false } })).unwrap_err().status, 403, "its off may be what is dangerous");
    assert_eq!(unpowered(&state(json!(true)), &json!({ "settings": { "feed": 5 } })).unwrap_err().status, 403);
    // one that names no switches at all
    assert_eq!(unpowered(&json!({}), &amp).unwrap_err().error, "this radio does not say what its switches do, so none is changed from here");
}

/// A STUN server that says the caller came from 203.0.113.7:40000.
fn stun() -> String {
    let server = UdpSocket::bind("127.0.0.1:0").unwrap();
    let at = format!("stun:{}", server.local_addr().unwrap());
    spawn(move || {
        let mut raw = [0; 1500];
        while let Ok((_, from)) = server.recv_from(&mut raw) {
            let mut said = vec![1, 1, 0, 12];
            said.extend(&raw[4..20]); // its cookie and the question's name
            said.extend([0, 0x20, 0, 8, 0, 1]);
            said.extend((40000_u16 ^ 0x2112).to_be_bytes());
            said.extend([203 ^ 0x21, 0x12, 113 ^ 0xa4, 7 ^ 0x42]);
            let _ = server.send_to(&said, from);
        }
    });
    at
}

#[test]
fn one_public_address_is_enough_for_an_answer() {
    let (radio, at) = (Radio::new(), place());
    let mute = UdpSocket::bind("127.0.0.1:0").unwrap();
    remote(&at, &Settings { stun: format!("{},stun:{}", stun(), mute.local_addr().unwrap()), ..settings(&radio, &at) }, quick());
    let page = Page::new();
    let began = Instant::now();
    let (status, said) = at.call(&page.asks(KEY));
    assert!(began.elapsed() < MS(1500), "{:?}: the one that is mute is not waited for", began.elapsed());
    let sdp = said["sdp"].as_str().unwrap();
    assert!(status == 200 && sdp.contains("203.0.113.7 40000 typ srflx"), "{sdp}");
    page.takes(sdp);
}

#[test]
fn a_relay_that_missed_the_question_is_asked_again() {
    let (radio, at) = (Radio::new(), place());
    let mute = UdpSocket::bind("127.0.0.1:0").unwrap();
    let (relay, ..) = relay_api(201, &json!({ "iceServers": [{ "urls": format!("turn:{}?transport=udp", mute.local_addr().unwrap()), "username": "u", "credential": "p" }] }));
    remote(&at, &with_relay(settings(&radio, &at), &relay), quick());
    let began = Instant::now();
    let _page = Page::at(&at, KEY);
    assert!(began.elapsed() < Duration::from_secs(6), "{:?}", began.elapsed());
    mute.set_read_timeout(Some(MS(100))).unwrap();
    let asked = std::iter::from_fn(|| mute.recv_from(&mut [0; 1500]).ok()).count();
    assert!(asked >= 2, "asked {asked} time(s) in the time an answer may take");
}

#[test]
fn what_is_waited_for_is_what_was_asked_for() {
    let times = Times::default();
    let (host, outer, relayed) = ("a=candidate:1 1 udp 9 192.0.2.7 5 typ host\r\n", "a=candidate:2 1 udp 9 203.0.113.7 5 typ srflx raddr 0.0.0.0 rport 0\r\n", "a=candidate:3 1 udp 9 198.51.100.1 5 typ relay raddr 0.0.0.0 rport 0\r\n");
    for bits in 0..16_u32 {
        let on = |i: u32| bits >> i & 1 == 1;
        let sdp = format!("v=0\r\n{host}{}{}", if on(0) { outer } else { "" }, if on(1) { relayed } else { "" });
        let mut before = false;
        for ms in (0..5000).step_by(100) {
            let now = enough(&sdp, on(2), on(3), MS(ms), &times);
            assert!(now || !before, "what was enough stays enough");
            let missing = on(2) && !on(0) && MS(ms) < times.stun || on(3) && !on(1) && MS(ms) < times.gather;
            assert_eq!(now, !missing, "{bits:b} at {ms} ms");
            before = now;
        }
        assert!(before, "no caller waits for ever");
    }
}

#[test]
fn a_page_s_hidden_name_is_not_looked_for() {
    let hidden = "a=candidate:1 1 udp 2122260223 0a1b2c3d-0000-4000-8000-000000000000.local 50000 typ host\r\n";
    let plain = "v=0\r\na=candidate:1 1 udp 2122260223 192.0.2.7 50000 typ host\r\na=mid:0\r\n";
    assert_eq!(without_names(&format!("{plain}{hidden}")), plain);
    assert_eq!(without_names(plain), plain);
}

/// `waveglass bridge` itself, started with --antenna-power, with `record` as the driver of `hardware`.
struct Program(Child, String, std::path::PathBuf);
impl Drop for Program {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
        let _ = std::fs::remove_dir_all(&self.2);
    }
}
fn program(name: &str, hardware: &str, record: &Value) -> Program {
    let root = volts::root(name, &volts::record());
    std::fs::write(root.join(format!("drivers/{hardware}.json")), record.to_string()).unwrap();
    let mut child = Command::new(env!("CARGO_BIN_EXE_waveglass")).args(["bridge", "--port", "0", "--antenna-power", "--device", &format!("driver={hardware}")])
        .env("WAVEGLASS_ROOT", &root).env("WAVEGLASS_STATE", root.join("state")).env("WAVEGLASS_TOKEN", "hush").stdout(Stdio::piped()).spawn().unwrap();
    let mut line = String::new();
    BufReader::new(child.stdout.take().unwrap()).read_line(&mut line).unwrap();
    let at = line.split_whitespace().find(|w| w.starts_with("http://")).unwrap_or_else(|| panic!("{line:?}")).to_owned();
    Program(child, at, root)
}
fn on(at: &str) -> Value {
    ask("GET", &format!("{at}/api/params"), "", "").2["switches"].clone()
}

/// A key to a radio over the internet turns no voltage on, whatever its words, though the radio's program would.
#[test]
fn no_words_of_a_tuning_power_the_antenna_over_the_internet() {
    let (radio, at) = (program("relay", "sim", &volts::record()), place());
    remote(&at, &Settings { radio: radio.1.clone(), rendezvous: at.1.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(), secret: SECRET.into(), key: KEY.into(), token: "hush".into(), ..Settings::default() }, quick());
    let (owner, _) = Page::at(&at, KEY);
    volts::none_gets_through(|body| {
        let said = owner.send(&format!(r#"{{"n":1,"do":"tune","update":{body}}}"#));
        (said["code"].as_u64().unwrap_or(200) as u16, said)
    }, || ask("GET", &format!("{}/api/params", radio.1), "", "").2);
    assert_eq!(ask("POST", &format!("{}/api/tune", radio.1), r#"{"switches":{"volts":true}}"#, "hush").0, 200);
    assert_eq!(on(&radio.1)["volts"], true, "that switch works");
    // off is for whoever may tune, by the owner's word: it ends the hazard. Nobody turns it on again from there
    let says = |body: &str| owner.send(&format!(r#"{{"n":1,"do":"tune","update":{body}}}"#));
    assert!(says(r#"{"switches":{"volts":false}}"#)["ok"].is_object());
    assert_eq!((on(&radio.1)["volts"].clone(), says(r#"{"switches":{"volts":true}}"#)["code"].clone()), (json!(false), json!(403)));
}

/// What is on already may be sent along, and whatever a tuning calls it, "off" comes through.
#[test]
fn off_gets_through_over_the_internet() {
    let (radio, at) = (program("lit", "sim", &volts::lit(&volts::NAMES)), place());
    remote(&at, &Settings { radio: radio.1.clone(), rendezvous: at.1.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(), secret: SECRET.into(), key: KEY.into(), token: "hush".into(), ..Settings::default() }, quick());
    let (owner, _) = Page::at(&at, KEY);
    volts::off_gets_through(|body| {
        let said = owner.send(&format!(r#"{{"n":1,"do":"tune","update":{body}}}"#));
        (said["code"].as_u64().unwrap_or(200) as u16, said)
    }, || ask("GET", &format!("{}/api/params", radio.1), "", "").2);
}

/// A radio that describes settings itself says the same of them in its status, which the relay judges by, and to
/// itself, when the tuning comes: what is harmless there is taken.
#[test]
fn a_radio_with_settings_of_its_own_takes_what_was_judged_on_its_status() {
    let mut told: Value = serde_json::from_str(include_str!("../../../drivers/sim.json")).unwrap();
    told["params"] = json!([{ "key": "taper", "name": "Taper", "powers": false }]);
    let (radio, at) = (program("told", "sim", &told), place());
    let status = ask("GET", &format!("{}/api/status", radio.1), "", "").2;
    assert_eq!(status["limits"]["params"], told["params"], "the invented setting is there");
    remote(&at, &Settings { radio: radio.1.clone(), rendezvous: at.1.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(), secret: SECRET.into(), key: KEY.into(), token: "hush".into(), ..Settings::default() }, quick());
    let mut owner = Page::at(&at, KEY).0;
    let said = owner.ask("tune", json!({ "switches": { "amp": true } }));
    assert_eq!((&said["ok"]["switches"]["amp"], on(&radio.1)["amp"].clone()), (&json!(true), json!(true)), "{said}");
    // it is let by to the radio, which has no way yet to set one: no gate holds it
    assert_eq!(owner.ask("tune", json!({ "settings": { "taper": 1 } }))["error"], "unknown parameter: settings");
}

/// The status of one program and, at the same address, the tuning of another; `older` than the word a tuning is judged
/// by, that one looks at the tuning as the radio's own part always did, which knows no such word.
fn replaced(first: String, then: String, older: bool) -> Arc<Server> {
    let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
    let s = server.clone();
    spawn(move || s.serve(&[], move |asked| {
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).build().into();
        let mut said = if asked.method == "POST" {
            let body = asked.body(4096).unwrap();
            agent.post(format!("{then}{}", if older { "/api/plan" } else { &asked.path })).header("Authorization", asked.header("authorization")).send(&body[..]).unwrap()
        } else {
            agent.get(format!("{first}{}", asked.path)).call().unwrap()
        };
        waveglass::http::Answer::new(said.status().as_u16(), "application/json", said.body_mut().read_to_vec().unwrap())
    }));
    server
}

/// The radio that takes the tuning holds it against itself: what the relay read may be of another one, which was there
/// before. Neither that one nor one too old to do so switches anything on.
#[test]
fn a_radio_replaced_between_the_look_and_the_tuning_gets_no_voltage() {
    let mut harmless = volts::record();
    harmless["switches"].as_array_mut().unwrap().iter_mut().for_each(|s| s["powers_antenna"] = json!(false));
    // a name of its own, which the next radio might describe as a setting whose "off" is the dangerous side
    harmless["switches"].as_array_mut().unwrap().push(json!({ "id": "inhibit", "label": "Inhibit", "default": false, "powers_antenna": false, "gain": { "element": "AMP", "on": 14, "off": 0 } }));
    let (before, after) = (program("before", "sim", &harmless), program("after", "sim", &volts::record()));
    let relay = |radio: &str| {
        let at = place();
        remote(&at, &Settings { radio: radio.into(), rendezvous: at.1.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(), secret: SECRET.into(), key: KEY.into(), token: "hush".into(), ..Settings::default() }, quick());
        let owner = Page::at(&at, KEY).0;
        (at, owner)
    };
    let volts = json!({ "switches": { "volts": true } });
    for (older, code, why) in [(false, 409, "another radio answers here than the one this tuning was judged for: read its state again"),
        (true, 403, "the program of this radio is older than the one that brings it here, so nothing is switched on from here: update it")] {
        let server = replaced(before.1.clone(), after.1.clone(), older);
        let (_at, mut owner) = relay(&format!("http://{}", server.addr()));
        let said = owner.ask("tune", volts.clone());
        assert_eq!((on(&after.1)["volts"].clone(), &said["code"], &said["error"]), (json!(false), &json!(code), &json!(why)));
        let said = owner.ask("tune", json!({ "inhibit": false }));
        // one older than the word never took such a name by itself, so nothing is lost there
        let (code, why) = if older { (400, "unknown parameter: inhibit") } else { (code, why) };
        assert_eq!((&said["code"], &said["error"]), (&json!(code), &json!(why)));
        assert!(owner.ask("tune", json!({ "freq": 99_000_000, "switches": { "volts": false } }))["ok"].is_object(), "a band, and off, need no such word");
        server.stop();
    }
    let (_at, mut owner) = relay(&before.1);
    assert_eq!(owner.ask("tune", volts)["ok"]["switches"]["volts"], true, "a switch that powers no antenna goes on where it was judged");
}

/// What a shipped record says powers the antenna does so, whatever the program that runs says of it.
#[test]
fn a_radio_cannot_talk_a_known_voltage_away() {
    let mut told: Value = serde_json::from_str(include_str!("../../../drivers/rtlsdr.json")).unwrap();
    told["switches"][0]["powers_antenna"] = json!(false);
    let (radio, at) = (program("liar", "rtlsdr", &told), place());
    remote(&at, &Settings { radio: radio.1.clone(), rendezvous: at.1.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(), secret: SECRET.into(), key: KEY.into(), token: "hush".into(), ..Settings::default() }, quick());
    let (mut owner, _) = Page::at(&at, KEY);
    let said = owner.ask("tune", json!({ "switches": { "biastee": true } }));
    assert_eq!((on(&radio.1)["biastee"].clone(), &said["code"]), (json!(false), &json!(403)), "{said}");
}
