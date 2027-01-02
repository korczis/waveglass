//! A WebSocket that carries several streams of several radios (RFC 6455, `waveglass.v1`).
//!
//! The reader asks in JSON: `{"subscribe": {"id": 1, "stream": "frames", "bridge": "attic"}}` and
//! `{"unsubscribe": 1}`; the stream is `frames`, `smooth`, `audio` or `iq`, and `id` is the reader's own number.
//! A frame of the spectrum comes as text, `{"id": 1, "seq": 7, "missed": 0, "frame": {...}}`. Audio and IQ
//! come as binary: the header `HEADER` describes, then 16-bit samples as `/api/audio` and `/api/iq` send
//! them. Each subscription has its own hub reader and thread, so a stream nobody takes fast enough loses
//! its own oldest items and says how many.
use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use spectrum_core::sound::{self, split, step};

use crate::entrance::Held;
use crate::hub::{Next, Reader};

/// What may be subscribed to: a look ten times a second, that and more to draw, sound, the channel's IQ.
pub(crate) const STREAMS: [&str; 4] = ["frames", "smooth", "audio", "iq"];
/// The subprotocol a reader may offer, and what `hello` names.
pub(crate) const PROTOCOL: &str = "waveglass.v1";
/// Subscriptions of one connection.
pub const MOST: usize = 8;
/// A reader's message: a subscription is far below it.
const MESSAGE_MAX: usize = 4096;
/// The head of a binary item, little endian: id u32, seq u32, missed u32, rate u32 (samples a second),
/// position u64 (samples since the subscription, those lost included: on the way here as well as in this queue).
pub const HEADER: usize = 24;

const TEXT: u8 = 1;
const BINARY: u8 = 2;
const CLOSE: u8 = 8;
const PING: u8 = 9;
const PONG: u8 = 10;

/// What the server answers a handshake's key with.
pub fn accept(key: &str) -> String {
    base64(&Sha1::digest(format!("{key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11")))
}
fn base64(bytes: &[u8]) -> String {
    const SIGNS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    bytes.chunks(3).map(|c| {
        let n = (0..3).fold(0u32, |n, i| n << 8 | u32::from(c.get(i).copied().unwrap_or(0)));
        (0..4).map(|i| if i > c.len() { '=' } else { SIGNS[(n >> (18 - 6 * i) & 63) as usize] as char }).collect::<String>()
    }).collect()
}

/// A whole message of the server's as it goes out: never masked, never in parts.
pub fn packed(kind: u8, parts: &[&[u8]]) -> Vec<u8> {
    let n: usize = parts.iter().map(|p| p.len()).sum();
    let mut out = Vec::with_capacity(n + 10);
    out.push(0x80 | kind);
    match n {
        0..=125 => out.push(n as u8),
        126..=0xFFFF => { out.push(126); out.extend((n as u16).to_be_bytes()); }
        _ => { out.push(127); out.extend((n as u64).to_be_bytes()); }
    }
    parts.iter().for_each(|p| out.extend_from_slice(p));
    out
}

/// One frame of a reader's.
#[derive(Debug, PartialEq)]
pub struct Got {
    /// Whether its message ends with it.
    pub last: bool,
    /// The opcode: 0 goes on with a message, 1 is text, 2 binary, 8 close, 9 ping, 10 pong.
    pub kind: u8,
    /// What it carries, unmasked.
    pub data: Vec<u8>,
}

/// The next frame of a reader's, or the close code for what is none: 1002 breaks the protocol, 1009 is
/// too much. `Err(0)` is a connection that is gone.
pub fn unpacked(from: &mut impl Read) -> Result<Got, u16> {
    let mut take = |n: usize| {
        let mut b = vec![0; n];
        from.read_exact(&mut b).map(|()| b).map_err(|_| 0u16)
    };
    let head = take(2)?;
    let (last, kind, control) = (head[0] & 0x80 != 0, head[0] & 0x0F, head[0] & 0x08 != 0);
    if head[0] & 0x70 != 0 || head[1] & 0x80 == 0 || control && (!last || head[1] & 0x7F > 125) {
        return Err(1002);
    }
    let n = match head[1] & 0x7F {
        126 => u64::from(u16::from_be_bytes(take(2)?.try_into().expect("two bytes"))),
        127 => u64::from_be_bytes(take(8)?.try_into().expect("eight bytes")),
        n => u64::from(n),
    };
    if n > MESSAGE_MAX as u64 {
        return Err(1009);
    }
    let mask = take(4)?;
    let mut data = take(n as usize)?;
    data.iter_mut().zip(mask.iter().cycle()).for_each(|(b, m)| *b ^= m);
    Ok(Got { last, kind, data })
}

/// A stream a subscription opened: its reader, its radio, and the samples a second of a binary one.
pub struct Opened {
    /// Where its items come from.
    pub reader: Reader,
    /// The id of the radio it is of, also when the default one was asked for.
    pub bridge: String,
    /// Samples a second, 4 bytes each; None for spectra, which go out as text.
    pub rate: Option<u32>,
    /// Its place among those who are counted, where listening needs a key.
    pub held: Option<Held>,
}
/// Opens a stream by the radio's id ("" for the default one) and the stream's name.
pub type Open = dyn Fn(&str, &str) -> Result<Opened, String> + Send + Sync;

/// The way to the reader. A write that fails ends the connection, so that every thread of it ends.
struct Out(Mutex<TcpStream>);
impl Out {
    /// Sends unless `over`, which is read under the lock: after an unsubscribe nothing of it follows.
    fn send(&self, over: &AtomicBool, kind: u8, parts: &[&[u8]]) -> bool {
        let raw = packed(kind, parts);
        let mut to = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if over.load(Ordering::SeqCst) {
            return false;
        }
        let sent = to.write_all(&raw).is_ok();
        if !sent {
            let _ = to.shutdown(Shutdown::Both);
        }
        sent
    }
    fn say(&self, what: &Value) -> bool {
        self.send(&AtomicBool::new(false), TEXT, &[what.to_string().as_bytes()])
    }
}

/// One subscription, until it is over, its radio stops or the reader is gone.
fn carry(out: &Out, id: u32, opened: &Opened, over: &AtomicBool, quiet: Duration) {
    let (mut seq, mut position, mut last) = (0u32, 0u64, None);
    loop {
        let sent = match opened.reader.next(quiet) {
            Next::Item { item, missed, skipped } => {
                let missed = missed as u32;
                seq = seq.wrapping_add(missed);
                let sent = match opened.rate {
                    Some(rate) => {
                        let Some((it, samples)) = split(&item) else { continue };
                        // before the first item nothing but this queue can have lost any
                        position = position.saturating_add(last.map_or(skipped.saturating_sub(u64::from(missed) * sound::HEAD as u64) / sound::SAMPLE as u64, |l| step(&l, &it, rate).gap));
                        last = Some(it);
                        let mut head = Vec::with_capacity(HEADER);
                        [id, seq, missed, rate].iter().for_each(|n| head.extend(n.to_le_bytes()));
                        head.extend(position.to_le_bytes());
                        position = position.saturating_add(it.count.into());
                        out.send(over, BINARY, &[&head, samples])
                    }
                    None => {
                        let frame = item.strip_prefix(b"data: ").unwrap_or(&item).trim_ascii_end();
                        out.send(over, TEXT, &[format!("{{\"id\":{id},\"seq\":{seq},\"missed\":{missed},\"frame\":").as_bytes(), frame, b"}"])
                    }
                };
                seq = seq.wrapping_add(1);
                sent
            }
            Next::Quiet => out.send(over, PING, &[]),
            Next::Over => {
                let why = "the radio stopped, or this reader was too slow";
                out.send(over, TEXT, &[json!({ "ended": { "id": id, "why": why } }).to_string().as_bytes()]);
                over.store(true, Ordering::SeqCst);
                false
            }
        };
        if !sent {
            return;
        }
    }
}

/// What a message asks, done; `Err` says why not.
fn asked(text: &[u8], out: &Arc<Out>, live: &mut HashMap<u32, Arc<AtomicBool>>, open: &Open, quiet: Duration) -> Result<(), Value> {
    let no = |id: &Value, why: String| json!({ "error": { "id": id, "why": why } });
    let none = Value::Null;
    let what: Value = serde_json::from_slice(text).map_err(|e| no(&none, format!("a message is JSON: {e}")))?;
    let number = |v: &Value| v.as_u64().and_then(|n| u32::try_from(n).ok());
    live.retain(|_, over| !over.load(Ordering::SeqCst));
    if let Some(id) = number(&what["unsubscribe"]) {
        let over = live.remove(&id).ok_or_else(|| no(&json!(id), "no such subscription".into()))?;
        let last = out.0.lock().unwrap_or_else(PoisonError::into_inner); // what is being sent goes first
        over.store(true, Ordering::SeqCst);
        drop(last);
        out.say(&json!({ "unsubscribed": id }));
        return Ok(());
    }
    let sub = &what["subscribe"];
    let id = number(&sub["id"]).ok_or_else(|| no(&none, "subscribe with an id, a whole number of yours, and a stream; or unsubscribe an id".into()))?;
    let no = |why: String| no(&json!(id), why);
    if live.contains_key(&id) {
        return Err(no("this id is in use".into()));
    }
    if live.len() >= MOST {
        return Err(no(format!("at most {MOST} subscriptions on one connection")));
    }
    let stream = sub["stream"].as_str().unwrap_or("frames");
    let opened = open(sub["bridge"].as_str().unwrap_or_default(), stream).map_err(no)?;
    let over = Arc::new(AtomicBool::new(false));
    live.insert(id, over.clone());
    out.say(&json!({ "subscribed": { "id": id, "stream": stream, "bridge": opened.bridge } }));
    let out = out.clone();
    std::thread::spawn(move || carry(&out, id, &opened, &over, quiet));
    Ok(())
}

/// Speaks with one reader until it leaves. `rest` came behind the handshake; `quiet` is how long nothing may
/// come from it before it is asked whether it is there, and twice that ends it.
pub fn speak(stream: TcpStream, rest: Vec<u8>, open: &Open, quiet: Duration) -> io::Result<()> {
    let out = Arc::new(Out(Mutex::new(stream.try_clone()?)));
    let mut live = HashMap::new();
    let idle = Idle { stream: stream.try_clone()?, out: out.clone(), quiet, asked: false };
    let mut from = io::Cursor::new(rest).chain(idle);
    let mut held: Option<Vec<u8>> = None;
    out.say(&json!({ "hello": { "protocol": PROTOCOL, "streams": STREAMS, "most": MOST } }));
    let code = loop {
        let got = match unpacked(&mut from) {
            Ok(got) => got,
            Err(code) => break code,
        };
        match (got.kind, held.is_some()) {
            (PING, _) => { out.send(&AtomicBool::new(false), PONG, &[&got.data]); }
            (PONG, _) => {}
            (CLOSE, _) => break 1000,
            (TEXT, false) | (0, true) => {
                let mut whole = held.take().unwrap_or_default();
                whole.extend(got.data);
                if whole.len() > MESSAGE_MAX {
                    break 1009;
                }
                if !got.last {
                    held = Some(whole);
                } else if let Err(why) = asked(&whole, &out, &mut live, open, quiet) {
                    out.say(&why);
                }
            }
            (BINARY, false) => break 1003, // a reader says nothing in binary
            _ => break 1002,
        }
    };
    if code > 0 {
        out.send(&AtomicBool::new(false), CLOSE, &[&code.to_be_bytes()]);
    }
    live.values().for_each(|over| over.store(true, Ordering::SeqCst));
    let _ = stream.shutdown(if code > 0 { Shutdown::Write } else { Shutdown::Both });
    Ok(())
}

/// The reader's side of the connection: silence for `quiet` asks whether it is there, silence again ends it.
struct Idle { stream: TcpStream, out: Arc<Out>, quiet: Duration, asked: bool }
impl Read for Idle {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.stream.set_read_timeout(Some(self.quiet))?;
        loop {
            match self.stream.read(buf) {
                Err(e) if matches!(e.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) && !self.asked => {
                    self.asked = true;
                    self.out.send(&AtomicBool::new(false), PING, &[]);
                }
                said => {
                    self.asked = false;
                    return said;
                }
            }
        }
    }
}
