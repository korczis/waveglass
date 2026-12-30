//! A recording from a file, read by the records that read the air: a Flipper Zero's `.sub`, and the bare
//! samples a HackRF, rtl_433 or URH writes. What enters as pulses is never called samples: the answer
//! says which `layers` ran, and what the file only claims stands under `claimed`, not under a reading.
//!
//! The answer is JSON (`waveglass-recording/1`) with a `status`: valid, ambiguous, partial, no_match,
//! unsupported (a format nothing here reads, with `why`) or error (a file that is not what it says).
//! A device's own number is left out of it, as it is of what is heard on the air (devices.rs).
//!
//! A file is read in pieces ([`Reading`]), so it may be of any length: the memory is that of a piece and of the
//! answer. It is gone through twice, because what comes last bears on the first: how quiet a recording is, and
//! the lines of a `.sub` that say what its pulses are. What the answer has no room for is counted in `left_out`.
use std::collections::BTreeMap;

use algoglyph_kernels::dsp::burst::{FEWEST_RUNS, QUIET_S, RATES};
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};

use crate::carrier::{reads, RATE_MAX};
use crate::devices::{protocol, Devices};
use spectrum_core::block::{Block, Format as Sample};

/// The most bursts told, of a file of pulses.
pub const BURSTS: usize = 64;
/// The noise before and after the samples, in seconds: the receiver learns the band before it hears a burst.
const AROUND_S: f64 = 0.1;
/// Samples given to the receiver at once.
const BLOCK: usize = 32_768;
/// The samples looked at together for how quiet a recording is.
const LOOK: usize = 256;
/// The looks kept one by one, as many as a file of 256 MiB has; of a longer one they are counted by their level.
const LOOKS: usize = 1 << 19;
/// The share of the time that the first pass over a file of samples takes: measured 15 to 22 % at 40, 60 and 160 MiB.
const FIRST: f64 = 0.18;
/// The most devices told that are no longer in the receiver's list when the recording ends.
pub const EARLIER: usize = 256;
/// The longest word of a Flipper's file, in bytes: a length or what a line says.
const WORD: usize = 1 << 16;
/// How a Flipper's file begins.
const FLIPPER: &[u8] = b"Filetype: Flipper SubGhz";

/// How a sample lies in the file: I, then Q, whole numbers of two bytes and floats with the low byte first.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Format {
    /// Signed bytes, as a HackRF writes them.
    Cs8,
    /// Unsigned bytes around 127.5, as an RTL-SDR writes them.
    Cu8,
    /// Signed 16-bit numbers.
    Cs16,
    /// Unsigned 16-bit numbers around 32767.5.
    Cu16,
    /// 32-bit floats, full scale at 1.
    Cf32,
}
/// The name of each format, and how files of it end: HackRF, rtl_433 and URH each have their own.
pub const FORMATS: [(&str, Format, &[&str]); 5] = [
    ("cs8", Format::Cs8, &["cs8", "complex16s", "c8"]),
    ("cu8", Format::Cu8, &["cu8", "complex16u"]),
    ("cs16", Format::Cs16, &["cs16", "complex32s", "c16"]),
    ("cu16", Format::Cu16, &["cu16", "complex32u"]),
    ("cf32", Format::Cf32, &["cf32", "complex", "cfile", "fc32"]),
];
impl Format {
    /// The format of that name in [`FORMATS`], if there is one.
    pub fn named(name: &str) -> Option<Self> {
        FORMATS.iter().find(|(n, ..)| *n == name).map(|f| f.1)
    }
    fn of_file(name: &str) -> Option<Self> {
        let end = name.rsplit('.').next()?.to_lowercase();
        FORMATS.iter().find(|f| f.2.contains(&end.as_str())).map(|f| f.1)
    }
    fn name(self) -> &'static str {
        FORMATS.iter().find(|f| f.1 == self).map_or("", |f| f.0)
    }
    /// The bytes of one sample.
    fn size(self) -> usize {
        match self { Self::Cs8 | Self::Cu8 => 2, Self::Cs16 | Self::Cu16 => 4, Self::Cf32 => 8 }
    }
    fn sample(self, b: &[u8]) -> C32 {
        let two = |i: usize| [b[i], b[i + 1]];
        let one = |k: usize| match self {
            Self::Cs8 => f32::from(b[k] as i8) / 128.0,
            Self::Cu8 => (f32::from(b[k]) - 127.5) / 127.5,
            Self::Cs16 => f32::from(i16::from_le_bytes(two(2 * k))) / 32_768.0,
            Self::Cu16 => (f32::from(u16::from_le_bytes(two(2 * k))) - 32_767.5) / 32_767.5,
            Self::Cf32 => f32::from_le_bytes([b[4 * k], b[4 * k + 1], b[4 * k + 2], b[4 * k + 3]]),
        };
        C32::new(one(0), one(1))
    }
}

/// What is said of a file beside it. The file's name may say the rest; nothing is guessed.
#[derive(Clone, Copy, Default)]
pub struct Given {
    /// How a sample lies in the file.
    pub format: Option<Format>,
    /// Samples a second.
    pub rate: Option<u32>,
    /// The frequency the radio was tuned to, in hertz.
    pub centre: Option<f64>,
}
impl Given {
    /// From the settings of a page or an agent: `format`, `rate` in samples a second, `centre` in hertz.
    pub fn of(v: &Value) -> Result<Self, String> {
        let format = match v["format"].as_str().filter(|s| !s.is_empty()) {
            Some(name) => Some(Format::named(name).ok_or(format!("there is no format {name:?}: {}", FORMATS.map(|f| f.0).join(", ")))?),
            None => None,
        };
        Ok(Self { format, rate: v["rate"].as_u64().and_then(|r| u32::try_from(r).ok()), centre: v["centre"].as_f64() })
    }
}

/// The rate and the centre a name carries as rtl_433 writes them: `g001_433.92M_250k.cu8`.
fn told(name: &str) -> (Option<u32>, Option<f64>) {
    let stem = name.rsplit_once('.').map_or(name, |n| n.0);
    let part = |unit: char| stem.split('_').find_map(|p| p.strip_suffix(unit)?.parse::<f64>().ok()).filter(|n| *n > 0.0);
    (part('k').map(|k| (k * 1e3).round() as u32), part('M').map(|m| (m * 1e6).round()))
}

fn answer(status: &str, why: &str, format: &str, more: Value) -> Value {
    let mut out = json!({ "schema": "waveglass-recording/1", "status": status, "why": if why.is_empty() { Value::Null } else { json!(why) }, "format": format });
    for (k, v) in more.as_object().into_iter().flatten() {
        out[k] = v.clone();
    }
    out
}

/// What a file holds, all of it at hand. `name` is its name alone, without where it lies.
pub fn read(bytes: &[u8], name: &str, given: Given, records: &[Value]) -> Value {
    let mut reading = Reading::new(bytes.len() as u64, name, given, records.to_vec());
    while let Some(at) = reading.wants() {
        reading.take(&bytes[at as usize..]);
    }
    reading.answer()
}

/// A file read in pieces of any size, each from where [`Reading::wants`] says: the answer is the one of the whole.
///
/// ```
/// use waveglass_dsp::recording::{read, Given, Reading};
///
/// let file = b"Filetype: Flipper SubGhz Key File\nFrequency: 433920000\nProtocol: Princeton\nBit: 24\n";
/// let mut reading = Reading::new(file.len() as u64, "gate.sub", Given::default(), vec![]);
/// while let Some(at) = reading.wants() {
///     let rest = &file[at as usize..];
///     reading.take(&rest[..rest.len().min(7)]);
/// }
/// let said = reading.answer();
/// assert_eq!(said["claimed"]["protocol"], "Princeton");
/// assert_eq!(said, read(file, "gate.sub", Given::default(), &[]));
/// ```
pub struct Reading {
    name: String,
    given: Given,
    records: Vec<Value>,
    len: u64,
    /// The bytes taken in this pass over the file.
    at: u64,
    /// What the bytes of the first pass and of the second come to.
    sums: [Sum; 2],
    stage: Stage,
}

/// What the bytes are read for. A stage begins at the first byte of the file.
enum Stage {
    /// What the file is.
    Head(Vec<u8>),
    /// How quiet its samples are.
    Quiet(Cut, Levels, Box<Air>),
    /// What was sent in them.
    Air(Cut, Box<Air>),
    /// What a Flipper says of its pulses, and whether they are lengths.
    Words(Lines, Words),
    /// What was sent in them.
    Pulses(Lines, Box<Pulses>),
    Told(Value),
}

impl Reading {
    /// A file `len` bytes long, called `name`, without where it lies.
    pub fn new(len: u64, name: &str, given: Given, records: Vec<Value>) -> Self {
        let mut new = Self { name: name.to_owned(), given, records, len, at: 0, sums: Default::default(), stage: Stage::Head(Vec::new()) };
        if len == 0 {
            new.take(&[]);
        }
        new
    }
    /// Where in the file the next piece begins; None once the answer is there.
    pub fn wants(&self) -> Option<u64> {
        (!matches!(self.stage, Stage::Told(_))).then_some(self.at)
    }
    /// How much of the work is done, 0 to 1.
    pub fn share(&self) -> f64 {
        let pass = self.at as f64 / self.len.max(1) as f64;
        match self.stage {
            Stage::Head(_) => 0.0,
            Stage::Quiet(..) | Stage::Words(..) => FIRST * pass,
            Stage::Air(..) | Stage::Pulses(..) => FIRST + (1.0 - FIRST) * pass,
            Stage::Told(_) => 1.0,
        }
    }
    /// The next piece, of any length; an empty one says that the file ends here.
    pub fn take(&mut self, piece: &[u8]) {
        let left = self.len - self.at;
        let piece = &piece[..usize::try_from(left).unwrap_or(usize::MAX).min(piece.len())];
        if piece.is_empty() && left > 0 && self.wants().is_some() {
            self.stage = Stage::Told(answer("error", &format!("the file ended after {} of its {} bytes", self.at, self.len), "", json!({})));
            return;
        }
        self.at += piece.len() as u64;
        let last = self.at == self.len;
        match self.stage {
            Stage::Quiet(..) | Stage::Words(..) => self.sums[0].add(piece),
            Stage::Air(..) | Stage::Pulses(..) => {
                self.sums[1].add(piece);
                if last && self.sums[0] != self.sums[1] {
                    self.stage = Stage::Told(answer("error", "the file changed while it was read: read it once more", "", json!({})));
                    return;
                }
            }
            Stage::Head(_) | Stage::Told(_) => {}
        }
        self.stage = match std::mem::replace(&mut self.stage, Stage::Told(Value::Null)) {
            Stage::Head(mut head) => {
                head.extend(piece.iter().take(FLIPPER.len() - head.len()));
                if last || head.len() == FLIPPER.len() { self.at = 0; self.begin(&head) } else { Stage::Head(head) }
            }
            Stage::Quiet(mut cut, mut levels, mut air) => {
                let format = air.format;
                cut.take(piece, |look| levels.put(level(look, format)));
                if last { self.at = 0; air.quiet(levels.tenth()); Stage::Air(Cut::new(format.size()), air) } else { Stage::Quiet(cut, levels, air) }
            }
            Stage::Air(mut cut, mut air) => {
                let format = air.format;
                cut.take(piece, |sample| air.put(format.sample(sample)));
                if last { Stage::Told(air.told(self.len)) } else { Stage::Air(cut, air) }
            }
            Stage::Words(mut lines, mut words) => {
                lines.take(piece, last, |said| words.put(said));
                if last { self.at = 0; words.told(&mut self.records) } else { Stage::Words(lines, words) }
            }
            Stage::Pulses(mut lines, mut pulses) => {
                lines.take(piece, last, |said| pulses.put(said));
                if last { Stage::Told(pulses.told()) } else { Stage::Pulses(lines, pulses) }
            }
            told @ Stage::Told(_) => told,
        };
    }
    /// What the file holds, once it wants no more of it.
    pub fn answer(self) -> Value {
        match self.stage {
            Stage::Told(said) => said,
            _ => answer("error", "the file was not read to its end", "", json!({})),
        }
    }

    fn begin(&mut self, head: &[u8]) -> Stage {
        if head == FLIPPER {
            return Stage::Words(Lines::default(), Words::default());
        }
        match self.given.format.or_else(|| Format::of_file(&self.name)) {
            Some(format) => self.samples(format),
            None if self.name.to_lowercase().rsplit('.').next().is_some_and(|end| end.starts_with("sigmf")) => Stage::Told(answer("unsupported", "a SigMF recording is not read here: give its samples alone, with their format, rate and centre", "sigmf", json!({}))),
            None => Stage::Told(answer("unsupported", "neither the file nor its name says what it is: say the format of its samples", "", json!({}))),
        }
    }

    fn samples(&mut self, format: Format) -> Stage {
        let (given, named) = (self.given, told(&self.name));
        let (rate, centre) = (given.rate.or(named.0), given.centre.or(named.1));
        let from = |own: bool, name: bool| if own { "said" } else if name { "the file's name" } else { "nothing" };
        let facts = json!({ "rate": rate, "hz": centre, "layers": [],
            "known_from": { "format": from(given.format.is_some(), true), "rate": from(given.rate.is_some(), named.0.is_some()), "hz": from(given.centre.is_some(), named.1.is_some()) } });
        let no = |status: &str, why: &str, facts: Value| Stage::Told(answer(status, why, format.name(), facts));
        let (Some(rate), Some(centre)) = (rate, centre) else {
            return no("error", "samples alone do not say how fast they were taken or where: say the rate and the centre", facts);
        };
        if self.len % format.size() as u64 != 0 || self.len == 0 {
            return no("error", &format!("{} bytes are no whole number of {} samples", self.len, format.name()), facts);
        }
        let most = RATES.1.min(RATE_MAX);
        if !(RATES.0..=most).contains(&rate) {
            return no("unsupported", &format!("the receiver takes {} to {} samples a second", RATES.0, most), facts);
        }
        // a radio is tuned until the band around a carrier is whole; a recording is what it is, so of keyed bursts the
        // carrier alone has to be in it
        let holds = |r: &Value| reads(r, rate, centre.round() as i64) || (r["radio"]["kind"] == "ook" && r["radio"]["mhz"].as_f64().is_some_and(|m| (m * 1e6 - centre).abs() < f64::from(rate) / 2.0));
        if !self.records.iter().any(holds) {
            return no("unsupported", "no device of a known protocol sends in this span", facts);
        }
        // the shortest silence that takes a device from the receiver's list: it is looked at twice as often
        let silent = self.records.iter().filter_map(|r| r["silent_s"].as_f64()).fold(20.0, f64::min);
        let Some(devices) = Devices::new(rate, std::mem::take(&mut self.records)) else { return no("unsupported", "a rate the receiver does not take", facts) };
        Stage::Quiet(Cut::new(LOOK * format.size()), Levels::default(), Box::new(Air { format, rate, centre, facts, devices, level: 0.0, seed: 11, heard: 0, block: Vec::with_capacity(BLOCK),
            every: (silent / 2.0 * f64::from(rate)) as u64, listed: 0, news: false, seen: BTreeMap::new() }))
    }
}

/// What bytes come to, whatever the pieces they come in: their sum, and the sum of all the sums on the way, which
/// also tells their order. A file written over between the two passes comes to another one.
#[derive(Default, PartialEq)]
struct Sum(u64, u64);
impl Sum {
    fn add(&mut self, piece: &[u8]) {
        for b in piece {
            self.0 = self.0.wrapping_add(u64::from(*b));
            self.1 = self.1.wrapping_add(self.0);
        }
    }
}

/// Whole parts of `size` bytes out of pieces that end anywhere.
struct Cut {
    size: usize,
    /// The part begun, shorter than a whole one.
    rest: Vec<u8>,
}
impl Cut {
    fn new(size: usize) -> Self {
        Self { size, rest: Vec::with_capacity(size) }
    }
    fn take(&mut self, mut piece: &[u8], mut each: impl FnMut(&[u8])) {
        if !self.rest.is_empty() {
            let (first, more) = piece.split_at(piece.len().min(self.size - self.rest.len()));
            self.rest.extend_from_slice(first);
            piece = more;
            if self.rest.len() < self.size {
                return;
            }
            each(&self.rest);
            self.rest.clear();
        }
        let whole = piece.chunks_exact(self.size);
        self.rest.extend_from_slice(whole.remainder());
        whole.for_each(each);
    }
}

/// How strong a look of samples is.
fn level(look: &[u8], format: Format) -> f32 {
    (look.chunks_exact(format.size()).map(|b| format.sample(b)).map(|s| s.re * s.re + s.im * s.im).sum::<f32>() / (2 * LOOK) as f32).sqrt()
}

/// The levels of all looks: each of them, and when they are many, how many lie at each level, steps of less than
/// a hundredth apart.
#[derive(Default)]
struct Levels {
    each: Vec<f32>,
    steps: Vec<u64>,
}
impl Levels {
    /// The step of a level: what a float has over its lowest 16 bits, which grows with it.
    fn step(level: f32) -> usize {
        (level.to_bits() >> 16) as usize
    }
    fn put(&mut self, level: f32) {
        if !level.is_finite() {
            return;
        }
        if self.each.len() < LOOKS && self.steps.is_empty() {
            return self.each.push(level);
        }
        if self.steps.is_empty() {
            self.steps = vec![0; 1 << 16];
            for one in std::mem::take(&mut self.each) {
                self.steps[Self::step(one)] += 1;
            }
        }
        self.steps[Self::step(level)] += 1;
    }
    /// The level of the quietest tenth. A recording that begins inside a burst has no quiet of its own to learn
    /// from, so noise of this level is put around it.
    fn tenth(mut self) -> f32 {
        self.each.sort_by(f32::total_cmp);
        let one = self.each.get(self.each.len() / 10).copied();
        let mut left = self.steps.iter().sum::<u64>() / 10;
        let step = self.steps.iter().position(|n| { let here = left < *n; left = left.saturating_sub(*n); here });
        one.or(step.map(|s| f32::from_bits((s as u32) << 16))).unwrap_or(0.0).max(0.003)
    }
}

/// Samples on their way through the receiver of the air, with noise before and after them.
struct Air {
    format: Format,
    rate: u32,
    centre: f64,
    facts: Value,
    devices: Devices,
    /// How strong the noise is, and where its numbers stand.
    level: f32,
    seed: u64,
    /// The samples the receiver was given.
    heard: u64,
    block: Vec<C32>,
    /// The receiver's list is looked at every so many samples, was looked at last there, and has something new.
    every: u64,
    listed: u64,
    news: bool,
    /// What was last told of each device that is remembered, by its number.
    seen: BTreeMap<u64, Value>,
}
impl Air {
    /// The noise at one end.
    fn quiet(&mut self, level: f32) {
        self.level = level;
        for _ in 0..(AROUND_S * f64::from(self.rate)) as usize {
            let mut one = || { self.seed = self.seed * 48_271 % 2_147_483_647; self.seed as f32 / 2_147_483_647.0 };
            let (r, turn) = (level * (-2.0 * (1.0 - one()).max(1e-9).ln()).sqrt(), std::f32::consts::TAU * one());
            self.put(C32::new(r * turn.cos(), r * turn.sin()));
        }
    }
    fn put(&mut self, sample: C32) {
        self.block.push(sample);
        if self.block.len() == BLOCK {
            self.hear();
        }
    }
    fn hear(&mut self) {
        let part = Block { source: 0, epoch: 0, first: self.heard, count: self.block.len() as u32, rate: self.rate, centre: self.centre.round() as i64, format: Sample::F32 };
        self.heard += self.block.len() as u64;
        self.news |= self.devices.process(&part, &self.block, self.heard as f64 / f64::from(self.rate) - AROUND_S) > 0;
        self.block.clear();
        if self.news && self.heard - self.listed >= self.every {
            self.list();
        }
    }
    /// What the receiver tells now. A device it will drop, silent for long or one too many, is remembered here.
    fn list(&mut self) -> Value {
        let report = self.devices.report();
        for device in report["devices"].as_array().into_iter().flatten() {
            let (mut one, number) = (device.clone(), device["device"].as_u64().unwrap_or(0));
            if let Some(all) = one.as_object_mut() { all.remove("trend"); }
            self.seen.insert(number, one);
            if self.seen.len() > EARLIER {
                self.seen.pop_first();
            }
        }
        (self.listed, self.news) = (self.heard, false);
        report
    }
    fn told(mut self, len: u64) -> Value {
        self.quiet(self.level);
        self.hear();
        let report = self.list();
        let all = |k: &str| report[k].as_array().into_iter().flatten();
        let count = |k: &str| report[k].as_u64().unwrap_or(0);
        for device in all("devices") {
            self.seen.remove(&device["device"].as_u64().unwrap_or(0));
        }
        let status = [("read", "valid"), ("ambiguous", "ambiguous"), ("partial", "partial")].into_iter().find(|(k, _)| count(k) > 0).map_or("no_match", |s| s.1);
        let left = [
            // the receiver counts them itself: one with a short silence may have come and gone between two looks
            ("devices", self.devices.named() - (all("devices").count() + self.seen.len()) as u64),
            ("trends", all("devices").filter(|d| d["trend"][0]["at"].as_f64() > d["first"].as_f64()).count() as u64),
            ("unsure", count("ambiguous") - all("unsure").count() as u64),
            ("unread", self.devices.crowded()),
        ];
        let mut facts = self.facts;
        facts["layers"] = json!(["iq", "burst", "pulses", "bits", "frame", "integrity", "fields"]);
        facts["seconds"] = json!(((len / self.format.size() as u64) as f64 / f64::from(self.rate) * 1e3).round() / 1e3);
        if !self.seen.is_empty() {
            facts["earlier"] = self.seen.into_values().rev().collect();
        }
        left_out(&mut facts, &left);
        facts["report"] = report;
        answer(status, "", self.format.name(), facts)
    }
}

/// How many of each there were that the answer has no room for; nothing where it has them all.
fn left_out(facts: &mut Value, counts: &[(&str, u64)]) {
    for (what, n) in counts.iter().filter(|c| c.1 > 0) {
        facts["left_out"][*what] = json!(n);
    }
}

/// The lines of a Flipper's file that are read here, the pulses last.
const KEYS: [&[u8]; 5] = [b"Frequency", b"Preset", b"Protocol", b"Bit", b"RAW_Data"];
const RAW: usize = 4;

/// What a line says.
enum Said<'a> {
    /// What stands after one of [`KEYS`], but the pulses.
    Key(usize, &'a str),
    /// A word of the pulses, and the number of its line.
    Word(u64, &'a str),
    /// A word longer than any length is, in the line of that number.
    Long(u64),
}

/// The text of a Flipper's file, a word or the rest of a line at a time.
#[derive(Default)]
struct Lines {
    /// The lines that are over.
    over: u64,
    /// What this line is, once that is known: one of [`KEYS`], or None for any other.
    line: Option<Option<usize>>,
    text: Vec<u8>,
}
impl Lines {
    /// `last` says that the file ends with this piece.
    fn take(&mut self, piece: &[u8], last: bool, mut each: impl FnMut(Said)) {
        for b in piece {
            match (self.line, *b) {
                (_, b'\n') => {
                    self.word(&mut each);
                    (self.line, self.over) = (None, self.over + 1);
                }
                (None, b':') => {
                    self.line = Some(KEYS.iter().position(|k| *k == self.text));
                    self.text.clear();
                }
                (None, _) if self.text.len() == KEYS[0].len() => self.line = Some(None),
                (Some(Some(RAW)), b' ' | b'\t'..=b'\r') => self.word(&mut each),
                (Some(None), _) => {}
                (Some(_), _) if self.text.len() == WORD => {
                    each(Said::Long(self.over + 1));
                    self.line = Some(None);
                }
                (_, b) => self.text.push(b),
            }
        }
        if last {
            self.word(&mut each);
        }
    }
    /// The word or the line that ends here. A character that is no UTF-8 is taken for the sign that says so.
    fn word(&mut self, each: &mut impl FnMut(Said)) {
        if let Some(Some(key)) = self.line {
            let text = String::from_utf8_lossy(&self.text);
            if key == RAW {
                text.split_whitespace().for_each(|w| each(Said::Word(self.over + 1, w)));
            } else {
                each(Said::Key(key, text.trim()));
            }
        }
        self.text.clear();
    }
}

/// A word of the pulses as microseconds: a pulse above zero, a gap below it.
fn length(word: &str, line: u64) -> Result<i64, String> {
    match word.parse::<i32>() {
        Err(_) => Err(format!("line {line}: {word:?} is no length in microseconds")),
        Ok(0) => Err(format!("line {line}: a pulse of no length")),
        Ok(us) => Ok(us.into()),
    }
}

/// What a Flipper's file says of itself, gathered before its pulses are read: a line may stand after them.
#[derive(Default)]
struct Words {
    keys: [Option<String>; RAW],
    /// The first thing that is wrong with its pulses, and whether it has any.
    wrong: Option<String>,
    any: bool,
}
impl Words {
    fn put(&mut self, said: Said) {
        match said {
            Said::Key(k, text) => { self.keys[k].get_or_insert_with(|| text.to_owned()); }
            Said::Long(n) => { self.wrong.get_or_insert_with(|| format!("line {n}: a word longer than {WORD} bytes")); }
            Said::Word(n, word) if self.wrong.is_none() => { self.wrong = length(word, n).err(); self.any = true; }
            Said::Word(..) => {}
        }
    }
    fn told(self, records: &mut Vec<Value>) -> Stage {
        let [hz, preset, protocol, bits] = self.keys;
        let hz = hz.and_then(|f| f.parse::<f64>().ok()).filter(|f| *f > 0.0);
        let (preset, protocol) = (preset.unwrap_or_default(), protocol.unwrap_or_default());
        let of = |layers: &[&str]| json!({ "hz": hz, "preset": preset, "layers": layers });
        let no = |status: &str, why: &str, format: &str| Stage::Told(answer(status, why, format, of(&[])));
        match protocol.as_str() {
            "RAW" => {}
            "BIN_RAW" => return no("unsupported", "BIN_RAW holds the levels of a clock, which nothing here reads", "flipper-bin-raw"),
            "" => return no("error", "the file names no protocol", "flipper"),
            // the Flipper read it already: its word is a claim, and there is no signal left to judge it by
            _ => {
                let mut out = answer("unsupported", "the file holds what the Flipper read, not the signal: nothing here can confirm it", "flipper-key", of(&[]));
                out["claimed"] = json!({ "protocol": protocol, "bits": bits.and_then(|b| b.parse::<u64>().ok()) });
                return Stage::Told(out);
            }
        }
        if !preset.contains("Ook") {
            // each stands in a call of its own: scripts/i18n.mjs finds the sentences a file is refused with there
            if ["2FSK", "GFSK", "MSK"].iter().any(|keying| preset.contains(keying)) {
                return no("unsupported", "it was received by its frequency (FSK), which no record here reads", "flipper-raw");
            }
            return no("unsupported", "its preset does not say how the carrier was received", "flipper-raw");
        }
        if let Some(why) = self.wrong {
            return no("error", &why, "flipper-raw");
        }
        if !self.any {
            return no("error", "the file holds no RAW_Data", "flipper-raw");
        }
        let facts = of(&["pulses", "bits", "frame", "integrity", "fields"]);
        Stage::Pulses(Lines::default(), Box::new(Pulses { runs: Runs::default(), heard: Heard { records: std::mem::take(records), hz, facts, count: 0, told: Default::default() } }))
    }
}

/// How a burst's answer ranks: those that say something first, or a noisy recording would push them out.
const RANKS: [&str; 4] = ["valid", "ambiguous", "partial", "no_match"];

/// The bursts of a Flipper's file on their way through the records.
struct Pulses {
    runs: Runs,
    heard: Heard,
}
struct Heard {
    records: Vec<Value>,
    hz: Option<f64>,
    facts: Value,
    count: u64,
    /// The first of each rank.
    told: [Vec<Value>; RANKS.len()],
}
impl Pulses {
    fn put(&mut self, said: Said) {
        if let Said::Word(n, word) = said {
            // a word that is none was refused in the pass before this one
            length(word, n).into_iter().for_each(|us| self.runs.put(us, &mut |at, runs| self.heard.burst(at, runs)));
        }
    }
    fn told(mut self) -> Value {
        self.runs.end(&mut |at, runs| self.heard.burst(at, runs));
        let Heard { mut facts, count, told, .. } = self.heard;
        let status = told.iter().position(|t| !t.is_empty()).map_or(RANKS[3], |k| RANKS[k]);
        let told: Vec<Value> = told.into_iter().flatten().take(BURSTS).collect();
        left_out(&mut facts, &[("bursts", count - told.len() as u64)]);
        (facts["bursts"], facts["heard"]) = (json!(count), json!(told));
        answer(status, "", "flipper-raw", facts)
    }
}
impl Heard {
    fn burst(&mut self, at: f64, runs: Vec<f64>) {
        let burst = json!({ "hz": self.hz, "runs": runs });
        let said = protocol::examine(&self.records, &burst).unwrap_or_default(); // never longer than it takes: `Runs`
        self.count += 1;
        let rank = RANKS.iter().position(|s| said["status"] == *s).unwrap_or(3);
        if self.told[rank].len() == BURSTS {
            return;
        }
        let told_of = |k: &str| said[k].as_array().into_iter().flatten().map(shown).collect::<Vec<_>>();
        let mut one = json!({ "status": said["status"], "readings": told_of("readings"), "candidates": told_of("candidates") });
        (one["at"], one["count"]) = (json!((at * 1e3).round() / 1e3), json!(runs.len()));
        self.told[rank].push(one);
    }
}

/// A candidate as it is told: without the device's own number, and without the bits, which hold it.
fn shown(c: &Value) -> Value {
    let mut values = c["values"].as_object().cloned().unwrap_or_default();
    let numbered = values.remove("id").is_some();
    json!({ "protocol": c["protocol"], "status": c["status"], "why": c["why"], "integrity": c["integrity"], "count": c["count"], "numbered": numbered, "values": values })
}

/// The bursts of a stream of pulses and gaps: when each began, in seconds, and its pulses and gaps in turn, in
/// microseconds, a pulse first. Two of one kind in a row are one that was cut in two.
#[derive(Default)]
struct Runs {
    /// The pulse or gap that may go on.
    last: i64,
    one: Vec<f64>,
    now: f64,
    began: f64,
}
impl Runs {
    fn put(&mut self, us: i64, each: &mut impl FnMut(f64, Vec<f64>)) {
        if (self.last > 0) == (us > 0) && self.last != 0 {
            self.last += us;
            return;
        }
        let whole = std::mem::replace(&mut self.last, us);
        self.run(whole, each);
    }
    /// The file is over: silence follows.
    fn end(&mut self, each: &mut impl FnMut(f64, Vec<f64>)) {
        self.run(self.last, each);
        self.run(-i64::from(i32::MAX), each);
    }
    fn run(&mut self, us: i64, each: &mut impl FnMut(f64, Vec<f64>)) {
        let long = us.unsigned_abs() as f64;
        if us < 0 && long >= QUIET_S * 1e6 {
            let burst = std::mem::take(&mut self.one);
            if burst.len() >= FEWEST_RUNS {
                each(self.began, burst);
            }
        } else if us > 0 || !self.one.is_empty() {
            if self.one.is_empty() {
                self.began = self.now;
            }
            self.one.push(long);
            if self.one.len() > protocol::MAX_RUNS {
                self.cut(each);
            }
        }
        self.now += long / 1e6;
    }
    /// A burst longer than the decoder takes, such as noise with no quiet in it, is cut at the longest gap of its
    /// second half, as soon as it is that long. A device leaves its longest gaps between its rows.
    fn cut(&mut self, each: &mut impl FnMut(f64, Vec<f64>)) {
        let gaps = (protocol::MAX_RUNS / 2 + 1..protocol::MAX_RUNS).step_by(2);
        let at = gaps.max_by(|a, b| self.one[*a].total_cmp(&self.one[*b])).unwrap_or(1);
        let rest = self.one.split_off(at + 1);
        let mut burst = std::mem::replace(&mut self.one, rest);
        let long = burst.iter().sum::<f64>() / 1e6;
        burst.pop();
        each(self.began, burst);
        self.began += long;
    }
}

/// The bursts of a file's RAW_Data, as [`Reading`] hears them: when each began, in seconds, and its runs in microseconds.
pub fn runs(text: &str) -> Result<Vec<(f64, Vec<f64>)>, String> {
    let (mut words, mut runs, mut out) = (Words::default(), Runs::default(), Vec::new());
    Lines::default().take(text.as_bytes(), true, |said| {
        if let Said::Word(n, word) = said {
            length(word, n).into_iter().for_each(|us| runs.put(us, &mut |at, burst| out.push((at, burst))));
        }
        words.put(said);
    });
    runs.end(&mut |at, burst| out.push((at, burst)));
    match words.wrong {
        Some(why) => Err(why),
        None if words.any => Ok(out),
        None => Err("the file holds no RAW_Data".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_quietest_tenth_of_very_many_looks_is_found_by_their_steps() {
        let level = |i: usize| 0.004 + (i * 7_919 % 1_000_003) as f32 / 2e6;
        for n in [0, 9, 1_000, LOOKS, LOOKS + 1, 3 * LOOKS] {
            let (mut some, mut all) = (Levels::default(), (0..n).map(level).collect::<Vec<_>>());
            some.put(f32::NAN);
            all.iter().for_each(|l| some.put(*l));
            assert_eq!(some.steps.is_empty(), n <= LOOKS);
            assert!(some.each.len() <= LOOKS);
            all.sort_by(f32::total_cmp);
            let (is, right) = (some.tenth(), all.get(n / 10).copied().unwrap_or(0.003));
            assert!(if n <= LOOKS { is == right } else { is <= right && right < is * 1.008 }, "{n}: {is}, {right}");
        }
    }

    #[test]
    fn the_devices_remembered_are_bounded_and_those_first_heard_go() {
        let all: Value = serde_json::from_str(include_str!("../server/protocols.json")).unwrap();
        let record = all["protocols"].as_array().unwrap().iter().find(|r| r["id"] == "nexus-th").unwrap();
        let mut file = Vec::new();
        for (i, us) in protocol::encode(record, &record["example"]["values"]).unwrap()["runs"].as_array().unwrap().iter().enumerate() {
            file.extend((0..us.as_f64().unwrap() as u64 / 4).flat_map(|k| if i % 2 == 0 { [(60.0 * (k as f64 / 2.0).cos()) as i8 as u8, (60.0 * (k as f64 / 2.0).sin()) as i8 as u8] } else { [(k % 3) as u8, 0] }));
        }
        file.extend([0; 20_000]);
        let given = Given { format: Some(Format::Cs8), rate: Some(250_000), centre: Some(433_920_000.0) };
        let mut reading = Reading::new(file.len() as u64, "x", given, vec![record.clone()]);
        reading.take(&file);
        reading.take(&file);
        // as if a crowd had been there before
        let Stage::Air(cut, air) = &mut reading.stage else { panic!("it is at its samples") };
        air.seen = (1_000..1_000 + EARLIER as u64).map(|n| (n, json!({ "device": n }))).collect();
        cut.take(&file, |b| air.put(Format::Cs8.sample(b)));
        air.hear();
        assert_eq!(air.list()["devices"][0]["device"], 1);
        assert_eq!((air.seen.len(), air.seen.contains_key(&1), air.seen.contains_key(&1_000)), (EARLIER, false, true));
    }
}
