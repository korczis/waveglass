//! A radio's sound over a line that loses packets: a radio made of plain sockets, the real rendezvous and the real
//! side of the radio (remote.rs), a WebRTC peer in the page's place, and between the two a relay on this machine that
//! loses and delays packets by a seed. What stands in the page's place asks for what it
//! misses by the same rules as src/whole.js, but it is not that code:
//! test/whole.test.mjs drives the page's own.
//! tests/whole.rs holds it to its promise; examples/whole.rs says what a line of one's choice makes of it.
use std::collections::{BinaryHeap, VecDeque};
use std::cmp::Reverse;
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::{sleep, spawn};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use spectrum_core::sound::{holes, joined, split, Gap, Head, Numbers, Piece, Store, Whole, MEDIA, SAMPLE};
use tokio::runtime::Runtime;
use tokio::sync::watch;
use tokio::time::timeout;
use waveglass::http::{digest, Server};
use waveglass::remote::{proof, Reception, Settings, Times};
use waveglass::rendezvous::{self, Desk};
use webrtc::data_channel::{DataChannel, DataChannelEvent, RTCDataChannelInit};
use webrtc::peer_connection::{PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler, RTCIceGatheringState, RTCSessionDescription};

const KEY: &str = "an invented key of a test";
const SECRET: &str = "an invented secret of a test, which is long enough";
const RATE: u32 = 48_000;
/// 20 ms.
const BLOCK: u32 = 960;
/// As src/whole.js has them.
const PIECE: u32 = 4_800;
const PIECE_MOST: u32 = 19_200;
const SLOW: Duration = Duration::from_millis(200);
const CALM: Duration = Duration::from_millis(500);
const LATE: Duration = Duration::from_millis(300);
const FILE: Duration = Duration::from_secs(2);
const FLOWS: Duration = Duration::from_millis(300);
const GONE: Duration = Duration::from_secs(3);
/// How often it is asked how late the machine is.
const TICK: Duration = Duration::from_millis(20);
/// When a pause begins, after the first recorded block.
const PAUSED: Duration = Duration::from_secs(2);

/// A line and what is done on it.
#[derive(Clone, Copy)]
pub struct Case {
    /// The share of packets lost, and how many in a row on average.
    pub loss: f64,
    pub run: f64,
    /// One way, from and to, in ms.
    pub delay: (f64, f64),
    /// Nothing passes for so long, from 2 s after the first recorded block on.
    pub pause: Duration,
    /// From 2 s on the recorder is not given the live blocks for so long, though they came: there is much to ask for, and
    /// the connection has lost nothing. The listener has them.
    pub withheld: Duration,
    /// The recording goes on until the sound has been back for so many seconds after the pause, or a minute has passed.
    pub after: f64,
    /// For how long it is recorded, and how long it is waited for a piece after that.
    pub seconds: f64,
    pub patience: Duration,
    /// How much sound the radio keeps.
    pub keeps: Duration,
    /// Whether what is missing is asked for again: without it the live sound is all there is.
    pub again: bool,
    /// The largest piece asked for, in samples.
    pub most: u32,
    /// Bytes a second the line takes, if there is a bound.
    pub takes: Option<f64>,
    pub seed: u64,
}
impl Default for Case {
    fn default() -> Self {
        Self { loss: 0.0, run: 1.0, delay: (5.0, 15.0), pause: Duration::ZERO, withheld: Duration::ZERO, after: 0.0, seconds: 6.0, patience: Duration::from_secs(15), keeps: Duration::from_secs(60), again: true, most: PIECE_MOST, takes: None, seed: 1 }
    }
}
/// What became of it.
pub struct Got {
    /// The recording, and the samples the radio made in its time: also those at its end, where nothing came any more.
    pub whole: Whole,
    pub sent: Vec<u8>,
    /// Samples the live sound did not bring the recorder, and those asked for again.
    pub lost: u64,
    pub asked: u64,
    /// The largest piece of them.
    pub largest: u32,
    /// The most samples the radio kept, and the most its side may keep.
    pub held: u64,
    pub room: u64,
    /// How long after the end of the pause the first live block came, in seconds; None where none did.
    pub back: Option<f64>,
    /// Seconds of the recording, and those in which a listener of the live sound heard nothing: of all of it (0.6 s of
    /// them the player's first filling), and of the last `after` seconds, when the sound was back.
    pub lasted: f64,
    pub silent: f64,
    pub silent_after: f64,
    /// Second by second: live blocks that came, and packets that passed the line, both ways.
    pub blocks: Vec<u32>,
    pub flow: Vec<u32>,
    pub packets: (u64, u64),
    /// How much later than asked for a thread and a task beside all this woke, every 20 ms: the latest of 100, and the latest.
    pub late: (Duration, Duration),
}

/// The time of the day, in microseconds.
fn day() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_micros() as u64
}
/// The samples of a number: no two within a day are alike.
fn made(first: u64, count: u32) -> Vec<u8> {
    (first..first + u64::from(count)).flat_map(|n| (n as u32 ^ 0x5A5A_1234).to_le_bytes()).collect()
}
struct Radio {
    at: String,
    store: Arc<Mutex<Store<Vec<u8>>>>,
    held: Arc<AtomicU64>,
    asked: Arc<AtomicU64>,
}
impl Radio {
    /// The number its next sample gets.
    fn stands(&self) -> u64 {
        Head::read(&self.store.lock().unwrap().answer(Piece { run: 0, first: 0, count: 1 })).unwrap().first
    }
}
fn radio(room: u64) -> Radio {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let r = Radio { at: format!("http://{}", listener.local_addr().unwrap()), store: Arc::new(Mutex::new(Store::new(room, RATE))), held: Arc::default(), asked: Arc::default() };
    let (store, held, asked) = (r.store.clone(), r.held.clone(), r.asked.clone());
    spawn(move || for s in listener.incoming() {
        let (store, held, asked) = (store.clone(), held.clone(), asked.clone());
        spawn(move || serve(s.unwrap(), &store, &held, &asked));
    });
    r
}
fn serve(mut to: TcpStream, store: &Mutex<Store<Vec<u8>>>, held: &AtomicU64, asked: &AtomicU64) {
    let mut from = BufReader::new(to.try_clone().unwrap());
    let mut head = String::new();
    while from.read_line(&mut head).unwrap_or(0) > 2 {}
    let path = head.split(' ').nth(1).unwrap_or("").to_owned();
    let says = |to: &mut TcpStream, kind: &str| to.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nConnection: close\r\n\r\n").as_bytes());
    if let Some(piece) = path.strip_prefix("/api/audio/again?").and_then(Piece::asked) {
        asked.fetch_add(piece.count.into(), SeqCst);
        let _ = says(&mut to, MEDIA);
        let _ = to.write_all(&store.lock().unwrap().answer(piece));
        return;
    }
    if path == "/api/audio?numbered=1" {
        let _ = says(&mut to, MEDIA);
        let (mut numbers, began) = (Numbers::new(RATE, 9), Instant::now());
        for n in 0_u64.. {
            sleep((began + Duration::from_millis(20 * n)).saturating_duration_since(Instant::now()));
            let block = numbers.block(&made(n * u64::from(BLOCK), BLOCK), day());
            let mut kept = store.lock().unwrap();
            kept.put(block.clone());
            kept.here(numbers.here(day()));
            held.fetch_max(kept.held(), SeqCst);
            drop(kept);
            if to.write_all(&block).is_err() { return; }
        }
    }
    let _ = says(&mut to, "application/json");
    let said = match path.as_str() {
        "/api/bridges" => json!({ "bridges": [{ "id": "b1", "name": "Bench", "driver": "sim", "device": "Simulated radio", "simulated": true, "frame": "frame/1", "tune_needs_token": false }] }),
        _ => json!({ "limits": { "freq": [1_000_000, 6_000_000_000_u64], "modes": { "wfm": {} } } }),
    };
    let _ = to.write_all(said.to_string().as_bytes());
}

/// Marsaglia's xorshift: the same losses and delays for the same seed.
struct Dice(u64);
impl Dice {
    /// A small seed gives small numbers at first, and every line would begin with a loss: its bits are spread.
    fn new(seed: u64) -> Self {
        let mut dice = Self(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
        (0..8).for_each(|_| { dice.next(); });
        dice
    }
    fn next(&mut self) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as f64 / (1_u64 << 53) as f64
    }
}
struct Net {
    case: Case,
    /// Since when the line is as bad as it is asked to be.
    bad: Mutex<Option<Instant>>,
    ends: AtomicBool,
    packets: AtomicU64,
    lost: AtomicU64,
    /// Those that passed, second by second.
    flow: Mutex<Vec<u32>>,
}
/// Where something happens, second by second.
fn count(each: &mut Vec<u32>, at: Duration) {
    let second = at.as_secs() as usize;
    if each.len() <= second { each.resize(second + 1, 0); }
    each[second] += 1;
}
/// One way: what `from` hears goes to `there` through `out`, later or never, and in its order.
fn way(net: Arc<Net>, from: UdpSocket, out: UdpSocket, there: SocketAddr, seed: u64) {
    let (put, get) = mpsc::channel::<(Instant, Vec<u8>)>();
    spawn(move || {
        let (mut waiting, mut n) = (BinaryHeap::new(), 0_u64);
        loop {
            let now = Instant::now();
            while waiting.peek().is_some_and(|Reverse((at, _, _)): &Reverse<(Instant, u64, Vec<u8>)>| *at <= now) {
                let _ = waiting.pop().map(|Reverse((_, _, data))| out.send_to(&data, there));
            }
            let wait = waiting.peek().map_or(Duration::from_secs(1), |Reverse((at, _, _))| at.saturating_duration_since(now));
            match get.recv_timeout(wait) {
                Ok((at, data)) => { n += 1; waiting.push(Reverse((at, n, data))); }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
            }
        }
    });
    from.set_read_timeout(Some(Duration::from_millis(500))).unwrap();
    spawn(move || {
        let (mut dice, mut buf, mut losing, mut last, c) = (Dice::new(seed), [0; 2048], false, Instant::now(), net.case);
        while !net.ends.load(SeqCst) {
            let Ok((n, _)) = from.recv_from(&mut buf) else { continue };
            let mut at = Instant::now();
            if let Some(since) = *net.bad.lock().unwrap() {
                net.packets.fetch_add(1, SeqCst);
                let (chance, late) = (dice.next(), dice.next());
                let into = since.elapsed();
                let paused = (PAUSED..PAUSED + c.pause).contains(&into);
                // a run ends with 1/run, and begins so often that the share lost is the one asked for
                losing = chance < if losing { 1.0 - 1.0 / c.run } else { c.loss / c.run / (1.0 - c.loss) };
                if losing || paused { net.lost.fetch_add(1, SeqCst); continue; }
                at += Duration::from_secs_f64((c.delay.0 + late * (c.delay.1 - c.delay.0)) / 1000.0);
                // what the line cannot take at once waits, 200 ms of it at most: past that it is lost
                let free = last + c.takes.map_or(Duration::ZERO, |rate| Duration::from_secs_f64(n as f64 / rate));
                if c.takes.is_some() && free > at + Duration::from_millis(200) { net.lost.fetch_add(1, SeqCst); continue; }
                at = at.max(free);
                last = at;
                count(&mut net.flow.lock().unwrap(), into);
            }
            if put.send((at, buf[..n].to_vec())).is_err() { return; }
        }
    });
}
/// The description with the relay as its only way, and the way it named itself: an address of this machine, since the
/// library opens no socket on the loopback. What is sent there does not leave the machine.
fn through(sdp: &str, relay: u16) -> (String, SocketAddr) {
    let (mut named, mut out) = (None, Vec::new());
    for l in sdp.lines() {
        let words: Vec<_> = l.split(' ').collect();
        if !l.starts_with("a=candidate:") { out.push(l.to_owned()); continue; }
        if named.is_some() || !words[4].contains('.') { continue; }
        named = Some(SocketAddr::new(words[4].parse().unwrap(), words[5].parse().unwrap()));
        out.push(format!("a=candidate:1 1 udp 2130706431 {} {relay} typ host", words[4]));
    }
    (out.join("\r\n") + "\r\n", named.expect("a way over IPv4"))
}
struct Gathered(watch::Sender<bool>);
#[async_trait::async_trait]
impl PeerConnectionEventHandler for Gathered {
    async fn on_ice_gathering_state_change(&self, state: RTCIceGatheringState) {
        self.0.send_replace(state == RTCIceGatheringState::Complete);
    }
}

/// A recording over such a line.
pub fn recorded(case: Case) -> Got {
    let room = (case.keeps.as_secs_f64() * f64::from(RATE)) as u64;
    let radio = radio(room);
    let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
    let desk = Arc::new(Desk::new(&format!("attic:{}", digest(SECRET)), rendezvous::Times::default()).unwrap());
    let base = format!("http://{}", server.addr());
    spawn({ let server = server.clone(); move || rendezvous::serve(&server, desk) });
    let settings = Settings { radio: radio.at.clone(), rendezvous: base.clone(), id: "attic".into(), listen: "all".into(), callers: "4".into(), secret: SECRET.into(), key: KEY.into(), ..Settings::default() };
    let reception = Reception::new(&settings, Times::default()).unwrap();
    spawn(move || reception.run());
    let net = Arc::new(Net { case, bad: Mutex::default(), ends: AtomicBool::new(false), packets: AtomicU64::new(0), lost: AtomicU64::new(0), flow: Mutex::default() });
    let on = Runtime::new().unwrap();
    let ticks = Arc::new(Mutex::new(Vec::new()));
    let ticking = |net: Arc<Net>, ticks: Arc<Mutex<Vec<Duration>>>| move |from: Instant| { ticks.lock().unwrap().push(from.elapsed().saturating_sub(TICK)); !net.ends.load(SeqCst) };
    let (thread, task) = (ticking(net.clone(), ticks.clone()), ticking(net.clone(), ticks.clone()));
    spawn(move || loop { let from = Instant::now(); sleep(TICK); if !thread(from) { return; } });
    on.spawn(async move { loop { let from = Instant::now(); tokio::time::sleep(TICK).await; if !task(from) { return; } } });
    let Heard { live, again, largest, tail, back, over } = on.block_on(async {
        let (tell, mut all) = watch::channel(false);
        let pc = PeerConnectionBuilder::new().with_handler(Arc::new(Gathered(tell))).with_udp_addrs(vec!["0.0.0.0:0"]).build().await.unwrap();
        let api = pc.create_data_channel("api", None).await.unwrap();
        pc.set_local_description(pc.create_offer(None).await.unwrap()).await.unwrap();
        all.wait_for(|a| *a).await.unwrap();
        let offer = pc.local_description().await.unwrap().sdp;
        let (page, far) = (UdpSocket::bind("0.0.0.0:0").unwrap(), UdpSocket::bind("0.0.0.0:0").unwrap());
        let (offered, mine) = through(&offer, far.local_addr().unwrap().port());
        let call = json!({ "sdp": offered, "proof": proof(KEY, "page", &offered) }).to_string();
        let said = tokio::task::spawn_blocking(move || loop {
            // the radio's side takes a moment to be there
            let told = ureq::post(format!("{base}/radios/attic/call")).send(&call).ok().and_then(|mut a| a.body_mut().read_to_string().ok());
            if let Some(said) = told { return serde_json::from_str::<Value>(&said).unwrap(); }
            sleep(Duration::from_millis(50));
        }).await.unwrap();
        let (answer, theirs) = through(said["sdp"].as_str().unwrap(), page.local_addr().unwrap().port());
        way(net.clone(), page.try_clone().unwrap(), far.try_clone().unwrap(), theirs, case.seed * 2 + 1);
        way(net.clone(), far, page, mine, case.seed * 2 + 2);
        pc.set_remote_description(RTCSessionDescription::answer(answer).unwrap()).await.unwrap();
        while !matches!(api.poll().await, Some(DataChannelEvent::OnOpen)) {}
        let got = records(&pc, &net, &radio, case).await;
        let _ = timeout(Duration::from_secs(5), pc.close()).await;
        got
    });
    net.ends.store(true, SeqCst);
    server.stop();
    on.shutdown_background();

    let heads: Vec<_> = live.iter().map(|(at, b, _)| (*at, split(b).unwrap().0)).collect();
    let (began, first) = (heads[0].0, heads[0].1.first);
    let last = heads.iter().map(|h| h.1.end()).max().unwrap();
    // where nothing came any more as it ended, it ends where the radio stood
    let end = tail.unwrap_or(last);
    let came: Vec<_> = heads.iter().map(|(at, h)| (*at, h.count)).collect();
    let mut blocks = Vec::new();
    came.iter().for_each(|(at, _)| count(&mut blocks, *at - began));
    let live: Vec<_> = live.into_iter().filter(|(.., given)| *given).map(|(_, b, _)| b).collect();
    let lost = holes(&live, usize::MAX).iter().map(|p| u64::from(p.count)).sum::<u64>() + end - last;
    let sent = made(first, (end - first) as u32);
    let mut whole = joined([live, again].concat(), RATE, u64::MAX);
    let missing = sent.len().saturating_sub(whole.samples.len());
    if tail.is_some() && missing > 0 {
        whole.gaps.push(Gap { at: (whole.samples.len() / SAMPLE) as u64, count: (missing / SAMPLE) as u64, about: false, left: false });
        whole.samples.resize(sent.len(), 0);
    }
    let since = over.checked_sub(Duration::from_secs_f64(case.after)).unwrap_or(began).max(began);
    let mut ticks = std::mem::take(&mut *ticks.lock().unwrap());
    ticks.sort();
    let late = (ticks[ticks.len() * 99 / 100], ticks[ticks.len() - 1]);
    let (held, flow) = (radio.held.load(SeqCst), std::mem::take(&mut *net.flow.lock().unwrap()));
    Got { whole, sent, lost, asked: radio.asked.load(SeqCst), largest, held, room, back, lasted: (over - began).as_secs_f64(), silent: silence(&came, began, over), silent_after: silence(&came, since, over),
        blocks, flow, packets: (net.packets.load(SeqCst), net.lost.load(SeqCst)), late }
}
/// Seconds between `from` and `to` in which a listener of these blocks hears nothing: the page's player with its cushion
/// as src/cushion.js has it. It begins with 0.6 s in hand; a sound that is late empties it, is silence until the cushion
/// is full again, half as deep as before, and what is more than half a second over it is thrown away. Its calm minute is
/// left out: no recording here is as long.
fn silence(came: &[(Instant, u32)], from: Instant, to: Instant) -> f64 {
    const STEP: u32 = RATE / 100;
    let (mut target, mut hand, mut plays, mut silent, mut next, mut at) = (RATE * 6 / 10, 0, false, 0_u32, 0, came[0].0);
    while at < to {
        while let Some((_, count)) = came.get(next).filter(|b| b.0 <= at) {
            hand += count;
            if hand > target + RATE / 2 { hand = target; }
            next += 1;
        }
        plays |= hand >= target;
        if plays && hand < STEP { (plays, hand, target) = (false, 0, (target + target / 2).min(RATE * 3 / 2)); }
        if plays { hand -= STEP; } else if at >= from { silent += 1; }
        at += Duration::from_millis(10);
    }
    f64::from(silent) / 100.0
}

/// What came of the live sound with when it did, what came again, and the largest piece asked for.
struct Heard {
    /// Whether the recorder was given it.
    live: Vec<(Instant, Vec<u8>, bool)>,
    again: Vec<Vec<u8>>,
    largest: u32,
    /// Where the radio's numbers stood as the recording ended, if nothing came any more then.
    tail: Option<u64>,
    back: Option<f64>,
    /// When it ended.
    over: Instant,
}
async fn records(pc: &dyn PeerConnection, net: &Net, radio: &Radio, case: Case) -> Heard {
    let sound = pc.create_data_channel("sound", Some(RTCDataChannelInit { ordered: true, max_packet_life_time: Some(1000), ..Default::default() })).await.unwrap();
    let pieces: Arc<dyn DataChannel> = pc.create_data_channel("again", Some(RTCDataChannelInit { ordered: true, ..Default::default() })).await.unwrap();
    let (mut live, mut again): (Vec<(Instant, Vec<u8>, bool)>, Vec<Vec<u8>>) = (Vec::new(), Vec::new());
    let (mut tail, mut back, mut over) = (None, None::<Instant>, None::<Instant>);
    let (mut last, mut lost_at, mut done, mut asked, mut opened) = (0_u64, None::<Instant>, 0_usize, None::<Instant>, false);
    // what is missing: since when, its first sample and the one after its last
    let mut todo: VecDeque<(Instant, u64, u64)> = VecDeque::new();
    let (mut size, mut quick, mut trip, mut largest) = (PIECE, Duration::MAX, Duration::ZERO, 0);
    let mut quickest = u64::MAX; // the way of a block; the page forgets it after 10 to 20 s
    let (mut began, mut came, mut progress) = (Instant::now(), Instant::now(), Instant::now());
    loop {
        let long = began.elapsed().as_secs_f64();
        let wants = long < case.seconds || (case.after > 0.0 && long < 60.0 && back.is_none_or(|at| at.elapsed().as_secs_f64() < case.after));
        let recording = live.is_empty() || (over.is_none() && wants);
        if !recording && over.is_none() {
            (over, progress) = (Some(Instant::now()), Instant::now());
            // the page asks the radio where its numbers stand (test/whole.test.mjs); here they are read from it
            if came.elapsed() > FLOWS {
                let stands = radio.stands();
                tail = Some(stands);
                if stands > last { todo.push_back((Instant::now(), last, stands)); }
            }
        }
        if !recording && (!case.again || (todo.is_empty() && asked.is_none()) || progress.elapsed() > case.patience) { break; }
        // the page looks ten times a second: the live sound goes first, and nothing is asked for that the radio will not have
        let samples = |time: Duration| (time.as_secs_f64() * f64::from(RATE)) as u64;
        let oldest = (radio.stands() + samples(trip)).saturating_sub(samples(case.keeps));
        todo.iter_mut().for_each(|hole| hole.1 = hole.1.max(oldest));
        todo.retain(|(_, from, to)| from < to);
        let calm = (lost_at.is_none_or(|at| at.elapsed() >= CALM) || over.is_some_and(|at| at.elapsed() >= FILE)) && (came.elapsed() <= FLOWS || came.elapsed() >= GONE);
        if case.again && opened && asked.is_none() && calm && !todo.is_empty() {
            // as the page: all that is owed is to be here in half the time that the radio keeps the oldest of it
            let owed: u64 = todo.iter().map(|(_, from, to)| to - from).sum();
            // counted from the first sample forward: a radio that runs for less than it keeps has let go of nothing yet
            let left = (todo[0].1 + samples(case.keeps)).saturating_sub(radio.stands() + samples(trip)).max(1);
            let most = if came.elapsed() >= GONE { case.most } else { (2 * owed * samples(trip)).div_ceil(left).clamp(PIECE.into(), case.most.into()) as u32 };
            size = size.min(most);
            let hole = &mut todo[0];
            let piece = Piece { run: 9, first: hole.1, count: (hole.2 - hole.1).min(size.into()) as u32 };
            hole.1 += u64::from(piece.count);
            if hole.1 == hole.2 { todo.pop_front(); }
            largest = largest.max(piece.count);
            pieces.send_text(&json!({ "n": done, "run": piece.run, "first": piece.first, "count": piece.count }).to_string()).await.unwrap();
            asked = Some(Instant::now());
        }
        tokio::select! {
            event = sound.poll() => if let Some(DataChannelEvent::OnMessage(m)) = event {
                came = Instant::now();
                if !live.is_empty() && came >= began + PAUSED + case.pause { back.get_or_insert(came); }
                let head = split(&m.data).expect("a numbered block").0;
                let took = day().saturating_sub(head.at);
                quickest = quickest.min(took);
                if Duration::from_micros(took - quickest) > LATE { (lost_at, size) = (Some(came), PIECE); }
                if live.is_empty() { began = came; *net.bad.lock().unwrap() = Some(began); last = head.first; }
                if (PAUSED..PAUSED + case.withheld).contains(&(came - began)) {
                    if recording { live.push((came, m.data.to_vec(), false)); }
                    continue;
                }
                if head.first > last {
                    (lost_at, size) = (Some(came), PIECE);
                    if recording { todo.push_back((came, last, head.first)); }
                }
                last = last.max(head.end());
                if recording { progress = came; live.push((came, m.data.to_vec(), true)); }
            },
            event = pieces.poll() => match event {
                Some(DataChannelEvent::OnOpen) => opened = true,
                Some(DataChannelEvent::OnMessage(m)) => {
                    if !m.is_string { again.push(m.data.to_vec()); continue; }
                    let end: Value = serde_json::from_slice(&m.data).unwrap();
                    let since = asked.take().expect("an answer to a question");
                    assert!(end["n"] == done && end["now"]["run"] == 9, "{end}");
                    // more at a time while the line takes it easily, as the page does
                    trip = since.elapsed();
                    quick = quick.min(trip);
                    size = if lost_at.is_some_and(|at| at >= since) { PIECE } else if trip > 2 * quick + SLOW { (size / 2).max(PIECE) } else { (size * 2).min(case.most) };
                    done += 1;
                    progress = Instant::now();
                }
                _ => {}
            },
            () = tokio::time::sleep(Duration::from_millis(100)) => {}
        }
    }
    assert!(done == 0 || case.again);
    let back = back.filter(|_| case.pause > Duration::ZERO).map(|at| (at - began - PAUSED - case.pause).as_secs_f64());
    Heard { live, again, largest, tail, back, over: over.unwrap() }
}

/// The same line with each of these seeds, with the pieces and without them side by side, `once` such pairs at a time.
pub fn pairs(line: Case, seeds: std::ops::RangeInclusive<u64>, once: usize) -> Vec<(Got, Got)> {
    let seeds: Vec<u64> = seeds.collect();
    seeds.chunks(once).flat_map(|some| std::thread::scope(|s| {
        let runs: Vec<_> = some.iter().map(|&seed| [true, false].map(|again| s.spawn(move || recorded(Case { again, seed, ..line })))).collect();
        runs.into_iter().map(|[with, without]| (with.join().unwrap(), without.join().unwrap())).collect::<Vec<_>>()
    })).collect()
}

/// What the pieces cost a listener, in seconds of silence: of each pair, their mean and the worst. A pair whose
/// connection did not live even without the pieces says nothing about them and is None.
pub fn cost(pairs: &[(Got, Got)]) -> (Vec<Option<f64>>, f64, f64) {
    let each: Vec<Option<f64>> = pairs.iter().map(|(with, without)| (without.silent < 3.0).then_some(with.silent - without.silent)).collect();
    let lived: Vec<f64> = each.iter().flatten().copied().collect();
    (each, lived.iter().sum::<f64>() / lived.len() as f64, lived.iter().copied().fold(f64::NEG_INFINITY, f64::max))
}
