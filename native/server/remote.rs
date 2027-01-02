//! The radio's side of a connection from anywhere: WebRTC to a page, HTTP to the radio beside it.
//!
//! It asks the rendezvous (rendezvous.rs) for callers and answers each with a direct, encrypted connection
//! through the NATs between them (ICE with STUN, and a relay where it is given one). It knows no hardware: it
//! reaches the radio as the web server does, by a bridge's HTTP API (gateway.rs), and offers a caller five
//! things and no address: the status, the tuning, the frames, the audio, and, with the key, a tune.
//!
//!   the channel `api`     {"n", "do": "hello" | "status" | "tuning" | "plan" | "tune", "update"?} -> {"n", "ok"} or
//!                         {"n", "error", "code"}
//!   the channel `frames`  frame/1 JSON, one message a frame, while it is open
//!   the channel `audio`   48 kHz stereo 16-bit PCM, BLOCK bytes a message, while it is open
//!   the channel `sound`   the same with the number of its first sample before each block (spectrum_core::sound), so that
//!                         a page knows which ones the line dropped; `hello` says `sound` where there is one
//!   the channel `again`   {"n", "run", "first", "count"} -> the blocks of that piece the radio still has, then
//!                         {"n", "now": {"run", "first", "at"}}: where its numbers stand, run 0 for not known. A piece is
//!                         what `sound` gave already or dropped: nothing from before the caller came
//!
//! The key never leaves the browser it is typed into. A caller proves to know it by an HMAC over the
//! fingerprint of its own end of the encrypted connection, so the proof is worth nothing to the rendezvous or
//! on another connection; the answer carries the radio's proof the same way.
//!
//! What a caller without the key learns is what WAVEGLASS_REMOTE_LISTEN=all gives everybody: the spectrum, the
//! sound, the public name, and, as with any direct connection, this network's public address. The addresses
//! inside the network go only to a caller with the main key. A guest (guests.rs) has a key of its own, which may tune or
//! only listen, may have an end and can be revoked, which ends the connection of who is here.
use std::collections::HashSet;
use std::future::pending;
use std::hash::{BuildHasher, RandomState};
use std::net::UdpSocket;
use std::ops::RangeInclusive;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use bytes::BytesMut;
use hmac::{Hmac, Mac};
use serde_json::{json, Map, Value};
use sha2::Sha256;
use spectrum_core::sound::{Cutter, Head, Parser, Piece, MEDIA};
use tokio::runtime::{Builder, Handle};
use tokio::sync::{watch, Semaphore};
use tokio::task::spawn_blocking;
use tokio::time::{sleep, timeout};
use ureq::Agent;
use waveglass_rhai::contract::check;
use webrtc::data_channel::{DataChannel, DataChannelEvent};
use webrtc::peer_connection::{
    PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler, RTCConfigurationBuilder, RTCIceConnectionState, RTCIceGatheringState, RTCIceServer,
    RTCPeerConnectionState, RTCSessionDescription,
};

use crate::drivers::{judged_on, rests, Gate, JUDGED};
use crate::gateway::{self, Bridge, Kind, Refused};
use crate::guests::Guests;
use crate::http::proxy;
use crate::log::Went;

/// Characters of a key: a proof can be tried offline by whoever holds one.
const KEY_MIN: usize = 16;
/// Characters of the secret the radio shows the rendezvous, at least.
const SECRET_MIN: usize = 32;
/// 20 ms of audio: whole samples of both sides, so a dropped block shifts nothing.
pub const BLOCK: usize = 3840;
/// The same in samples, and how many there are in a second.
const SAMPLES: u32 = 960;
const RATE: u32 = 48_000;
/// Bytes not yet sent on a channel: past it, what is live is dropped, not queued.
const BEHIND: usize = 256 * 1024;
/// How often the ways found so far are looked at.
const LOOK: Duration = Duration::from_millis(20);
/// Where a relay's credentials are asked for, unless told otherwise.
pub const RELAY_API: &str = "https://rtc.live.cloudflare.com/v1/turn/keys";
/// How long one caller's way through the relay may last.
pub const RELAY_TTL_S: u64 = 86400;

/// How long things take. The tests shorten them.
#[derive(Clone, Copy)]
pub struct Times {
    /// The rendezvous holds a question for 25 s.
    pub held: Duration,
    /// What the public address is waited for: a STUN server that does not answer keeps no caller waiting.
    pub stun: Duration,
    /// What all the ways, the one at the relay among them, are waited for.
    pub gather: Duration,
    /// A caller that has not connected by then is let go; its page gives up after 12 s.
    pub connect: Duration,
    /// A relay that does not answer keeps no connection from ending.
    pub close: Duration,
    /// After the rendezvous or the radio did not answer: the first pause and the longest.
    pub retry: (Duration, Duration),
    /// Without an answer by then the caller is answered without a relay.
    pub relay: Duration,
    /// A page that takes an answer no faster than this is not waited for: the channel ends, and it may open another.
    pub reply: Duration,
    /// How often a guest who is here is looked up again: a revoked key ends the connection.
    pub guest: Duration,
}
impl Default for Times {
    fn default() -> Self {
        let s = Duration::from_secs;
        Self { held: s(40), stun: s(2), gather: s(4), connect: s(14), close: s(5), retry: (s(2), s(60)), relay: s(5), reply: s(15), guest: s(2) }
    }
}

fn shows(line: &str, kind: &str) -> bool {
    line.trim_start().starts_with(kind)
}

/// The offer without the page's `.local` names. A browser hides its addresses at home behind them, and a page
/// elsewhere cannot be found by one: with a relay to meet at, nobody is looked for by name.
pub fn without_names(sdp: &str) -> String {
    sdp.split_inclusive('\n').filter(|l| !(l.starts_with("a=candidate:") && l.contains(".local "))).collect()
}

/// Whether the ways found so far are worth answering with, `past` after the search began: a public address and one at
/// the relay, each where one is asked for and until its time is over. An address of this machine that no STUN server
/// answers (a VPN's, a bridge's) else holds every caller up, although another has been answered.
pub fn enough(sdp: &str, stun: bool, relay: bool, past: Duration, times: &Times) -> bool {
    let has = |kind| sdp.lines().any(|l| l.starts_with("a=candidate:") && l.contains(kind));
    (!stun || has(" typ srflx") || past >= times.stun) && (!relay || has(" typ relay") || past >= times.gather)
}

/// A tuning as this door passes it on: whoever takes the radio over through it is somebody far away.
fn by_remote(update: &Value) -> Value {
    let mut update = update.clone();
    if update.get("take").is_some_and(|t| *t != json!(false)) {
        update["take"] = json!("remote");
    }
    update
}

/// What identifies one end of a connection: the hashes of its certificate.
fn fingerprints(sdp: &str) -> String {
    let mut all: Vec<_> = sdp.lines().filter(|l| shows(l, "a=fingerprint:")).map(str::trim).collect();
    all.sort_unstable();
    all.join("\n")
}

/// The proof that `side` (page or radio) knows the key, good for this connection alone.
pub fn proof(key: &str, side: &str, sdp: &str) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC takes a key of any length");
    mac.update(format!("waveglass {side}\n{}", fingerprints(sdp)).as_bytes());
    mac.finalize().into_bytes().iter().map(|b| format!("{b:02x}")).collect()
}

/// Whether both are the same, in a time that does not say where they differ.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

/// The answer without the addresses inside this network: its own candidates, what the outer ones say of them
/// (raddr), and the default address of each part.
pub fn public(sdp: &str) -> String {
    let mut out = String::new();
    for line in sdp.lines() {
        if line.starts_with("a=candidate:") {
            if line.contains(" typ host") {
                continue;
            }
            let mut hide = "";
            let words = line.split(' ').map(|word| {
                let shown = if hide.is_empty() { word } else { hide };
                hide = match word { "raddr" => "0.0.0.0", "rport" => "0", _ => "" };
                shown
            });
            out += &words.collect::<Vec<_>>().join(" ");
        } else {
            out += if line.starts_with("c=IN IP") { "c=IN IP4 0.0.0.0" } else { line };
        }
        out += "\r\n";
    }
    out
}

/// The first and the last, with a dash between, as the ports it names; "" as none, which leaves the choice to the system.
pub fn ports(text: &str) -> Result<Option<RangeInclusive<u16>>, String> {
    if text.is_empty() {
        return Ok(None);
    }
    let (first, last) = text.split_once('-').unwrap_or((text, text));
    match (first.parse(), last.parse()) {
        (Ok(first), Ok(last)) if first >= 1024 && first <= last => Ok(Some(first..=last)),
        _ => Err(format!("WAVEGLASS_REMOTE_PORTS is two ports from 1024 to 65535, as 60100-60199, not {text}")),
    }
}

/// The settings as an operator gives them.
#[derive(Clone, Default)]
pub struct Settings {
    /// The radio's HTTP API.
    pub radio: String,
    /// The address of the rendezvous.
    pub rendezvous: String,
    /// STUN servers, separated by commas.
    pub stun: String,
    /// The radio's id there.
    pub id: String,
    /// The radio's public name; its label when empty.
    pub name: String,
    /// Who may see and hear it: all or key.
    pub listen: String,
    /// How many at once.
    pub callers: String,
    /// The UDP ports it uses; any when empty.
    pub ports: String,
    /// What it shows the rendezvous, 32 characters or more. No caller learns it.
    pub secret: String,
    /// The owner's key, 16 characters or more. Empty only when `listen` is `all`: then nobody but a guest tunes.
    pub key: String,
    /// The file with the guests' keys (guests.rs); none when empty.
    pub guests: String,
    /// What the radio itself asks for before it tunes.
    pub token: String,
    /// The key to listen with, where the radio asks for one; "" for none.
    pub listen_key: String,
    /// The TURN service's address, such as [`RELAY_API`].
    pub relay_api: String,
    /// The id of the TURN key; empty for no relay. It goes together with `relay_token`.
    pub relay_key: String,
    /// That key's secret.
    pub relay_token: String,
}

/// Where a relay's credentials are asked for: the way for two networks that find no direct one, an address at a
/// TURN service, opened by the radio's side alone, so a page needs nothing for it. What passes is encrypted from
/// end to end.
struct Relay {
    at: String,
    token: String,
    agent: Agent,
}
impl Relay {
    /// The service with a credential for one caller, or none: then only a direct way is tried.
    fn servers(&self) -> Vec<RTCIceServer> {
        let asked = self.agent.post(&self.at).header("Authorization", format!("Bearer {}", self.token)).header("Content-Type", "application/json");
        let said = asked.send(json!({ "ttl": RELAY_TTL_S }).to_string()).map_err(|e| e.to_string());
        let given = said.and_then(|mut a| a.body_mut().with_config().limit(1 << 16).read_to_vec().map_err(|e| e.to_string()));
        let given = given.and_then(|raw| serde_json::from_slice::<Value>(&raw).map_err(|_| "no JSON".into()));
        let servers: Vec<_> = given.as_ref().ok().and_then(|g| g["iceServers"].as_array()).into_iter().flatten().filter_map(|s| {
            let urls = match &s["urls"] {
                Value::Array(all) => all.iter().filter_map(|u| u.as_str().map(String::from)).collect(),
                one => vec![one.as_str()?.to_owned()],
            };
            Some(RTCIceServer { urls, username: s["username"].as_str()?.into(), credential: s["credential"].as_str()?.into() })
        }).collect();
        if servers.is_empty() {
            crate::say!("remote: no relay for this caller: {}", given.err().unwrap_or("the service named none".into()));
        }
        servers
    }
}

/// The radio's questions to the rendezvous.
struct Rendezvous {
    base: String,
    secret: String,
    agent: Agent,
}
impl Rendezvous {
    /// What it says; Err(Some) when it refuses this radio, and asking again changes nothing.
    fn post(&self, act: &str, body: &Value) -> Result<Value, Option<String>> {
        let asked = self.agent.post(format!("{}{act}", self.base)).header("Authorization", format!("Bearer {}", self.secret));
        let mut said = asked.header("Content-Type", "application/json").send(body.to_string()).map_err(|_| None)?;
        let raw = said.body_mut().with_config().limit(1 << 17).read_to_vec().map_err(|_| None)?;
        let told = serde_json::from_slice::<Value>(&raw);
        match said.status().as_u16() {
            200..=299 if raw.is_empty() => Ok(Value::Null),
            200..=299 => told.map_err(|_| None),
            400 | 401 => Err(Some(told.ok().and_then(|t| t["error"].as_str().map(String::from)).unwrap_or("it does not say why".into()))),
            _ => Err(None),
        }
    }
}

/// Who a caller has proved to be.
enum Who {
    Anybody,
    Owner,
    /// A guest, by its key.
    Guest(String),
}

impl Who {
    /// Whose key it proved, as the page is told: the main one goes into no link for a guest (src/gear/share.js).
    fn key(&self) -> Option<&'static str> {
        match self {
            Who::Anybody => None,
            Who::Owner => Some("main"),
            Who::Guest(_) => Some("guest"),
        }
    }
}

/// The radio as callers get it: what is shown of it, and who may do what.
struct Host {
    bridge: Bridge,
    /// What a caller is told, once it is let in.
    about: Value,
    /// What the rendezvous is told, and by it everybody.
    public: Value,
    key: String,
    guests: Guests,
    token: String,
}
impl Host {
    /// Whose key a caller holds; refused when it needs one and has none.
    fn admit(&self, sdp: &str, given: &str) -> Result<Who, Refused> {
        if fingerprints(sdp).is_empty() { // it could be no encrypted connection, and a proof would prove nothing
            return Err(Refused::new(400, "that offer names no certificate"));
        }
        let proves = |key: &str| same(given, &proof(key, "page", sdp));
        if !self.key.is_empty() && proves(&self.key) {
            return Ok(Who::Owner);
        }
        match self.guests.who(proves) {
            Some(guest) => Ok(Who::Guest(guest.key)),
            None if self.about["listen"] == "key" => Err(Refused::new(401, "this radio needs its key")),
            None => Ok(Who::Anybody),
        }
    }

    /// Whether a caller may tune now. A guest is looked up at each question: a key can be revoked meanwhile.
    fn tunes(&self, who: &Who) -> bool {
        match who {
            Who::Anybody => false,
            Who::Owner => true,
            Who::Guest(key) => self.guests.still(key).is_some_and(|g| g.tune),
        }
    }

    /// The radio's status without its machine: no host name, kernel, service or serial number.
    fn status(&self) -> Result<Value, Refused> {
        fn kept(of: &Value, keys: &[&str]) -> Map<String, Value> {
            keys.iter().filter_map(|k| Some(((*k).to_owned(), of.get(k)?.clone()))).collect()
        }
        let said = self.bridge.status()?;
        let mut out = kept(&said, &["name", "revision", "simulated", "driver", "versions", "radio", "params", "limits", "job", "now"]);
        if let Some(limits) = out.get_mut("limits").and_then(Value::as_object_mut) {
            limits.remove("iq_rate");
        }
        let devices: Vec<_> = said["devices"].as_array().into_iter().flatten().map(|d| kept(d, &["driver", "label", "error"])).collect();
        out.extend([("devices".into(), json!(devices)), ("services".into(), json!({})), ("station".into(), self.about["name"].clone()), ("tune_needs_token".into(), json!(true))]);
        Ok(Value::Object(out))
    }

    /// A tuning as it may go on to the radio; most hold no switch, and then the radio need not be asked what it has.
    /// Another radio may answer at that address a moment later: a tuning whose meaning depends on the radio says what it was judged
    /// on, and the radio refuses it if it is not that one. A program older than this word refuses the word itself.
    fn allowed(&self, update: &Value) -> Result<Value, Refused> {
        if !Gate::Relay.asks(update) {
            return Ok(update.clone());
        }
        let said = self.bridge.status()?;
        let mut update = unpowered(&said, update)?;
        if rests(&update) {
            update[JUDGED] = json!(judged_on(&said));
        }
        Ok(update)
    }

    /// The answer to one question on the channel `api`.
    fn answer(&self, ask: &Value, who: &Who) -> Result<Value, Refused> {
        match ask["do"].as_str() {
            Some("hello") => Ok(json!({ "radio": self.about, "tune": self.tunes(who), "key": who.key(), "sound": 1 })),
            Some("status") => self.status(),
            Some("tuning") => self.bridge.tuning(),
            // what runs, or what a request would come to: nothing changes, so anybody may ask
            Some("plan") if ask["update"].is_object() => self.bridge.plan(&ask["update"]),
            Some("plan") => self.bridge.read("/api/plan"),
            // the newest only: the answer is one message
            Some("readings") => self.bridge.read("/api/readings?limit=100"),
            Some("tune") if !self.tunes(who) => Err(Refused::new(401, "tuning this radio needs its key")),
            Some("tune") if !ask["update"].is_object() => Err(Refused::new(400, "a tune carries what to change")),
            Some("tune") => {
                let tuned = self.bridge.tune(&by_remote(&self.allowed(&ask["update"])?), &if self.token.is_empty() { String::new() } else { format!("Bearer {}", self.token) });
                tuned.map_err(|no| if no.error == format!("unknown parameter: {JUDGED}") { Refused::new(403, "the program of this radio is older than the one that brings it here, so nothing is switched on from here: update it") } else { no })
            }
            _ => Err(Refused::new(400, "ask for hello, status, tuning, plan, readings or tune")),
        }
    }

    fn said(&self, text: &[u8], who: &Who) -> String {
        let ask = serde_json::from_slice::<Value>(text).unwrap_or_default();
        let Some(n) = ask.get("n") else {
            return json!({ "n": null, "error": "a question is a JSON object with n and do", "code": 400 }).to_string();
        };
        match self.answer(&ask, who) {
            Ok(ok) => json!({ "n": n, "ok": ok }),
            Err(no) => json!({ "n": n, "error": no.error, "code": no.status }),
        }.to_string()
    }
}

/// What a channel carries besides the questions.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Carries {
    Frames,
    Audio,
    /// The audio with its numbers.
    Sound,
    /// Pieces of it asked for again.
    Again,
}
/// The first block of sound a caller was given: nothing older is for them.
type Began = Arc<Mutex<Option<Head>>>;

/// The page's end of the connection, as it changes.
struct Line {
    went: Arc<Went>,
    host: Arc<Host>,
    who: Arc<Who>,
    state: watch::Sender<RTCPeerConnectionState>,
    gathered: watch::Sender<bool>,
    streams: Arc<Mutex<HashSet<Carries>>>,
    began: Began,
    reply: Duration,
}
#[async_trait::async_trait]
impl PeerConnectionEventHandler for Line {
    async fn on_ice_gathering_state_change(&self, state: RTCIceGatheringState) {
        self.gathered.send_replace(state == RTCIceGatheringState::Complete);
    }
    async fn on_ice_connection_state_change(&self, state: RTCIceConnectionState) {
        self.went.note("ice", state);
    }
    async fn on_connection_state_change(&self, state: RTCPeerConnectionState) {
        self.went.note("call", state);
        self.state.send_replace(state);
    }
    async fn on_data_channel(&self, channel: Arc<dyn DataChannel>) {
        let (host, who, streams, state, went, began, reply) = (self.host.clone(), self.who.clone(), self.streams.clone(), self.state.clone(), self.went.clone(), self.began.clone(), self.reply);
        tokio::spawn(async move {
            let kind = match channel.label().await.as_deref() {
                Ok("api") => None,
                Ok("frames") => Some(Carries::Frames),
                Ok("audio") => Some(Carries::Audio),
                Ok("sound") => Some(Carries::Sound),
                Ok("again") => Some(Carries::Again),
                _ => return drop(channel.close().await),
            };
            if kind.is_some_and(|k| !streams.lock().unwrap_or_else(PoisonError::into_inner).insert(k)) {
                return drop(channel.close().await); // one of each
            }
            let left = Arc::new(AtomicBool::new(false));
            while let Some(event) = channel.poll().await {
                match (event, kind) {
                    (DataChannelEvent::OnOpen, Some(Carries::Again)) => {}
                    (DataChannelEvent::OnMessage(asked), Some(Carries::Again)) => {
                        let Some((blocks, end)) = again(&host, &began, &asked.data).await else { continue };
                        // in order and whole: one question is under way at a time, so this is all that waits for the line
                        let sent = async { // it may have left
                            for block in blocks { let _ = channel.send(BytesMut::from(&block[..])).await; }
                            let _ = channel.send_text(&end).await;
                        };
                        if timeout(reply, sent).await.is_err() {
                            drop(channel.close().await);
                            break;
                        }
                    }
                    (DataChannelEvent::OnOpen, Some(kind)) => {
                        let (host, channel, left, began, on) = (host.clone(), channel.clone(), left.clone(), began.clone(), Handle::current());
                        thread::spawn(move || pump(&host, kind, &*channel, &left, &began, &on));
                    }
                    (DataChannelEvent::OnOpen, None) => went.opened(),
                    (DataChannelEvent::OnMessage(asked), None) => {
                        let (host, channel, who) = (host.clone(), channel.clone(), who.clone());
                        tokio::spawn(async move {
                            let said = spawn_blocking(move || host.said(&asked.data, &who)).await.unwrap_or_default();
                            // it may have left, and one that is there and takes nothing ends here as with the other channels
                            if timeout(reply, channel.send_text(&said)).await.is_err() {
                                drop(channel.close().await);
                            }
                        });
                    }
                    (DataChannelEvent::OnClosing | DataChannelEvent::OnClose, _) => break,
                    _ => {}
                }
            }
            left.store(true, SeqCst);
            match kind {
                Some(kind) => drop(streams.lock().unwrap_or_else(PoisonError::into_inner).remove(&kind)),
                // a page keeps this one for as long as it is there; the connection itself would be missed 30 s later
                None => drop(state.send_replace(RTCPeerConnectionState::Closed)),
            }
        });
    }
}

/// A stream of the radio to the channel, in a thread: the radio's side blocks. The page is told of its end by the
/// channel's end.
fn pump(host: &Host, kind: Carries, channel: &dyn DataChannel, left: &AtomicBool, began: &Began, on: &Handle) {
    if kind == Carries::Sound {
        sound(host, channel, left, began, on);
        return drop(on.block_on(channel.close()));
    }
    let mut rest = Vec::new();
    for item in host.bridge.stream(if kind == Carries::Frames { Kind::Frames } else { Kind::Audio }).into_iter().flatten() {
        if left.load(SeqCst) {
            return;
        }
        let Some(item) = item else { continue };
        // a message there is no room for is dropped: what is live is worth nothing later
        if kind == Carries::Frames {
            let _ = on.block_on(channel.try_send_text(&String::from_utf8_lossy(&item)));
            continue;
        }
        rest.extend(item);
        let whole = rest.len() - rest.len() % BLOCK;
        for block in rest.drain(..whole).collect::<Vec<_>>().chunks(BLOCK) {
            let _ = on.block_on(channel.try_send(BytesMut::from(block)));
        }
    }
    let _ = on.block_on(channel.close());
}

/// The sound with its numbers. A block without room is dropped as ever: the next one says that it is missing.
fn sound(host: &Host, channel: &dyn DataChannel, left: &AtomicBool, began: &Began, on: &Handle) {
    let Ok(from) = host.bridge.numbered(Kind::Audio) else { return };
    let (mut parser, mut cutter) = (Parser::new(from.media(), RATE), Cutter::new(SAMPLES, RATE));
    for item in from {
        // looked at with each word of the radio, one that nothing came among them: a guest who leaves while nobody speaks
        // would hold the radio for ever
        if left.load(SeqCst) {
            return;
        }
        // what is no numbered sound has no next block either: the channel ends, and the page opens another
        let Some(blocks) = parser.push(&item.unwrap_or_default(), 0) else { return };
        for block in blocks.iter().flat_map(|b| cutter.take(b)) {
            began.lock().unwrap_or_else(PoisonError::into_inner).get_or_insert_with(|| Head::read(&block).unwrap_or_default());
            let _ = on.block_on(channel.try_send(BytesMut::from(&block[..])));
        }
    }
}
/// The answer to one question on the channel `again`: the blocks there are, and the end, which names the question.
async fn again(host: &Arc<Host>, began: &Began, asked: &[u8]) -> Option<(Vec<Vec<u8>>, String)> {
    let ask = serde_json::from_slice::<Value>(asked).unwrap_or_default();
    let of = |name: &str| ask[name].as_u64().unwrap_or_default();
    let piece = Piece::asked(&format!("run={}&first={}&count={}", of("run"), of("first"), of("count")))?;
    let from = *began.lock().unwrap_or_else(PoisonError::into_inner);
    let there = match from.and_then(|from| piece.since(&from)) {
        Some(piece) => {
            let host = host.clone();
            spawn_blocking(move || host.bridge.again(piece)).await.ok().and_then(Result::ok).unwrap_or_default()
        }
        None => Vec::new(),
    };
    let blocks = Parser::new(MEDIA, RATE).push(&there, 0).unwrap_or_default();
    let mut cutter = Cutter::new(SAMPLES, RATE);
    let now = blocks.iter().filter_map(|b| Head::read(b)).rfind(|h| h.count == 0).unwrap_or_default();
    let mut whole = blocks.iter().flat_map(|b| cutter.take(b)).collect::<Vec<_>>();
    whole.extend(cutter.rest());
    Some((whole, json!({ "n": ask["n"], "now": { "run": now.run, "first": now.first, "at": now.at } }).to_string()))
}

/// A tuning without the voltage on the antenna, for a radio that says `said` of itself: a key to a radio over the
/// internet is made to be passed on in a link, so what does that is turned on at the radio itself. Who may tune turns
/// a switch off, and what stands already stays out of what is asked.
pub fn unpowered(said: &Value, update: &Value) -> Result<Value, Refused> {
    Gate::Relay.judge(said, update).map_err(|held| {
        let (status, why) = held.answer(403, |label| format!("{label}: only at the radio itself, it can damage what is connected"));
        Refused::new(status, why)
    })
}

/// Answers every caller the rendezvous brings.
pub struct Reception {
    host: Arc<Host>,
    desk: Rendezvous,
    stun: Vec<String>,
    ports: Option<RangeInclusive<u16>>,
    relay: Option<Relay>,
    room: Arc<Semaphore>,
    kept: Arc<Semaphore>,
    times: Times,
}

impl Reception {
    /// The reception of the radio in the settings, once the radio answers.
    pub fn new(s: &Settings, times: Times) -> Result<Self, String> {
        let need = |ok: bool, why: String| if ok { Ok(()) } else { Err(why) };
        need(!s.rendezvous.is_empty(), "WAVEGLASS_RENDEZVOUS says where the rendezvous runs: server/remote.json names no public one".into())?;
        need(!s.id.is_empty(), "WAVEGLASS_REMOTE_ID names this radio at the rendezvous".into())?;
        need(matches!(s.listen.as_str(), "all" | "key"), format!("WAVEGLASS_REMOTE_LISTEN is all or key, not {}", s.listen))?;
        need(s.secret.len() >= SECRET_MIN, format!("WAVEGLASS_REMOTE_SECRET must have at least {SECRET_MIN} characters"))?;
        need(s.key.len() >= KEY_MIN || s.key.is_empty() && s.listen == "all", format!("WAVEGLASS_REMOTE_KEY must have at least {KEY_MIN} characters"))?;
        need(s.relay_key.is_empty() == s.relay_token.is_empty(), "WAVEGLASS_RELAY_KEY and WAVEGLASS_RELAY_TOKEN go together: the id of a TURN key and its secret".into())?;
        if s.listen == "all" && !s.listen_key.is_empty() {
            crate::complain!("remote: WAVEGLASS_REMOTE_LISTEN=all lets every caller of the rendezvous listen to a radio that asks for a key; WAVEGLASS_REMOTE_LISTEN=key lets in only who has WAVEGLASS_REMOTE_KEY or a guest's key");
        }
        let callers = s.callers.parse().ok().filter(|n| (1..=1000).contains(n)).ok_or("WAVEGLASS_REMOTE_CALLERS is a number from 1 to 1000")?;
        let ports = ports(&s.ports)?;
        let bridge = Bridge::new(&s.radio, "beside this program", true, false, &gateway::Times::default())?.listening(&s.listen_key);
        let status = loop {
            match bridge.status() {
                Ok(status) => break status,
                Err(no) => crate::say!("remote: {}; asking again", no.error),
            }
            thread::sleep(times.retry.0);
        };
        let (about, public) = describe(s, &bridge.about()?, &status["limits"])?;
        crate::say!("remote: {} waits for callers at {} (listen: {})", public["name"].as_str().unwrap_or(""), s.rendezvous, s.listen);
        let agent = |at: &str, within, plain| Agent::config_builder().user_agent("waveglass/1").proxy(proxy(at)).timeout_global(Some(within)).http_status_as_error(plain).build().into();
        Ok(Self {
            host: Arc::new(Host { bridge, about, public, key: s.key.clone(), guests: Guests::new(&s.guests), token: s.token.clone() }),
            desk: Rendezvous { base: format!("{}/radios/{}/", s.rendezvous.trim_end_matches('/'), s.id), secret: s.secret.clone(), agent: agent(&s.rendezvous, times.held, false) },
            stun: s.stun.split(',').filter(|u| !u.is_empty()).map(String::from).collect(),
            ports,
            relay: (!s.relay_key.is_empty()).then(|| Relay {
                at: format!("{}/{}/credentials/generate-ice-servers", s.relay_api.trim_end_matches('/'), s.relay_key), token: s.relay_token.clone(), agent: agent(&s.relay_api, times.relay, true),
            }),
            room: Arc::new(Semaphore::new(callers)),
            kept: Arc::new(Semaphore::new(1)),
            times,
        })
    }

    /// A connection for one caller, on a port of the range: the first free one from a place taken by chance.
    async fn open(&self, line: Arc<Line>, relay: Vec<RTCIceServer>) -> Result<Arc<dyn PeerConnection>, String> {
        let mut servers = relay;
        if !self.stun.is_empty() {
            servers.push(RTCIceServer { urls: self.stun.clone(), ..Default::default() });
        }
        let all: Vec<u16> = self.ports.clone().map_or(vec![0], Iterator::collect);
        let first = RandomState::new().hash_one(0) as usize;
        let mut why = String::new();
        for i in 0..all.len() {
            let port = all[(first % all.len() + i) % all.len()];
            // the library is content with one family of addresses where the other's port is taken
            if let Err(e) = UdpSocket::bind(("0.0.0.0", port)) {
                why = format!("port {port}: {e}");
                continue;
            }
            let made = PeerConnectionBuilder::new().with_configuration(RTCConfigurationBuilder::new().with_ice_servers(servers.clone()).build())
                .with_handler(line.clone()).with_data_channel_send_buffer_limit(BEHIND)
                .with_udp_addrs(vec![format!("0.0.0.0:{port}"), format!("[::]:{port}")]).build().await;
            why = match made { Ok(pc) => return Ok(Arc::new(pc)), Err(e) => e.to_string() };
        }
        Err(why)
    }

    /// The answer to an offer. The addresses inside this network are for the owner alone.
    async fn answer(&self, pc: &dyn PeerConnection, sdp: &str, who: &Who, relayed: bool, gathered: watch::Receiver<bool>) -> Result<Value, String> {
        let said = async {
            pc.set_remote_description(RTCSessionDescription::offer(sdp.into())?).await?;
            let answer = pc.create_answer(None).await?;
            pc.set_local_description(answer).await?;
            let (began, asks) = (Instant::now(), relayed || !self.stun.is_empty());
            loop {
                let (now, past) = (pc.local_description().await, began.elapsed());
                let found = asks && now.as_ref().is_some_and(|d| enough(&d.sdp, !self.stun.is_empty(), relayed, past, &self.times));
                if found || *gathered.borrow() || past >= self.times.gather {
                    return Ok::<_, webrtc::error::Error>(pc.local_description().await);
                }
                sleep(LOOK).await;
            }
        };
        let sdp = said.await.map_err(|e| e.to_string())?.ok_or("no answer")?.sdp;
        Ok(match who {
            Who::Owner => json!({ "proof": proof(&self.host.key, "radio", &sdp), "sdp": sdp }),
            Who::Guest(key) => json!({ "proof": proof(key, "radio", &sdp), "sdp": public(&sdp) }),
            Who::Anybody => json!({ "sdp": public(&sdp) }),
        })
    }

    /// Until a guest's key opens nothing any more; for anybody else, never.
    async fn revoked(&self, who: &Who) {
        let Who::Guest(key) = who else { return pending().await };
        while self.host.guests.still(key).is_some() {
            sleep(self.times.guest).await;
        }
    }

    /// One caller, from the call to its leaving.
    async fn take(self: Arc<Self>, call: Value) {
        let tell = |said: Value| {
            let me = self.clone();
            let mut said = said;
            said["call"] = call["call"].clone();
            async move { spawn_blocking(move || me.desk.post("answer", &said)).await.is_ok_and(|told| told.is_ok()) }
        };
        let sdp = call["sdp"].as_str().unwrap_or("");
        let who = match self.host.admit(sdp, call["proof"].as_str().unwrap_or("")) {
            Ok(who) => Arc::new(who),
            Err(no) => {
                tell(json!({ "error": no.error, "code": no.status })).await;
                return;
            }
        };
        // strangers cannot fill the radio to the last place: one is kept for who holds the key
        let kept = if matches!(*who, Who::Owner) { self.kept.clone().try_acquire_owned().ok() } else { None };
        let Some(_place) = kept.or_else(|| self.room.clone().try_acquire_owned().ok()) else {
            tell(json!({ "error": "as many listeners as this radio takes: try again later", "code": 429 })).await;
            return;
        };
        let me = self.clone();
        let relay = spawn_blocking(move || me.relay.as_ref().map(Relay::servers).unwrap_or_default()).await.unwrap_or_default();
        let ((state, mut now), (gathered, all)) = (watch::channel(RTCPeerConnectionState::New), watch::channel(false));
        let relayed = relay.iter().any(|s| s.urls.iter().any(|u| u.starts_with("turn")));
        let went = Arc::new(Went::default());
        let line = Arc::new(Line { went: went.clone(), host: self.host.clone(), who: who.clone(), state, gathered, streams: Arc::default(), began: Arc::default(), reply: self.times.reply });
        let pc = match self.open(line, relay).await {
            Ok(pc) => pc,
            Err(why) => {
                crate::say!("remote: no connection could be opened: {why}");
                tell(json!({ "error": "the radio's side cannot open a connection now", "code": 503 })).await;
                return;
            }
        };
        let said = self.answer(&*pc, &if relayed { without_names(sdp) } else { sdp.into() }, &who, relayed, all).await;
        let answer = said.as_ref().ok().map(|a| a["sdp"].as_str().unwrap_or("").to_owned()); // else the fault is the caller's
        let told = tell(said.unwrap_or_else(|_| json!({ "error": "that offer cannot be answered", "code": 400 }))).await;
        use RTCPeerConnectionState::{Closed, Connected, Failed};
        if !told {
            went.note("rendezvous", "took no answer");
        }
        if answer.is_some() && told && timeout(self.times.connect, now.wait_for(|s| matches!(s, Connected | Failed | Closed))).await.is_ok() {
            tokio::select! {
                _ = now.wait_for(|s| matches!(s, Failed | Closed)) => {}
                () = self.revoked(&who) => {}
            }
        }
        if let Some(why) = answer.and_then(|answer| went.unopened(sdp, &answer)) {
            crate::say!("remote: {why}");
        }
        let _ = timeout(self.times.close, pc.close()).await;
    }

    /// Runs for as long as the rendezvous knows this radio; returns why it no longer does.
    pub fn run(self) -> String {
        let me = Arc::new(self);
        let on = match Builder::new_multi_thread().enable_all().build() {
            Ok(on) => on,
            Err(e) => return e.to_string(), // untested: a system without threads
        };
        let why = on.block_on(async {
            let (first, longest) = me.times.retry;
            let mut pause = first;
            let mut says = me.host.public.clone();
            loop {
                let (asking, now) = (me.clone(), says.clone());
                match spawn_blocking(move || asking.desk.post("wait", &now)).await.unwrap_or(Err(None)) {
                    Err(Some(why)) => {
                        let Some(fewer) = older(&says, &why) else { return why };
                        crate::say!("remote: the rendezvous is older than this radio ({why}): it is told of {} alone", fewer["modes"]);
                        says = fewer;
                        continue;
                    }
                    Err(None) => {
                        sleep(pause.mul_f64(0.7 + 0.6 * (RandomState::new().hash_one(0) as f64 / u64::MAX as f64))).await;
                        pause = longest.min(pause * 2);
                        continue;
                    }
                    Ok(call) if call.is_object() => drop(tokio::spawn(me.clone().take(call))),
                    Ok(_) => {}
                }
                pause = first;
            }
        });
        on.shutdown_background();
        format!("the rendezvous refuses this radio: {why}")
    }
}

/// What a rendezvous from before the sidebands takes: its schema names three receivers and refuses a radio that says
/// more. Only its list of radios is then shorter; a caller is told every receiver by the radio itself. None where it
/// refuses something else, or was told of these three alone.
pub fn older(about: &Value, why: &str) -> Option<Value> {
    let known = |m: &&Value| ["wfm", "nfm", "am"].iter().any(|k| **m == *k);
    let all = about["modes"].as_array().filter(|_| why.contains("modes"))?;
    let kept: Vec<_> = all.iter().filter(known).cloned().collect();
    if kept.is_empty() || kept.len() == all.len() {
        return None;
    }
    let mut fewer = about.clone();
    fewer["modes"] = kept.into();
    Some(fewer)
}

/// What this radio says of itself to who is let in, and what in public, both held to the schema. They are the same but for a
/// radio where listening needs a key: in public it has its id and the name its owner chose, and not what it is or receives.
fn describe(s: &Settings, about: &Value, limits: &Value) -> Result<(Value, Value), String> {
    let covers: Vec<_> = limits["freq"].as_array().into_iter().flatten().filter_map(Value::as_f64).map(|hz| hz / 1e6).collect();
    let modes: Vec<_> = limits["modes"].as_object().into_iter().flat_map(Map::keys).collect();
    let said = json!({
        "schema": "waveglass-remote-radio/1", "id": s.id, "name": if s.name.is_empty() { about["device"].clone() } else { json!(s.name) }, "driver": about["driver"],
        "device": about["device"], "simulated": about["simulated"], "covers": covers, "modes": modes, "listen": s.listen, "tune": "key",
    });
    let schema = serde_json::from_str(include_str!("../../server/remote-radio.schema.json")).map_err(|e| e.to_string())?;
    check(&said, &schema, "the radio")?;
    if s.listen_key.is_empty() {
        return Ok((said.clone(), said));
    }
    let public = json!({ "schema": said["schema"], "id": s.id, "name": if s.name.is_empty() { &s.id } else { &s.name }, "listen": s.listen, "tune": "key" });
    check(&public, &schema, "the radio").map(|()| (said, public))
}
