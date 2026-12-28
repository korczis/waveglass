//! A recording from a file, read by the records that read the air: a Flipper Zero's `.sub`, and the bare
//! samples a HackRF, rtl_433 or URH writes. What enters as pulses is never called samples: the answer
//! says which `layers` ran, and what the file only claims stands under `claimed`, not under a reading.
//!
//! The answer is JSON (`waveglass-recording/1`) with a `status`: valid, ambiguous, partial, no_match,
//! unsupported (a format nothing here reads, with `why`) or error (a file that is not what it says).
//! A device's own number is left out of it, as it is of what is heard on the air (devices.rs).
use algoglyph_kernels::dsp::burst::{FEWEST_RUNS, QUIET_S, RATES};
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};

use crate::carrier::{reads, RATE_MAX};
use crate::devices::{protocol, Devices};
use spectrum_core::block::{Block, Format as Sample};

/// The longest file read, in bytes.
pub const LONGEST: usize = 256 << 20;
/// The most bursts told, of a file of pulses.
pub const BURSTS: usize = 64;
/// The noise before and after the samples, in seconds: the receiver learns the band before it hears a burst.
const AROUND_S: f64 = 0.1;
/// Samples given to the receiver at once.
const BLOCK: usize = 32_768;
/// The bytes that are looked at for how quiet a recording is.
const LOOK: usize = 256;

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

/// What a file holds. `name` is its name alone, without where it lies.
pub fn read(bytes: &[u8], name: &str, given: Given, records: &[Value]) -> Value {
    if bytes.len() > LONGEST {
        return answer("error", &format!("the file is longer than {} MiB", LONGEST >> 20), "", json!({}));
    }
    if bytes.starts_with(b"Filetype: Flipper SubGhz") {
        return flipper(&String::from_utf8_lossy(bytes), records);
    }
    match given.format.or_else(|| Format::of_file(name)) {
        Some(format) => samples(bytes, format, name, given, records),
        None => answer("unsupported", "neither the file nor its name says what it is: say the format of its samples", "", json!({})),
    }
}

/// The value of a line `key: value` of a Flipper's file.
fn said<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    text.lines().find_map(|l| l.strip_prefix(key)?.strip_prefix(':')).map(str::trim)
}

fn flipper(text: &str, records: &[Value]) -> Value {
    let hz = said(text, "Frequency").and_then(|f| f.parse::<f64>().ok()).filter(|f| *f > 0.0);
    let (preset, protocol) = (said(text, "Preset").unwrap_or(""), said(text, "Protocol").unwrap_or(""));
    let of = |layers: &[&str]| json!({ "hz": hz, "preset": preset, "layers": layers });
    match protocol {
        "RAW" => {}
        "BIN_RAW" => return answer("unsupported", "BIN_RAW holds the levels of a clock, which nothing here reads", "flipper-bin-raw", of(&[])),
        "" => return answer("error", "the file names no protocol", "flipper", of(&[])),
        // the Flipper read it already: its word is a claim, and there is no signal left to judge it by
        _ => {
            let mut out = answer("unsupported", "the file holds what the Flipper read, not the signal: nothing here can confirm it", "flipper-key", of(&[]));
            out["claimed"] = json!({ "protocol": protocol, "bits": said(text, "Bit").and_then(|b| b.parse::<u64>().ok()) });
            return out;
        }
    }
    if !preset.contains("Ook") {
        let why = if preset.contains("2FSK") || preset.contains("GFSK") || preset.contains("MSK") { "it was received by its frequency (FSK), which no record here reads".to_owned() } else { "its preset does not say how the carrier was received".to_owned() };
        return answer("unsupported", &why, "flipper-raw", of(&[]));
    }
    let bursts = match runs(text) {
        Ok(b) => b,
        Err(why) => return answer("error", &why, "flipper-raw", of(&[])),
    };
    let mut told = Vec::new();
    for (at, runs) in &bursts {
        let burst = json!({ "hz": hz, "runs": runs });
        let said = protocol::examine(records, &burst).unwrap_or_default(); // never longer than it takes: `pieces`
        let told_of = |k: &str| said[k].as_array().into_iter().flatten().map(shown).collect::<Vec<_>>();
        let mut one = json!({ "status": said["status"], "readings": told_of("readings"), "candidates": told_of("candidates") });
        (one["at"], one["count"]) = (json!((at * 1e3).round() / 1e3), json!(runs.len()));
        told.push(one);
    }
    let is = |status: &str| told.iter().any(|b| b["status"] == status);
    let status = ["valid", "ambiguous", "partial"].into_iter().find(|s| is(s)).unwrap_or("no_match");
    let count = told.len();
    // those that say something first, or a noisy recording would push them out
    told.sort_by_key(|b| ["valid", "ambiguous", "partial"].iter().position(|s| b["status"] == *s).unwrap_or(3));
    told.truncate(BURSTS);
    let mut out = answer(status, "", "flipper-raw", of(&["pulses", "bits", "frame", "integrity", "fields"]));
    (out["bursts"], out["heard"]) = (json!(count), json!(told));
    out
}

/// A candidate as it is told: without the device's own number, and without the bits, which hold it.
fn shown(c: &Value) -> Value {
    let mut values = c["values"].as_object().cloned().unwrap_or_default();
    let numbered = values.remove("id").is_some();
    json!({ "protocol": c["protocol"], "status": c["status"], "why": c["why"], "integrity": c["integrity"], "count": c["count"], "numbered": numbered, "values": values })
}

/// A burst no longer than the decoder takes, as it is; a longer one, such as noise with no quiet in it, cut at
/// the longest gap of its second half as often as it takes. A device leaves its longest gaps between its rows.
fn pieces(mut began: f64, mut burst: Vec<f64>) -> Vec<(f64, Vec<f64>)> {
    let mut out = Vec::new();
    while burst.len() > protocol::MAX_RUNS {
        let gaps = (protocol::MAX_RUNS / 2 + 1..protocol::MAX_RUNS).step_by(2);
        let at = gaps.max_by(|a, b| burst[*a].total_cmp(&burst[*b])).unwrap_or(1);
        let rest = burst.split_off(at + 1);
        let long = burst.iter().sum::<f64>() / 1e6;
        burst.pop();
        out.push((began, burst));
        (began, burst) = (began + long, rest);
    }
    out.push((began, burst));
    out
}

/// The bursts of a file's RAW_Data: when each began, in seconds, and its pulses and gaps in turn, in
/// microseconds, a pulse first and last. A number above zero is a pulse and one below it a gap; the
/// lines are one stream, so two of one kind in a row are one that was cut in two.
pub fn runs(text: &str) -> Result<Vec<(f64, Vec<f64>)>, String> {
    let mut joined: Vec<i64> = Vec::new();
    for (n, line) in text.lines().enumerate() {
        for word in line.strip_prefix("RAW_Data:").unwrap_or("").split_whitespace() {
            let us: i32 = word.parse().map_err(|_| format!("line {}: {word:?} is no length in microseconds", n + 1))?;
            match (us, joined.last_mut()) {
                (0, _) => return Err(format!("line {}: a pulse of no length", n + 1)),
                (_, Some(last)) if (*last > 0) == (us > 0) => *last += i64::from(us),
                _ => joined.push(i64::from(us)),
            }
        }
    }
    if joined.is_empty() {
        return Err("the file holds no RAW_Data".into());
    }
    let (mut out, mut one, mut now, mut began): (Vec<(f64, Vec<f64>)>, Vec<f64>, f64, f64) = (Vec::new(), Vec::new(), 0.0, 0.0);
    for us in joined.into_iter().chain([-i64::from(i32::MAX)]) {
        let long = us.unsigned_abs() as f64;
        if us < 0 && long >= QUIET_S * 1e6 {
            let burst = std::mem::take(&mut one);
            out.extend(pieces(began, burst).into_iter().filter(|p| p.1.len() >= FEWEST_RUNS));
        } else if us > 0 || !one.is_empty() {
            if one.is_empty() {
                began = now;
            }
            one.push(long);
        }
        now += long / 1e6;
    }
    Ok(out)
}

fn samples(bytes: &[u8], format: Format, name: &str, given: Given, records: &[Value]) -> Value {
    let named = told(name);
    let (rate, centre) = (given.rate.or(named.0), given.centre.or(named.1));
    let from = |own: bool, name: bool| if own { "said" } else if name { "the file's name" } else { "nothing" };
    let mut facts = json!({ "rate": rate, "hz": centre, "layers": [],
        "known_from": { "format": from(given.format.is_some(), true), "rate": from(given.rate.is_some(), named.0.is_some()), "hz": from(given.centre.is_some(), named.1.is_some()) } });
    let no = |status: &str, why: &str, facts: Value| answer(status, why, format.name(), facts);
    let (Some(rate), Some(centre)) = (rate, centre) else {
        return no("error", "samples alone do not say how fast they were taken or where: say the rate and the centre", facts);
    };
    if bytes.len() % format.size() != 0 || bytes.is_empty() {
        return no("error", &format!("{} bytes are no whole number of {} samples", bytes.len(), format.name()), facts);
    }
    let most = RATES.1.min(RATE_MAX);
    if !(RATES.0..=most).contains(&rate) {
        return no("unsupported", &format!("the receiver takes {} to {} samples a second", RATES.0, most), facts);
    }
    // a radio is tuned until the band around a carrier is whole; a recording is what it is, so of keyed bursts the
    // carrier alone has to be in it
    let holds = |r: &Value| reads(r, rate, centre.round() as i64) || (r["radio"]["kind"] == "ook" && r["radio"]["mhz"].as_f64().is_some_and(|m| (m * 1e6 - centre).abs() < f64::from(rate) / 2.0));
    if !records.iter().any(holds) {
        return no("unsupported", "no device of a known protocol sends in this span", facts);
    }
    let Some(mut devices) = Devices::new(rate, records.to_vec()) else { return no("unsupported", "a rate the receiver does not take", facts) };
    let level = quiet(bytes, format);
    let around = (AROUND_S * f64::from(rate)) as usize;
    let (mut seed, mut heard, mut block) = (11u64, 0usize, Vec::with_capacity(BLOCK));
    let mut noise = move || {
        let mut one = || { seed = seed * 48_271 % 2_147_483_647; seed as f32 / 2_147_483_647.0 };
        let (r, turn) = (level * (-2.0 * (1.0 - one()).max(1e-9).ln()).sqrt(), std::f32::consts::TAU * one());
        C32::new(r * turn.cos(), r * turn.sin())
    };
    let whole = bytes.len() / format.size();
    let mut hear = |block: &mut Vec<C32>| {
        let part = Block { source: 0, epoch: 0, first: heard as u64, count: block.len() as u32, rate, centre: centre.round() as i64, format: Sample::F32 };
        heard += block.len();
        devices.process(&part, block, heard as f64 / f64::from(rate) - AROUND_S);
        block.clear();
    };
    for k in 0..whole + 2 * around {
        block.push(match k.checked_sub(around).filter(|i| *i < whole) {
            Some(i) => format.sample(&bytes[i * format.size()..]),
            None => noise(),
        });
        if block.len() == BLOCK {
            hear(&mut block);
        }
    }
    hear(&mut block);
    let report = devices.report();
    let some = |k: &str| report[k].as_u64() > Some(0);
    let status = match () {
        () if some("read") => "valid",
        () if some("ambiguous") => "ambiguous",
        () if some("partial") => "partial",
        () => "no_match",
    };
    facts["layers"] = json!(["iq", "burst", "pulses", "bits", "frame", "integrity", "fields"]);
    (facts["seconds"], facts["report"]) = (json!((whole as f64 / f64::from(rate) * 1e3).round() / 1e3), report);
    no(status, "", facts)
}

/// How quiet the recording is: the level of its quietest tenth. One that begins inside a burst has no
/// quiet of its own to learn from, so noise of this level is put around it.
fn quiet(bytes: &[u8], format: Format) -> f32 {
    let mut levels: Vec<f32> = bytes.chunks_exact(LOOK * format.size())
        .map(|c| (c.chunks_exact(format.size()).map(|b| format.sample(b)).map(|s| s.re * s.re + s.im * s.im).sum::<f32>() / (2 * LOOK) as f32).sqrt())
        .filter(|l| l.is_finite()).collect();
    levels.sort_by(f32::total_cmp);
    levels.get(levels.len() / 10).copied().unwrap_or(0.0).max(0.003)
}
