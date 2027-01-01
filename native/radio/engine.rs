//! One radio shared by whoever reads it: a thread that opens the device for the first reader, cuts its
//! samples into frames, audio and IQ, and lets it go a few seconds after the last reader left, so that
//! other software can have it. What takes long (the RDS of other stations, the devices heard) is beside
//! that thread (native/aside.rs), which never waits for it.
use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Condvar, LazyLock, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use spectrum_core::block::{Block, Format};
use spectrum_core::interference::{Band, Interference, Row, Sight};
use spectrum_core::pace::{Pace, HELD};
use spectrum_core::ring::{Piece, Ring};
use spectrum_core::settle::Settle;
use spectrum_core::sound::{self, Numbers, Store};
use waveglass_dsp::aside::Aside;
use waveglass_dsp::carrier;
use waveglass_dsp::devices::Devices;
use waveglass_dsp::look::tenth;
use waveglass_dsp::receiver::{pcm, Channel, How, Receiver, AUDIO_RATE, COMPOSITE_RATE};
use waveglass_dsp::spectrum::{Analyzer, Look, Peak};
use waveglass_dsp::stations::{Scout, Seen, Station, Stations, Target};
use waveglass_dsp::C32;
use waveglass_profile::Registry;

/// The channels of every band the page knows too; a band with none is where its centre is.
static BANDS: LazyLock<Vec<Band>> = LazyLock::new(|| {
    let all: Value = serde_json::from_str(include_str!("../../server/bands.json")).expect("bands.json is JSON");
    let list = |v: &Value| v.as_array().cloned().unwrap_or_default();
    let hz = |v: &Value| (v.as_f64().unwrap_or(0.0) * 1e6).round() as i64;
    list(&all["bands"]).iter().map(|b| {
        let mut edges: Vec<i64> = list(&b["parts"]).iter().flat_map(|p| [hz(&p["from"]), hz(&p["to"])]).chain(list(&b["plan"]).iter().map(|c| hz(&c["mhz"]))).collect();
        if edges.is_empty() { edges.push(hz(&b["mhz"])); }
        Band { step: b["step"].as_i64().unwrap_or(0), from: edges.iter().copied().min().unwrap_or(0), to: edges.iter().copied().max().unwrap_or(0) }
    }).collect()
});

use crate::crystal::{self, Kept as Crystals};
use crate::fan::{lock, Fan, Item, Reader};
use crate::source::{centre, configure, Got, Source};
use crate::tuning::{Record, Tuning, Wrong, TUNES_PER_SECOND};

/// The schema of a frame, named in each.
const FRAME: &str = "frame/1";
/// Frames of a smooth stream for each look, the look among them.
const BETWEEN: u32 = 3;
/// Bytes of a second of the channel: 16-bit I and Q.
pub const CHANNEL_BYTES: usize = COMPOSITE_RATE as usize * 4;
/// 20 ms of the channel's IQ in bytes: a queue's length is then its age.
const IQ_BLOCK: usize = CHANNEL_BYTES / 50;
/// Samples of sound kept to be sent again: the last minute, 11.5 MB at most.
const AGAIN: u64 = 60 * AUDIO_RATE as u64;
/// Spectra in one read: enough for an average, short enough to be a moment.
const SPECTRA: usize = 8;
/// The most blocks that wait for the receiver of devices, however short they are.
const DEVICE_BLOCKS: usize = 1024;
/// How many of `samples` may wait: a second of air at any rate. A computer that is busy elsewhere for a moment
/// makes them wait; what finds no room is lost and counted, and the list is never further behind than that.
fn a_second(rate: u32, samples: usize) -> usize {
    (rate as usize / samples.max(1)).clamp(1, DEVICE_BLOCKS)
}

/// How long the radio's thread waits for things. The tests shorten them.
#[derive(Clone, Copy, Debug)]
pub struct Times {
    /// Between two looks: frames with peaks, stations and devices.
    pub frame: Duration,
    /// So long the radio is on its way to another frequency; what the driver's buffers held before is passed over besides.
    pub settle: Duration,
    /// The device is let go of this long after the last reader.
    pub idle: Duration,
    /// Until a radio that failed is tried again.
    pub retry: Duration,
    /// A radio that sends nothing for this long is gone.
    pub silent: Duration,
    /// How often the devices plugged in are looked for, at most.
    pub look: Duration,
}
impl Default for Times {
    fn default() -> Self {
        let ms = Duration::from_millis;
        Self { frame: ms(100), settle: ms(120), idle: ms(3000), retry: ms(2000), silent: ms(3000), look: ms(10_000) }
    }
}

/// Opens the device. The radio's own thread calls it, at every start and again after every failure, so it may
/// block; the error is what a reader is told.
pub type Open = Box<dyn Fn() -> Result<Box<dyn Source>, String> + Send + Sync>;
/// Looks for the devices plugged in: a JSON list. It may take seconds; [`Radio::plugged`] calls it in a thread
/// of its own, one at a time.
pub type Find = Box<dyn Fn() -> Result<Value, String> + Send + Sync>;

/// What a [`Radio`] is made from.
pub struct Settings {
    /// What requests and beacons name it by.
    pub id: String,
    /// What people read; the record's label when empty.
    pub name: String,
    /// What its hardware can do.
    pub record: Record,
    /// What can be received here at the start; `Radio::install` changes it.
    pub profiles: Registry,
    /// Opens its device.
    pub open: Open,
    /// The devices plugged in that `open` could open.
    pub find: Find,
    /// Where the correction of each device's crystal is kept.
    pub crystals: Box<dyn Crystals>,
    /// Reads the names of the stations nobody listens to.
    pub scout: bool,
    /// server/protocols.json's records: what the devices heard are read by.
    pub protocols: Vec<Value>,
    /// Makes a profile's rules askable (ADR 0026); the interpreter is the host's, not this crate's.
    pub rules: Rules,
    /// Bytes of the channel's last samples kept to be cut out later; 0: none.
    pub keep: usize,
    /// How long things take.
    pub times: Times,
}

/// A profile's rules, asked by the decision's name: the answer, and what was wrong with the rule.
pub type Answers = Box<dyn Fn(&str, &Value) -> Option<(Value, Option<String>)>>;
/// From the expressions of a profile to what answers them; none where they will not do.
pub type Rules = fn(&BTreeMap<String, String>) -> Option<Answers>;
/// The rules in force, made again only when they change.
#[derive(Default)]
struct Ruled(BTreeMap<String, String>, Option<Answers>);
impl Ruled {
    fn of(&mut self, texts: &BTreeMap<String, String>, make: Rules) -> Option<&Answers> {
        if self.0 != *texts {
            (self.0, self.1) = (texts.clone(), make(texts));
        }
        self.1.as_ref()
    }
}

/// A stream's name in the API.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    /// Looks: the spectrum with its peaks, stations and devices, about ten a second. An item is a whole
    /// server-sent event of a `frame/1`, or of one that carries only `error`.
    Frames,
    /// Frames, and spectra only to draw between them.
    Smooth,
    /// The channel listened to: 16-bit little-endian samples at 48 kHz, left and right, each block behind its
    /// head (`spectrum_core::sound`). Nothing comes while `listen` is 0.
    Audio,
    /// The same channel before its demodulation: 16-bit little-endian I and Q at 400 kS/s, 20 ms an item,
    /// behind a head as the sound's.
    Iq,
}

/// Why a tuning was not done.
#[derive(Debug, PartialEq)]
pub enum No {
    /// The request asks for what this radio cannot do; `Wrong` says why, for whoever asked.
    Wrong(Wrong),
    /// More than [`TUNES_PER_SECOND`] in the last second. The request itself was right.
    Often,
    /// Somebody tuned since the number the request was made for; the number now.
    Stale(u64),
}

#[derive(Clone, Default)]
struct State {
    streaming: bool,
    frames: u64,
    overflows: u64,
    error: Option<String>,
    since: Option<f64>,
    retries: u64,
    audio: f64,
    iq: f64,
    /// When the last whole frame went out.
    last: Option<Instant>,
}
#[derive(Default)]
struct Plugged {
    at: Option<Instant>,
    list: Value,
    looking: bool,
}

/// Whose crystal the tuning corrects.
#[derive(Default)]
struct Crystal {
    /// The device last opened or seen, by the name its correction is kept under.
    of: Option<String>,
    /// The correction was said and is not kept yet: it is the next device's to be opened, whatever is kept of that one.
    new: bool,
    /// Why the last one could not be read or kept.
    error: Option<String>,
}

struct Inner {
    set: Settings,
    tuning: Mutex<Tuning>,
    /// Taken after `tuning` where both are.
    crystal: Mutex<Crystal>,
    /// How many tunings there were: which one a request was made for.
    tuned: AtomicU64,
    profiles: Mutex<Arc<Registry>>,
    tunes: Mutex<Vec<Instant>>,
    frames: Fan,
    between: Fan,
    audio: Fan,
    iq: Fan,
    /// Whether the thread is there, and whether it is over for good.
    thread: Mutex<(bool, bool)>,
    ended: Condvar,
    state: Mutex<State>,
    stations: Arc<Mutex<Stations>>,
    plugged: Mutex<Plugged>,
    found: Condvar,
    /// The channel's last samples, and when the newest of them came.
    kept: Mutex<(Ring<Item>, f64)>,
    /// How often the samples were counted anew.
    epochs: AtomicU32,
    /// The newest run of the numbers that sound and IQ carry.
    runs: AtomicU64,
    /// The last sound, for who lost a piece of it on the way.
    again: Mutex<Store<Item>>,
}
/// A radio and its thread, if it has one now. A clone is the same radio.
///
/// Making one opens nothing: the device is opened when the first [`Reader`] comes, and let go of
/// [`Times::idle`] after the last has left.
///
/// ```
/// use std::time::Duration;
/// use serde_json::json;
/// use waveglass_profile::Registry;
/// use waveglass_radio::engine::{Kind, Radio, Settings, Times};
/// use waveglass_radio::source::{Air, Source};
/// use waveglass_radio::tuning::Record;
///
/// let sim = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../drivers/sim.json"));
/// let radio = Radio::new(Settings {
///     id: "attic".into(),
///     name: String::new(),
///     record: Record::read(&serde_json::from_str(sim).unwrap()).unwrap(),
///     profiles: Registry::shipped(),
///     open: Box::new(|| Ok(Box::new(Air::shipped()?) as Box<dyn Source>)),
///     find: Box::new(|| Ok(json!([]))),
///     crystals: Box::new(waveglass_radio::crystal::Nowhere),
///     scout: false,
///     protocols: Vec::new(),
///     rules: |_| None, // no profile here decides by itself
///     keep: 0,
///     times: Times::default(),
/// });
/// assert_eq!(radio.health()["streaming"], false);
///
/// let reader = radio.read(Kind::Frames); // now the simulated air is opened
/// let event = reader.next(Duration::from_secs(20)).expect("a frame");
/// assert!(event.starts_with(b"data: {"));
/// assert!(radio.end(Duration::from_secs(5)));
/// ```
#[derive(Clone)]
pub struct Radio(Arc<Inner>);

/// Seconds since 1970; 0 on a clock before it.
pub fn unix() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64())
}
fn to(x: f64, digits: i32) -> f64 {
    let p = 10f64.powi(digits);
    (x * p).round() / p
}
/// `head` with the spectrum as its last field: a thousand levels, a decimal each.
fn with_levels(head: &Value, db: &[f32]) -> String {
    let mut out = head.to_string();
    out.pop();
    out.push_str(",\"db\":[");
    for (i, x) in db.iter().enumerate() {
        let _ = write!(out, "{}{x:.1}", if i == 0 { "" } else { "," });
    }
    out + "]}"
}
fn event(text: &str) -> Item {
    format!("data: {text}\n\n").into_bytes().into()
}
/// A frame that only says what is wrong.
pub fn wrong(why: &str) -> String {
    json!({ "schema": FRAME, "error": why }).to_string()
}

impl Radio {
    /// The radio at its record's defaults, with nothing opened yet.
    pub fn new(set: Settings) -> Self {
        let tuning = Mutex::new(set.record.defaults(&set.profiles));
        let profiles = Mutex::new(Arc::new(set.profiles.clone()));
        let kept = Mutex::new((Ring::new(set.keep), 0.0));
        Self(Arc::new(Inner {
            set, tuning, crystal: Mutex::default(), tuned: AtomicU64::new(0), profiles, tunes: Mutex::default(), frames: Fan::default(), between: Fan::default(), audio: Fan::default(), iq: Fan::default(),
            thread: Mutex::default(), ended: Condvar::new(), state: Mutex::default(), stations: Arc::default(), plugged: Mutex::default(), found: Condvar::new(), kept,
            epochs: AtomicU32::new(0), runs: AtomicU64::new(0), again: Mutex::new(Store::new(AGAIN, AUDIO_RATE)),
        }))
    }

    /// What it says of itself among others.
    pub fn about(&self) -> Value {
        let s = &self.0.set;
        let name = if s.name.is_empty() { &s.record.label } else { &s.name };
        json!({ "id": s.id, "name": name, "driver": s.record.driver(), "device": s.record.label, "simulated": self.0.simulated(), "frame": FRAME, "tune_needs_token": false })
    }
    /// Whether its thread streams, and the last failure since it did: the answer of a worker's `/healthz`. `ok` is
    /// always true; it says that the process answers, not that the device does.
    pub fn health(&self) -> Value {
        let s = lock(&self.0.state);
        json!({ "ok": true, "streaming": s.streaming, "error": s.error })
    }
    /// The tuning in force, as [`Record::shown`] writes it.
    pub fn tuning(&self) -> Value {
        self.0.shown(&lock(&self.0.tuning))
    }
    /// What can be received here, as it stands now.
    pub fn profiles(&self) -> Arc<Registry> {
        lock(&self.0.profiles).clone()
    }
    /// What runs, down to its blocks, and where each value came from.
    pub fn plan(&self) -> Value {
        let t = lock(&self.0.tuning);
        json!({ "configuration": self.0.tuned.load(Relaxed), "plan": t.plan, "wishes": t.choice.wishes })
    }
    /// What `update` would come to, with nothing changed.
    pub fn preview(&self, update: &Value) -> Result<Value, No> {
        let now = lock(&self.0.tuning);
        let mut update = update.clone();
        correction(&mut update)?;
        let t = self.0.set.record.tune(&now, &update, &self.profiles()).map_err(No::Wrong)?;
        let same = receiver_stays(&now, &t);
        Ok(json!({ "configuration": self.0.tuned.load(Relaxed), "plan": t.plan, "wishes": t.choice.wishes, "restarts": !same }))
    }
    /// Whether `all` lets what runs be tuned again.
    pub fn takes(&self, all: &Registry) -> Result<(), Wrong> {
        self.0.set.record.tune(&lock(&self.0.tuning), &json!({}), all).map(|_| ())
    }
    /// Another registry from the next tuning on. What runs now goes on as it was built; a registry that
    /// would not let it be tuned again is refused.
    pub fn install(&self, new: Registry) -> Result<(), Wrong> {
        self.takes(&new)?;
        *lock(&self.0.profiles) = Arc::new(new);
        Ok(())
    }
    /// Changes what `update` names, or nothing at all, and answers with the whole tuning. It does not wait for
    /// the device: the radio's thread takes the change over before its next read, and what the device then refuses
    /// is told to the readers of frames. A request that is [`No::Wrong`] does not count towards [`No::Often`].
    pub fn tune(&self, update: &Value) -> Result<Value, No> {
        let mut now = lock(&self.0.tuning);
        let mut update = update.clone();
        // `expect`: the tuning the sender saw; without it the last one to speak is heard, as ever
        let at = self.0.tuned.load(Relaxed);
        if update.as_object_mut().and_then(|u| u.remove("expect")).is_some_and(|seen| seen != at) {
            return Err(No::Stale(at));
        }
        let by = correction(&mut update)?;
        let mut new = self.0.set.record.tune(&now, &update, &self.profiles()).map_err(No::Wrong)?;
        new.ppb = by.unwrap_or(new.ppb);
        let said = self.put(&mut now, new)?;
        if by.is_some() {
            lock(&self.0.crystal).new = true;
            drop(now);
            // whose crystal it is, only an open device says: with nobody there it is opened for a moment
            drop(self.read(Kind::Frames));
        }
        Ok(said)
    }
    /// Tunes it for its job, from what the radio starts with and not from what is in force (`Record::begins`).
    pub fn begin(&self, start: &Value, job: &Value) -> Result<Value, No> {
        let mut now = lock(&self.0.tuning);
        let mut new = self.0.set.record.begins(start, job, &self.profiles()).map_err(No::Wrong)?;
        new.ppb = now.ppb; // the device's, whoever tunes it
        self.put(&mut now, new)
    }
    fn put(&self, now: &mut Tuning, new: Tuning) -> Result<Value, No> {
        let mut tunes = lock(&self.0.tunes);
        tunes.retain(|t| t.elapsed() < Duration::from_secs(1));
        if tunes.len() >= TUNES_PER_SECOND {
            return Err(No::Often);
        }
        tunes.push(Instant::now());
        *now = new;
        self.0.tuned.fetch_add(1, Relaxed);
        Ok(self.0.shown(now))
    }

    /// The channel's last `seconds`, or all that is kept, oldest first, and when the newest came.
    pub fn last(&self, seconds: f64) -> (Vec<Piece<Item>>, f64) {
        let kept = lock(&self.0.kept);
        (kept.0.last((seconds.max(0.0) * f64::from(COMPOSITE_RATE)).round() as u64), kept.1)
    }

    /// What is kept of a piece of the sound, as blocks, and after them where its numbers stand. Kept is the last minute, in memory, and
    /// nothing once nobody listened for [`Times::idle`].
    pub fn again(&self, piece: sound::Piece) -> Vec<u8> {
        lock(&self.0.again).answer(piece)
    }

    /// A reader from now on, with the radio running for it.
    pub fn read(&self, kind: Kind) -> Reader {
        let i = &self.0;
        let reader = match kind {
            Kind::Frames => i.frames.join(4),
            Kind::Smooth => i.frames.join(12).and(&i.between),
            Kind::Audio => i.audio.join(64),
            Kind::Iq => i.iq.join(128),
        };
        let mut thread = lock(&i.thread);
        if *thread == (false, false) {
            thread.0 = true;
            let inner = i.clone();
            std::thread::spawn(move || inner.run());
        }
        reader
    }

    /// The devices plugged in as last seen. A look takes SoapySDR seconds while one is missing, so one
    /// thread looks, now and then, and a caller waits `wait` for it, not to its end.
    pub fn plugged(&self, wait: Duration) -> Value {
        let i = &self.0;
        let mut seen = lock(&i.plugged);
        if !seen.looking && seen.at.is_none_or(|at| at.elapsed() > i.set.times.look) {
            seen.looking = true;
            let inner = i.clone();
            std::thread::spawn(move || {
                let list = (inner.set.find)().unwrap_or_else(|why| json!([{ "error": why }]));
                if list[0].is_object() && list[0]["error"].is_null() && lock(&inner.crystal).of.is_none() {
                    inner.learn(&|| list.clone()); // so that its correction is told before it is opened
                }
                *lock(&inner.plugged) = Plugged { at: Some(Instant::now()), list, looking: false };
                inner.found.notify_all();
            });
        }
        let seen = i.found.wait_timeout_while(seen, wait, |s| s.looking).unwrap_or_else(std::sync::PoisonError::into_inner).0;
        if seen.list.is_null() { json!([]) } else { seen.list.clone() }
    }
    /// Whether the radio is there and, while it streams, delivers; and what that was said by.
    pub fn ready(&self, wait: Duration) -> (bool, Value) {
        let devices = self.plugged(wait);
        let (first, s) = (&devices[0], lock(&self.0.state).clone());
        let ok = if s.streaming { s.last.is_some_and(|at| at.elapsed() < Duration::from_secs(5)) } else { first.is_object() && first["error"].is_null() };
        (ok, json!({ "ok": ok, "device": first, "streaming": s.streaming }))
    }
    /// The worker's state and its readers.
    pub fn state(&self) -> Value {
        let (i, s) = (&self.0, lock(&self.0.state).clone());
        let crystal = { let c = lock(&i.crystal); json!({ "kept": !c.new && c.error.is_none(), "error": c.error }) };
        json!({ "crystal": crystal, "streaming": s.streaming, "frames": s.frames, "overflows": s.overflows, "error": s.error, "since": s.since, "retries": s.retries,
            "audio_seconds": s.audio, "iq_seconds": s.iq, "viewers": i.frames.readers(), "listeners": i.audio.readers(), "iq_listeners": i.iq.readers() })
    }
    /// The radio's part of GET /api/status.
    pub fn status(&self) -> Value {
        let r = &self.0.set.record;
        json!({ "simulated": self.0.simulated(), "devices": self.plugged(Duration::from_millis(300)), "driver": { "id": r.driver(), "label": r.label, "tested": r.tested },
            "radio": self.state(), "params": self.tuning(), "limits": r.limits(&self.profiles()), "tune_needs_token": false })
    }

    /// What the switches and described settings of this run do and what they stand at, in the words of the status and
    /// without what the status looks up: the gates before the radio judge by this alone and refuse what it does not say
    /// (issue #127). Both take it from [`Record::told`], so a judgement on the status holds here too.
    pub fn switches(&self) -> Value {
        let r = &self.0.set.record;
        json!({ "driver": { "id": r.driver() }, "limits": r.told(), "params": self.tuning() })
    }

    /// Lets the device go for good, and waits for it `most`; whether it was let go of.
    pub fn end(&self, most: Duration) -> bool {
        let mut thread = lock(&self.0.thread);
        thread.1 = true;
        !self.0.ended.wait_timeout_while(thread, most, |t| t.0).unwrap_or_else(std::sync::PoisonError::into_inner).0 .0
    }
}

/// Takes the crystal's correction out of a request: it is the device's and the engine's, and no record knows it.
fn correction(update: &mut Value) -> Result<Option<i64>, No> {
    let ppm = update.as_object_mut().and_then(|u| u.remove("ppm"));
    ppm.map(|p| crystal::read(&p)).transpose().map_err(No::Wrong)
}

/// What is made for one tuning and kept while it stands.
struct Kept<T>(Option<(Tuning, T)>);
impl<T> Kept<T> {
    /// The one for `t`, made anew when what it depends on changed.
    fn of(&mut self, t: &Tuning, same: impl Fn(&Tuning, &Tuning) -> bool, make: impl FnOnce() -> Result<T, String>) -> Result<&mut T, String> {
        if !self.0.as_ref().is_some_and(|(was, _)| same(was, t)) {
            self.0 = Some((t.clone(), make()?));
        }
        self.0.as_mut().map(|k| &mut k.1).ok_or_else(String::new)
    }
}
fn channel_stays(a: &Tuning, b: &Tuning) -> bool {
    // both frequencies: a retune that keeps their distance would keep the last station's name
    (a.rate, a.freq, a.listen) == (b.rate, b.freq, b.listen)
}
fn receiver_stays(a: &Tuning, b: &Tuning) -> bool {
    channel_stays(a, b) && How::of(&a.plan).map(How::lasting) == How::of(&b.plan).map(How::lasting)
}

/// A row of lines as a frame says it.
fn evenly(r: &Row) -> Value {
    json!({ "spacing": r.spacing, "coarse": r.coarse, "at": r.at, "why": r.why() })
}

/// The scout beside the radio, and the station it is to read next.
type Scouting = (Aside<ForScout>, Arc<Mutex<Option<Target>>>);

/// What the scout's thread is given.
enum ForScout {
    Look { peaks: Vec<Peak>, rate: u32, freq: i64, listening: Option<i64> },
    Block(Target, Vec<C32>),
}

/// The work of one opening of the device.
struct Work<'a> {
    i: &'a Inner,
    look: Analyzer,
    /// Which lines look like interference: judged on the frames readers get.
    lines: Interference,
    receiver: Kept<Receiver>,
    rules: Ruled,
    channel: Kept<Channel>,
    audio: Vec<f32>,
    /// The channel's IQ not yet sent: less than one block.
    held: Vec<u8>,
    next: Instant,
    /// Frames since the last look.
    drawn: u32,
    scout: Option<Scouting>,
    devices: Aside<(Block, f64, Vec<C32>)>,
    /// Which samples come next: another epoch after some were lost that nobody counted.
    epoch: u32,
    taken: u64,
    /// What is still passed over after another frequency, and since when.
    settling: Option<(Settle, Instant)>,
    /// The number of the channel's next sample.
    cut: u64,
    /// Which tuning it works by.
    number: u64,
    /// The numbers of the sound and of the channel's IQ. Samples that nobody counted begin another run, and so does
    /// whatever another receiver makes: no block holds the end of one station and the beginning of the next.
    sound: Numbers,
    raw: Numbers,
    /// When the block that is worked on came, in microseconds since 1970: a head says that, not when it was done.
    came: u64,
    /// Since when nobody listens.
    unheard: Option<Instant>,
    heard: Arc<Mutex<Value>>,
}

impl<'a> Work<'a> {
    fn new(i: &'a Inner, t: &Tuning) -> Result<Self, String> {
        let heard: Arc<Mutex<Value>> = Arc::default();
        Ok(Self {
            i, look: analyzer(i, t)?, lines: Interference::default(), receiver: Kept(None), rules: Ruled::default(), channel: Kept(None), audio: Vec::new(), held: Vec::new(), next: Instant::now(), drawn: 0,
            scout: i.set.scout.then(|| scout(i.stations.clone())), devices: devices(i.set.protocols.clone(), heard.clone()), epoch: i.epochs.fetch_add(1, Relaxed), taken: 0,
            settling: None, cut: 0, number: 0, sound: Numbers::new(AUDIO_RATE, i.new_run()), raw: Numbers::new(COMPOSITE_RATE, i.new_run()), came: micros(), unheard: None, heard,
        })
    }

    /// The stream broke, and how many samples are missing is not known.
    fn broken(&mut self) {
        (self.epoch, self.taken) = (self.i.epochs.fetch_add(1, Relaxed), 0);
        self.channel = Kept(None);
    }

    /// The device lost samples, and does not say how many.
    fn lost(&mut self) {
        lock(&self.i.state).overflows += 1;
        self.broken();
        self.anew();
    }

    /// The numbers begin again.
    fn anew(&mut self) {
        (self.sound, self.raw) = (Numbers::new(AUDIO_RATE, self.i.new_run()), Numbers::new(COMPOSITE_RATE, self.i.new_run()));
    }

    /// Everything one block of the radio gives. Of samples that may be of the frequency before, only the number
    /// is taken: they are missing under the new one.
    fn block(&mut self, t: &Tuning, iq: &[C32], asked: Instant) -> Result<(), String> {
        let i = self.i;
        let past = self.settling.as_mut().map_or(0, |(s, since)| s.passes(iq.len(), nanos(since.elapsed())));
        let first = self.taken + past as u64;
        self.taken += iq.len() as u64;
        let iq = &iq[past..];
        if iq.is_empty() {
            self.here();
            return Ok(());
        }
        self.settling = None;
        let which = Block { source: 0, epoch: self.epoch, first, count: iq.len() as u32, rate: t.rate, centre: t.freq, format: Format::F32 };
        if i.frames.readers() > 0 {
            if let Some((aside, target)) = &mut self.scout {
                let of = lock(target).filter(|of| (of.rate, of.freq) == (t.rate, t.freq));
                of.map(|of| aside.offer(ForScout::Block(of, iq.to_vec())));
            }
            if Devices::receives(&i.set.protocols, t.rate, t.freq as f64) {
                self.devices.offer_within(a_second(t.rate, iq.len()), (which, unix(), iq.to_vec())); // one there is no room for leaves its numbers out
            }
        }
        // points are drawn, not heard: whoever sees the frames is enough of a reader for them
        let points = t.plan.gives.iter().any(|g| g == "symbols");
        self.forget();
        if t.listen != 0 && (i.audio.readers() > 0 || (points && i.frames.readers() > 0)) {
            self.listen(t, iq)?;
        } else {
            self.receiver = Kept(None);
            if t.listen != 0 { self.sound.pass(iq.len() as u64, t.rate); }
            self.here();
        }
        if t.listen != 0 && (i.iq.readers() > 0 || i.set.keep > 0) {
            self.cut(t, iq, which.first)?;
        } else {
            self.channel = Kept(None);
            if t.listen != 0 { self.raw.pass(iq.len() as u64, t.rate); }
        }
        if asked >= self.next && iq.len() >= t.fft {
            let smooth = if i.between.readers() > 0 { BETWEEN } else { 1 };
            self.next = due(self.next, i.set.times.frame / smooth, asked);
            self.drawn = (self.drawn + 1) % smooth;
            let Some(mut seen) = self.look.look(iq, t.freq as f64, f64::from(t.rate)) else { return Ok(()) };
            let ask = self.rules.of(&t.plan.rules, i.set.rules);
            let said = ask.and_then(|ask| ask("floor", &json!({ "usual": seen.floors, "median": seen.floor })));
            let wrong = said.and_then(|(floors, wrong)| {
                let floors: Vec<f32> = floors.as_array().into_iter().flatten().filter_map(Value::as_f64).map(|f| f as f32).collect();
                if let Some(own) = self.look.stand(t.freq as f64, f64::from(t.rate), &floors) { seen = own; }
                wrong
            });
            self.frame(t, &seen, wrong);
        }
        Ok(())
    }

    /// Where the numbers of the sound stand, said once all of this block has its numbers: who asks while the sound of it
    /// is still being made hears of the block before.
    fn here(&self) {
        lock(&self.i.again).here(self.sound.here(self.came));
    }

    /// The sound that was kept goes once nobody has listened for a while: it was for them.
    fn forget(&mut self) {
        if self.i.audio.readers() > 0 {
            self.unheard = None;
        } else if self.unheard.get_or_insert_with(Instant::now).elapsed() > self.i.set.times.idle {
            lock(&self.i.again).clear();
        }
    }

    /// One receiver for every listener, fed every sample.
    fn listen(&mut self, t: &Tuning, iq: &[C32]) -> Result<(), String> {
        let Some(how) = How::of(&t.plan) else {
            self.receiver = Kept(None); // a band only looked at
            self.here();
            return Ok(());
        };
        let r = self.receiver.of(t, receiver_stays, || Receiver::new(t.rate, (t.listen - t.freq) as f64, how))?;
        r.follow(how)?;
        self.audio.clear();
        let rules = self.rules.of(&t.plan.rules, self.i.set.rules);
        r.process_by(iq, &mut self.audio, &|name, given| rules.and_then(|ask| ask(name, given)));
        if !self.audio.is_empty() {
            let mut out = Vec::new();
            pcm(&self.audio, r.channels(), &mut out);
            lock(&self.i.state).audio += out.len() as f64 / 4.0 / f64::from(AUDIO_RATE);
            let block: Item = self.sound.block(&out, self.came).into();
            {
                let mut again = lock(&self.i.again);
                again.put(block.clone());
                again.here(self.sound.here(self.came));
            }
            self.i.audio.put(block);
        }
        Ok(())
    }
    /// The channel itself, for receivers in browsers, in blocks of 20 ms whatever the radio's own are.
    /// Its samples are numbered as the radio's are, `first` of them being the block's first.
    fn cut(&mut self, t: &Tuning, iq: &[C32], first: u64) -> Result<(), String> {
        if self.channel.0.as_ref().is_none_or(|(was, _)| !channel_stays(was, t)) {
            self.held.clear();
            self.cut = first.div_ceil(u64::from(t.rate / COMPOSITE_RATE));
        }
        self.channel.of(t, channel_stays, || Channel::new(t.rate, (t.listen - t.freq) as f64))?.process(iq, &mut self.held);
        let whole = self.held.len() / IQ_BLOCK * IQ_BLOCK;
        for block in self.held.drain(..whole).as_slice().chunks(IQ_BLOCK) {
            let block: Item = block.into();
            let which = Block { source: 0, epoch: self.epoch, first: self.cut, count: (IQ_BLOCK / 4) as u32, rate: COMPOSITE_RATE, centre: t.listen, format: Format::I16 };
            self.cut = which.end();
            {
                let mut kept = lock(&self.i.kept);
                kept.0.put(which, block.clone()).map_err(|why| format!("the channel's samples: {why:?}"))?;
                kept.1 = unix();
            }
            self.i.iq.put(self.raw.block(&block, self.came));
        }
        lock(&self.i.state).iq += whole as f64 / 4.0 / f64::from(COMPOSITE_RATE);
        Ok(())
    }

    fn frame(&mut self, t: &Tuning, seen: &Look, wrong: Option<String>) {
        let (i, now) = (self.i, unix());
        let seq = { let mut s = lock(&i.state); s.frames += 1; s.frames };
        let mut head = json!({ "schema": FRAME, "t": now, "seq": seq, "freq": t.freq, "rate": t.rate, "bins": seen.db.len(), "listen": t.listen,
            "mode": lock(&i.profiles).profile(&t.plan.profile).map_or(t.plan.profile.as_str(), |p| p.mode()), "profile": t.plan.profile, "configuration": self.number, "simulated": i.simulated(), "floor": tenth(seen.floor),
            "floors": seen.floors.iter().map(|f| tenth(*f)).collect::<Vec<_>>(), "noise": seen.noise.iter().map(|f| tenth(*f)).collect::<Vec<_>>(), "peaks": [] });
        if self.drawn != 0 {
            head["between"] = json!(true);
            return i.between.put(event(&with_levels(&head, &seen.db)));
        }
        let receiver = self.receiver.0.as_ref().map(|(_, r)| r);
        let (near, peaks) = {
            let mut stations = lock(&i.stations);
            if let Some(q) = receiver.and_then(Receiver::quality) {
                stations.hear(t.listen, q.rds, now);
            }
            let half = i64::from(t.rate / 2);
            let near: Vec<Value> = stations.within(t.freq - half, t.freq + half).iter().map(shown).collect();
            (near, {
                let (step, occupied) = lock(&i.profiles).profile(&t.plan.profile).map_or((0, 0), |p| (p.presentation.step, i64::from(p.presentation.occupied)));
                let sight = Sight { freq: t.freq, rate: i64::from(t.rate), fft: t.fft, db: &seen.db, floor: seen.under(), bands: &BANDS, step, occupied };
                // a peak stands for a line within two bins; a line need not be among the peaks, which are the strongest only
                let bin = i64::from(t.rate) / seen.db.len() as i64;
                self.lines.see(&sight, |hz| [-2, 0, 2].iter().any(|k| stations.name_at((hz + k * bin) as f64).is_some()));
                let judged = self.lines.rows().is_some();
                let said = |hz: f64| match self.lines.at(hz as i64, 2 * bin) {
                    Some(r) => (!r.coarse).then_some(true),
                    None => judged.then_some(false),
                };
                seen.peaks.iter().map(|p| json!({ "hz": p.hz, "db": tenth(p.db), "bin": p.bin, "above": tenth(p.above), "name": stations.name_of(p), "interference": said(p.hz) })).collect::<Vec<_>>()
            })
        };
        if !t.plan.rules.is_empty() {
            // which decisions are the profile's, and why one of them is not followed
            let wrong = wrong.or_else(|| receiver.and_then(Receiver::said).and_then(|s| s.wrong.clone()));
            head["rules"] = json!({ "for": t.plan.rules.keys().collect::<Vec<_>>(), "wrong": wrong });
        }
        head["interference"] = self.lines.rows().map(|rows| rows.iter().map(evenly).collect::<Vec<_>>()).into();
        head["fft"] = json!(t.fft);
        head["rbw"] = json!(f64::from(t.rate) / t.fft as f64);
        head["averages"] = json!(seen.averages);
        head["gain"] = i.set.record.front_end(t).into();
        head["channel"] = receiver.map(channel).into();
        head["peaks"] = peaks.into();
        head["stations"] = near.into();
        head["devices"] = Devices::receives(&i.set.protocols, t.rate, t.freq as f64).then(|| {
            let mut said = lock(&self.heard).clone();
            if said.is_null() {
                said = json!({ "schema": "waveglass-devices/1", "bursts": 0, "read": 0, "devices": [] });
            }
            said["lost"] = json!(self.devices.lost());
            said
        }).into();
        head["devices_need"] = carrier::needs(&i.set.protocols, t.rate, t.freq);
        if let Some((aside, _)) = &mut self.scout {
            // the station listened to is the receiver's only while somebody listens
            let listening = receiver.map(|_| t.listen);
            aside.offer(ForScout::Look { peaks: seen.peaks.clone(), rate: t.rate, freq: t.freq, listening });
        }
        i.frames.put(event(&with_levels(&head, &seen.db)));
        lock(&i.state).last = Some(Instant::now());
    }
}

/// Microseconds since 1970.
fn micros() -> u64 {
    (unix() * 1e6) as u64
}
fn nanos(of: Duration) -> u64 {
    of.as_nanos().min(u128::from(u64::MAX)) as u64
}
/// When the next frame is due: on a grid, so that a block's length does not add to each interval, and
/// at once when the radio is behind it (proofs/Waveglass/Tuning.lean).
fn due(next: Instant, every: Duration, now: Instant) -> Instant {
    (next + every).max(now)
}
fn analyzer(i: &Inner, t: &Tuning) -> Result<Analyzer, String> {
    Analyzer::new(t.fft, i.set.record.dc_spike).ok_or_else(|| format!("no spectrum of {} samples", t.fft))
}
fn shown(s: &Station) -> Value {
    json!({ "hz": s.hz, "pi": format!("{:04X}", s.pi), "name": s.name, "pty": s.pty, "rt": s.text, "at": to(s.at, 1) })
}
/// What a frame says of the channel listened to.
fn channel(r: &Receiver) -> Value {
    let mut c = json!({ "db": tenth(r.level_db()), "bandwidth": r.width() });
    if let Some(s) = r.said() {
        c["open"] = json!(s.open);
        c["noise"] = s.noise_db.map(tenth).into();
        c["off"] = s.off_hz.map(|hz| hz.round() as i64).into();
        c["moved"] = json!(s.moved_hz.round() as i64);
        c["tone"] = s.tone_hz.map(tenth).into();
    }
    if let (Some(q), Some(rds)) = (r.quality(), r.rds()) {
        let more = json!({ "snr": tenth(q.snr), "cutoff": q.cutoff.round() as i64, "pilot": to(f64::from(q.pilot), 3), "separation": to(f64::from(q.separation), 2),
            "rds": serde_json::from_str::<Value>(&rds).unwrap_or_default() });
        c.as_object_mut().into_iter().for_each(|c| c.extend(more.as_object().cloned().unwrap_or_default()));
    }
    if let Some(s) = r.symbols() {
        c["symbols"] = json!({ "rate": to(s.rate, 1), "locked": s.locked, "evm": s.evm.map(|e| to(e, 4)), "carrier": s.carrier.map(|hz| to(hz, 1)),
            "points": s.points.iter().map(|x| to(f64::from(*x), 3)).collect::<Vec<_>>() });
    }
    c
}

/// The scout in its own thread: what it has read stays with the radio, `target` is what it wants now.
fn scout(stations: Arc<Mutex<Stations>>) -> (Aside<ForScout>, Arc<Mutex<Option<Target>>>) {
    let (target, scout) = (Arc::new(Mutex::new(None)), Arc::new(Mutex::new(Scout::default())));
    let wanted = target.clone();
    let aside = Aside::new(8, Duration::from_secs(3), move || {
        let (stations, scout, wanted) = (stations.clone(), scout.clone(), wanted.clone());
        Box::new(move |item| {
            let mut scout = lock(&scout);
            match item {
                ForScout::Look { peaks, rate, freq, listening } => scout.look(Seen { peaks: &peaks, rate, freq, listening }, &lock(&stations), unix()),
                ForScout::Block(of, iq) => {
                    let hear = |rds: &_, at| { let mut s = lock(&stations); s.hear(of.hz, rds, at); s.at(of.hz) };
                    let _ = scout.read(&iq, of, unix(), hear); // a station it cannot receive is left by the next look
                }
            }
            *lock(&wanted) = scout.target();
        })
    });
    (aside, target)
}
/// The devices heard in a thread of their own. Their table outlives a retune, not a pause: who comes
/// back later starts with an empty one.
fn devices(protocols: Vec<Value>, heard: Arc<Mutex<Value>>) -> Aside<(Block, f64, Vec<C32>)> {
    Aside::new(DEVICE_BLOCKS, Duration::from_secs(3), move || {
        let (protocols, heard) = (protocols.clone(), heard.clone());
        *lock(&heard) = Value::Null;
        let mut now: Option<(u32, Devices)> = None;
        Box::new(move |(which, at, iq): (Block, f64, Vec<C32>)| {
            if now.as_ref().is_none_or(|n| n.0 != which.rate) {
                now = Devices::new(which.rate, protocols.clone()).map(|d| (which.rate, d));
            }
            let Some((_, d)) = &mut now else { return };
            d.process(&which, &iq, at);
            *lock(&heard) = d.report();
        })
    })
}

impl Inner {
    fn shown(&self, t: &Tuning) -> Value {
        // as it could be sent back: no more than a tuning takes
        self.set.record.shown(t, &lock(&self.profiles))
    }
    fn simulated(&self) -> bool {
        self.set.record.driver() == "sim"
    }
    fn readers(&self) -> usize {
        self.frames.readers() + self.audio.readers() + self.iq.readers()
    }
    /// The number of another run: the time in microseconds, so that a program started again gives none twice, however
    /// quickly it was, and one more where two begin together.
    fn new_run(&self) -> u64 {
        let now = micros();
        let was = self.runs.fetch_update(Relaxed, Relaxed, |was| Some((was + 1).max(now))).unwrap_or_default();
        (was + 1).max(now)
    }
    fn over(&self) -> bool {
        lock(&self.thread).1
    }

    /// The thread: from the first reader to a while after the last, over every failure between.
    fn run(&self) {
        loop {
            let said = self.receive();
            lock(&self.state).streaming = false;
            *lock(&self.again) = Store::new(AGAIN, AUDIO_RATE); // the device is let go of, and the sound with it
            if let Err(why) = said {
                { let mut s = lock(&self.state); s.error = Some(why.clone()); s.retries += 1; }
                self.frames.put(event(&wrong(&why)));
                let until = Instant::now() + self.set.times.retry;
                while Instant::now() < until && self.readers() > 0 && !self.over() {
                    std::thread::sleep(Duration::from_millis(20));
                }
            }
            // a reader that comes now waits for this lock, and finds no thread
            let mut thread = lock(&self.thread);
            if thread.1 || self.readers() == 0 {
                thread.0 = false;
                self.ended.notify_all();
                return;
            }
        }
    }

    /// The tuning with its own number: a frame that named a later one would vouch for a tuning it never saw.
    fn numbered(&self) -> (Tuning, u64) {
        let t = lock(&self.tuning);
        (t.clone(), self.tuned.load(Relaxed))
    }

    /// The correction kept for the device there is now. It stays as it is where the device is the same, and where
    /// somebody said one since.
    fn learn(&self, look: &dyn Fn() -> Value) {
        let which = self.set.crystals.which(look);
        let (mut now, mut crystal) = (lock(&self.tuning), lock(&self.crystal));
        if crystal.of.as_ref() == Some(&which) || crystal.new {
            crystal.of = Some(which);
            return;
        }
        let (by, error) = self.set.crystals.read(&which).map_or_else(|why| (0, Some(why)), |by| (by, None));
        if by != now.ppb {
            now.ppb = by;
            self.tuned.fetch_add(1, Relaxed);
        }
        (crystal.of, crystal.error) = (Some(which), error);
    }
    /// Keeps a correction that was said, now that the device has taken it.
    fn keep(&self) {
        let (now, mut crystal) = (lock(&self.tuning), lock(&self.crystal));
        if let Some(of) = crystal.of.clone().filter(|_| crystal.new) {
            crystal.error = self.set.crystals.write(&of, now.ppb).err();
            crystal.new = false;
        }
    }

    /// Opens the device and serves it until nobody reads; an error is what went wrong with it.
    fn receive(&self) -> Result<(), String> {
        self.learn(&|| (self.set.find)().unwrap_or_default());
        let (mut t, number) = self.numbered();
        let mut dev = (self.set.open)()?;
        configure(&mut *dev, &self.set.record, &t, None)?;
        self.keep();
        dev.start()?;
        *lock(&self.state) = State { streaming: true, since: Some(unix()), ..State::default() };
        let mut work = Work::new(self, &t)?;
        work.number = number;
        let mut room = vec![C32::new(0.0, 0.0); t.fft * SPECTRA];
        let (mut heard, mut idle, mut pace) = (Instant::now(), None, Pace::default());
        let mut last = heard;
        while !self.over() {
            if self.readers() > 0 {
                idle = None;
            } else if idle.get_or_insert_with(Instant::now).elapsed() > self.set.times.idle {
                break;
            }
            let (new, number) = self.numbered();
            if new != t {
                self.retune(&mut *dev, &mut work, &mut room, &t, &new)?;
                t = new;
            }
            if std::mem::replace(&mut work.number, number) != number {
                self.keep();
            }
            let asked = Instant::now();
            match dev.read(&mut room) {
                Got::Samples(n) => {
                    heard = Instant::now();
                    if pace.races(n, t.rate, nanos(heard - std::mem::replace(&mut last, heard))) {
                        return Err("the radio gave the same samples again: it is opened anew".into());
                    }
                    work.came = micros();
                    work.block(&t, &room[..n], asked)?;
                }
                got => {
                    if matches!(got, Got::Lost(_)) {
                        work.lost();
                    }
                    if heard.elapsed() > self.set.times.silent {
                        return Err("the radio stopped sending samples".into());
                    }
                }
            }
        }
        dev.stop()
    }

    fn retune(&self, dev: &mut dyn Source, work: &mut Work, room: &mut Vec<C32>, was: &Tuning, new: &Tuning) -> Result<(), String> {
        let restart = (was.rate, was.fft) != (new.rate, new.fft);
        if restart {
            dev.stop()?;
        }
        configure(dev, &self.set.record, new, Some(was))?;
        if restart || !receiver_stays(was, new) {
            work.anew();
        }
        if centre(new) != centre(was) {
            if !restart {
                self.drain(dev, work, room);
            }
            let filling = if restart { 0 } else { dev.buffer() as u64 }; // a stream that starts now holds nothing old
            work.settling = Some((Settle::new(new.rate, nanos(self.set.times.settle), filling), Instant::now()));
            work.next = Instant::now();
        }
        if restart {
            work.look = analyzer(self, new)?;
            room.resize(new.fft * SPECTRA, C32::new(0.0, 0.0));
            dev.start()?;
            work.broken();
        }
        Ok(())
    }

    /// Reads away what the driver held as the radio took its last setting. It gives the oldest first, so after as many
    /// samples as any driver holds the rest is newer, also where a slow computer never finds it empty.
    fn drain(&self, dev: &mut dyn Source, work: &mut Work, room: &mut [C32]) {
        let mut read = 0;
        while read < HELD {
            match dev.held(room) {
                Got::Samples(n) => {
                    work.taken += n as u64;
                    read += n as u64;
                }
                Got::Nothing => return,
                // what is read away here is passed over anyway: it is no sound, and no gap in it
                Got::Lost(_) => {
                    lock(&self.state).overflows += 1;
                    work.broken();
                    read += room.len() as u64;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_of_air_may_wait_at_any_rate() {
        assert_eq!([(8_000_000, 32_768), (2_000_000, 32_768), (10_000_000, 2_048), (1_000, 32_768), (1, 0)].map(|(rate, n)| a_second(rate, n)), [244, 61, DEVICE_BLOCKS, 1, 1]);
    }
}
