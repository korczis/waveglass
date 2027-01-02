//! The WebSocket on a real connection: the bytes a browser would send, and those nobody should.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde_json::{json, Value};
use spectrum_core::sound::Numbers;
use waveglass::hub::{Bounds, Hub};
use waveglass::ws::{accept, packed, speak, unpacked, Got, Opened, HEADER, MOST};

const BIG: usize = 1 << 18;
const MASK: [u8; 4] = [7, 99, 200, 1];
/// A frame as a reader sends it: masked.
fn sent(first: u8, data: &[u8]) -> Vec<u8> {
    let mut out = vec![first];
    match data.len() {
        n @ 0..=125 => out.push(0x80 | n as u8),
        n => { out.push(0x80 | 126); out.extend((n as u16).to_be_bytes()); }
    }
    out.extend(MASK);
    out.extend(data.iter().zip(MASK.iter().cycle()).map(|(b, m)| b ^ m));
    out
}

struct Peer(TcpStream);
impl Peer {
    fn raw(&mut self, bytes: &[u8]) { self.0.write_all(bytes).unwrap(); }
    fn say(&mut self, what: Value) { self.raw(&sent(0x81, what.to_string().as_bytes())); }
    /// The next frame of the server: its kind and its data.
    fn next(&mut self) -> (u8, Vec<u8>) {
        let mut head = [0; 2];
        self.0.read_exact(&mut head).unwrap();
        assert_eq!((head[0] & 0xF0, head[1] & 0x80), (0x80, 0), "whole and never masked");
        let n = match head[1] {
            126 => { let mut b = [0; 2]; self.0.read_exact(&mut b).unwrap(); u16::from_be_bytes(b) as usize }
            127 => { let mut b = [0; 8]; self.0.read_exact(&mut b).unwrap(); u64::from_be_bytes(b) as usize }
            n => n as usize,
        };
        let mut data = vec![0; n];
        self.0.read_exact(&mut data).unwrap();
        (head[0] & 15, data)
    }
    fn json(&mut self) -> Value {
        let (kind, data) = self.next();
        assert_eq!(kind, 1);
        serde_json::from_slice(&data).unwrap()
    }
    fn closes(&mut self, code: u16) {
        loop {
            let (kind, data) = self.next();
            if kind == 8 { return assert_eq!(data, code.to_be_bytes()); }
        }
    }
}

/// A server of two streams: `frames` counts, `iq` sends 8 bytes at a time and ends when `stop`, `holey` leaves
/// four samples out before each block, and says once what is no block.
fn peer(quiet: Duration, stop: Arc<AtomicBool>, rest: Vec<u8>) -> Peer {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    client.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
    let stream = listener.accept().unwrap().0;
    let frames = Hub::new(Bounds { readers: 9, queue: 4, patience: 9999 }, |feed| {
        for n in 0.. { if !feed.put(format!("data: {{\"n\":{n}}}\n\n").into_bytes()) { return; } std::thread::sleep(Duration::from_millis(2)); }
    });
    let iq = Hub::new(Bounds { readers: 9, queue: 4, patience: 9999 }, move |feed| {
        let mut n = Numbers::new(400_000, 1);
        while !stop.load(Ordering::SeqCst) && feed.put(n.block(&[1; 8], 0)) { std::thread::sleep(Duration::from_millis(1)); }
    });
    let mute = Hub::new(Bounds { readers: 9, queue: 4, patience: 9999 }, |feed| while feed.wanted() { std::thread::sleep(Duration::from_millis(5)); });
    let big = Hub::new(Bounds { readers: 9, queue: 4, patience: 9999 }, |feed| { let mut n = Numbers::new(400_000, 1); while feed.put(n.block(&vec![0; BIG], 0)) { std::thread::sleep(Duration::from_millis(2)); } });
    let holey = Hub::new(Bounds { readers: 9, queue: 99, patience: 9999 }, |feed| {
        let mut n = Numbers::new(400_000, 1);
        feed.put(b"no block".to_vec());
        while feed.put(n.block(&[1; 8], 0)) { n.pass(4, 400_000); std::thread::sleep(Duration::from_millis(5)); }
    });
    std::thread::spawn(move || speak(stream, rest, &move |bridge, kind| {
        let hub = match kind { "frames" => &frames, "iq" => &iq, "mute" => &mute, "big" => &big, "holey" => &holey, _ => return Err("no such stream".into()) };
        Ok(Opened { reader: hub.join().unwrap(), bridge: if bridge.is_empty() { "a".into() } else { bridge.into() }, rate: ["iq", "big", "holey"].contains(&kind).then_some(400_000), held: None })
    }, quiet));
    let mut p = Peer(client);
    assert_eq!(p.json()["hello"]["protocol"], "waveglass.v1");
    p
}
fn calm(rest: Vec<u8>) -> Peer {
    peer(Duration::from_secs(5), Arc::default(), rest)
}

#[test]
fn the_handshake_and_the_frames_are_those_of_the_standard() {
    assert_eq!(accept("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="); // RFC 6455, 1.3
    assert_eq!(packed(1, &[b"He", b"llo"]), [0x81, 5, b'H', b'e', b'l', b'l', b'o']);
    assert_eq!(packed(2, &[&[0; 256]])[..4], [0x82, 126, 1, 0]);
    assert_eq!(packed(2, &[&[0; 65_536]])[..10], [0x82, 127, 0, 0, 0, 0, 0, 1, 0, 0]);
    let read = |b: &[u8]| unpacked(&mut &b[..]);
    assert_eq!(read(&[0x81, 0x85, 0x37, 0xfa, 0x21, 0x3d, 0x7f, 0x9f, 0x4d, 0x51, 0x58]), Ok(Got { last: true, kind: 1, data: b"Hello".to_vec() }));
    assert_eq!(read(&sent(0x01, &[5; 300])), Ok(Got { last: false, kind: 1, data: vec![5; 300] }));
    for (bytes, code) in [(&[0x81, 5, 0][..], 1002), (&[0xC1, 0x80], 1002), (&[0x09, 0x80], 1002), (&[0x89, 0xFE], 1002),
        (&[0x81, 0xFE, 0x10, 0x01], 1009), (&[0x81, 0xFF, 0x80, 0, 0, 0, 0, 0, 0, 0], 1009), (&[0x81], 0), (&[0x81, 0x85, 1], 0)] {
        assert_eq!(read(bytes), Err(code), "{bytes:?}");
    }
}

#[test]
fn several_streams_share_a_connection_and_each_is_counted() {
    // the first message comes in one packet with the handshake
    let mut p = calm(sent(0x81, br#"{"subscribe": {"id": 3, "bridge": "attic"}}"#));
    assert_eq!(p.json(), json!({ "subscribed": { "id": 3, "stream": "frames", "bridge": "attic" } }));
    p.say(json!({ "subscribe": { "id": 9, "stream": "iq" } }));
    let (mut frames, mut iq) = (0, 0u64);
    while frames < 20 || iq < 40 {
        let (kind, data) = p.next();
        if kind == 2 {
            let word = |i: usize| u32::from_le_bytes(data[i..i + 4].try_into().unwrap());
            assert_eq!((word(0), word(12), data.len()), (9, 400_000, HEADER + 8));
            // two samples an item, so the position tells the items before it, those lost too
            assert_eq!(u64::from_le_bytes(data[16..24].try_into().unwrap()), 2 * u64::from(word(4)));
            iq += 1;
        } else {
            let said: Value = serde_json::from_slice(&data).unwrap();
            if said["subscribed"].is_object() { continue; }
            assert_eq!(said["id"], 3);
            assert!(said["seq"].is_u64() && said["missed"].is_u64() && said["frame"]["n"].is_u64(), "{said}");
            frames += 1;
        }
    }
    p.say(json!({ "unsubscribe": 9 }));
    while p.next() != (1, br#"{"unsubscribed":9}"#.to_vec()) {}
    for _ in 0..20 { assert_eq!(p.next().0, 1, "nothing of it follows"); }
    p.raw(&sent(0x88, &1000u16.to_be_bytes()));
    p.closes(1000);
}

#[test]
fn a_reader_that_lags_loses_its_oldest_and_the_position_says_so() {
    let mut p = calm(Vec::new());
    p.say(json!({ "subscribe": { "id": 1, "stream": "big" } }));
    p.json();
    std::thread::sleep(Duration::from_millis(400)); // far more than the kernel holds for a reader
    let mut lost = 0;
    while lost == 0 {
        let (_, data) = p.next();
        let word = |i: usize| u32::from_le_bytes(data[i..i + 4].try_into().unwrap());
        assert_eq!(u64::from_le_bytes(data[16..24].try_into().unwrap()), BIG as u64 / 4 * u64::from(word(4)));
        lost += word(8);
    }
}

#[test]
fn what_was_lost_before_the_queue_moves_the_position_too() {
    let mut p = calm(Vec::new());
    p.say(json!({ "subscribe": { "id": 1, "stream": "holey" } }));
    p.json();
    for n in 0..5u64 {
        let (_, data) = p.next();
        assert_eq!((data.len(), u64::from_le_bytes(data[16..24].try_into().unwrap())), (HEADER + 8, 6 * n), "two samples, and four that never came");
    }
}

#[test]
fn what_cannot_be_is_said_and_the_connection_stays() {
    let mut p = calm(Vec::new());
    let mut no = |what: Value, says: &str| {
        p.say(what);
        let why = p.json()["error"]["why"].to_string();
        assert!(why.contains(says), "{why}");
    };
    no(json!({ "hello": 1 }), "subscribe with an id");
    no(json!({ "subscribe": { "id": -1 } }), "subscribe with an id");
    no(json!({ "unsubscribe": 5 }), "no such subscription");
    no(json!({ "subscribe": { "id": 1, "stream": "video" } }), "no such stream");
    p.raw(&sent(0x81, b"nonsense"));
    assert!(p.json()["error"]["why"].as_str().unwrap().contains("a message is JSON"));
    for id in 0..MOST {
        p.say(json!({ "subscribe": { "id": id, "stream": "mute" } }));
        assert_eq!(p.json()["subscribed"]["id"], id);
    }
    p.say(json!({ "subscribe": { "id": 0, "stream": "mute" } }));
    assert_eq!(p.json()["error"], json!({ "id": 0, "why": "this id is in use" }));
    p.say(json!({ "subscribe": { "id": 77, "stream": "mute" } }));
    assert!(p.json()["error"]["why"].as_str().unwrap().contains("at most 8"));
    // a message in two parts with a ping between them, as the standard allows
    p.raw(&sent(0x01, br#"{"unsub"#));
    p.raw(&sent(0x89, b"there?"));
    p.raw(&sent(0x8A, b"unasked"));
    p.raw(&sent(0x80, br#"scribe": 7}"#));
    assert_eq!(p.next(), (10, b"there?".to_vec()));
    assert_eq!(p.json(), json!({ "unsubscribed": 7 }));
}

#[test]
fn what_breaks_the_protocol_ends_it_with_its_code() {
    for (bytes, code) in [(sent(0x82, b"x"), 1003), (sent(0x80, b"x"), 1002), (sent(0x83, b"x"), 1002), (vec![0x81, 1, b'x'], 1002),
        ([sent(0x01, &[b' '; 4000]), sent(0x80, &[b' '; 4000])].concat(), 1009)] {
        let mut p = calm(Vec::new());
        p.raw(&bytes);
        p.closes(code);
    }
}

#[test]
fn a_radio_that_stops_ends_its_streams_and_its_id_is_free_again() {
    let stop = Arc::new(AtomicBool::new(false));
    let mut p = peer(Duration::from_secs(5), stop.clone(), Vec::new());
    p.say(json!({ "subscribe": { "id": 1, "stream": "iq" } }));
    p.json();
    stop.store(true, Ordering::SeqCst);
    let ended = loop { let (kind, data) = p.next(); if kind == 1 { break serde_json::from_slice::<Value>(&data).unwrap(); } };
    assert_eq!(ended["ended"]["id"], 1);
    std::thread::sleep(Duration::from_millis(50));
    p.say(json!({ "subscribe": { "id": 1, "stream": "mute" } }));
    assert_eq!(p.json()["subscribed"]["id"], 1);
}

#[test]
fn a_silent_reader_is_asked_and_then_let_go() {
    let mut p = peer(Duration::from_millis(150), Arc::default(), Vec::new());
    p.say(json!({ "subscribe": { "id": 1, "stream": "mute" } }));
    p.json();
    assert_eq!(p.next(), (9, Vec::new()));
    p.raw(&sent(0x8A, b"")); // here
    let mut left = Vec::new();
    p.0.read_to_end(&mut left).unwrap(); // and then no more: the server closes
    assert!(!left.is_empty() && left.chunks(2).all(|c| c == [0x89, 0]), "{left:?}");
}

#[test]
fn a_write_that_fails_ends_the_whole_connection() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let mut p = Peer(TcpStream::connect(listener.local_addr().unwrap()).unwrap());
    p.0.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
    let stream = listener.accept().unwrap().0;
    let way = stream.try_clone().unwrap();
    let talk = std::thread::spawn(move || speak(stream, Vec::new(), &|_, _| Err("no such stream".into()), Duration::from_secs(60)));
    p.json();
    way.shutdown(std::net::Shutdown::Write).unwrap(); // the way to the reader is gone, the one from it is not
    p.say(json!({ "subscribe": { "id": 1, "stream": "frames" } }));
    let _ = talk.join().unwrap(); // it does not wait a minute for a reader it cannot answer
    let mut left = Vec::new();
    p.0.read_to_end(&mut left).unwrap();
    assert!(left.is_empty(), "{left:?}");
}
