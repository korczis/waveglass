//! The stations heard: what RDS said on each frequency, whoever listened to it. Two sources feed
//! one store: the receiver someone listens to, and the scout, a second one that reads the other
//! strong stations of the band captured anyway. A name is a fact with a time, never a guess: it
//! counts once it has stood, and a frequency nothing was read on has no name.
//!
//! No clock and no thread: times are seconds the caller gives.
use std::collections::BTreeMap;

use algoglyph_kernels::dsp::rds::RdsState;
use algoglyph_kernels::dsp::C32;

use crate::receiver::{reach, How, Receiver, COMPOSITE_RATE};
use crate::spectrum::Peak;

/// The band whose stations send RDS.
const BROADCAST_HZ: std::ops::RangeInclusive<i64> = 87_500_000..=108_000_000;
/// Broadcast channels stand on this raster.
const STEP_HZ: i64 = 100_000;
/// A name stands this long before it counts: a misread one does not.
const CONFIRM_S: f64 = 0.75;
/// The most one reading adds to it.
const GAP_S: f64 = 0.5;
/// A station that scrolls text through its name sends many.
const NAMES_KEPT: usize = 8;
/// RDS needs a signal this far above the noise floor.
const SCOUT_MARGIN_DB: f32 = 15.0;
/// How long the scout listens to one station, in the radio's own time.
const DWELL_S: f64 = 5.0;
/// When it returns to a station it has named, and to one it could not read.
const AGAIN_NAMED_S: f64 = 120.0;
const AGAIN_UNNAMED_S: f64 = 30.0;
/// Above this its receiver costs more than half a core.
const SCOUT_RATE_MAX: u32 = 10_000_000;

fn channel(hz: f64) -> i64 {
    (hz / STEP_HZ as f64).round() as i64 * STEP_HZ
}

/// What is known of one station.
#[derive(Clone, Debug, PartialEq)]
pub struct Station {
    /// The frequency it was heard on, Hz.
    pub hz: i64,
    /// The programme's identity, the number RDS knows it by.
    pub pi: u16,
    /// The name it showed longest; None until one has stood long enough to be believed.
    pub name: Option<String>,
    /// The programme type's number, 1 to 31; 0 when it never sent one.
    pub pty: u8,
    /// The last RadioText that came whole, without the spaces around it; empty before the first.
    pub text: String,
    /// When it was last read.
    pub at: f64,
}
struct Heard {
    pi: u16,
    pty: u8,
    text: String,
    at: f64,
    names: Vec<(String, f64)>, // each with how long it stood, in the order they came
    last: String,
}
impl Heard {
    /// The name that stood longest: a station that scrolls its text keeps the one it shows most.
    fn name(&self) -> Option<&str> {
        let (name, stood) = self.names.iter().rev().max_by(|a, b| a.1.total_cmp(&b.1))?;
        (*stood >= CONFIRM_S).then_some(name)
    }
}

/// What was heard, by frequency.
#[derive(Default)]
pub struct Stations(BTreeMap<i64, Heard>);

impl Stations {
    /// One reading of the RDS decoder on `hz` at `now`; whether the station has a name by now.
    pub fn hear(&mut self, hz: i64, rds: &RdsState, now: f64) -> bool {
        let Some(pi) = rds.pi else { return false };
        let new = || Heard { pi, pty: 0, text: String::new(), at: now, names: Vec::new(), last: String::new() };
        let s = self.0.entry(hz).or_insert_with(new);
        if s.pi != pi {
            *s = new(); // another programme took the frequency
        }
        let gap = (now - s.at).clamp(0.0, GAP_S);
        s.at = now;
        if rds.pty != 0 {
            s.pty = rds.pty;
        }
        let said = |t: &Option<String>| t.as_deref().unwrap_or("").trim().to_string();
        let (text, name) = (said(&rds.rt), said(&rds.ps));
        if !text.is_empty() {
            s.text = text;
        }
        if !name.is_empty() {
            let more = if s.last == name { gap } else { 0.0 };
            match s.names.iter_mut().find(|n| n.0 == name) {
                Some(n) => n.1 += more,
                None => s.names.push((name.clone(), 0.0)),
            }
            if s.names.len() > NAMES_KEPT {
                // the newest is last, and never the one to go
                let least = (0..NAMES_KEPT).min_by(|a, b| s.names[*a].1.total_cmp(&s.names[*b].1));
                least.map(|i| s.names.remove(i));
            }
        }
        s.last = name;
        s.name().is_some()
    }
    /// The station heard on exactly `hz`; None when no RDS was read there.
    pub fn at(&self, hz: i64) -> Option<Station> {
        self.0.get(&hz).map(|s| Station { hz, pi: s.pi, name: s.name().map(str::to_string), pty: s.pty, text: s.text.clone(), at: s.at })
    }
    /// Those between two frequencies, lowest first.
    pub fn within(&self, low: i64, high: i64) -> Vec<Station> {
        self.0.range(low..=high.max(low)).filter_map(|(hz, _)| self.at(*hz)).collect()
    }
    /// The name of the station a peak belongs to.
    pub fn name_of(&self, peak: &Peak) -> Option<&str> {
        self.name_at(peak.hz)
    }
    /// The name of the station whose channel `hz` is in.
    pub fn name_at(&self, hz: f64) -> Option<&str> {
        self.0.get(&channel(hz))?.name()
    }
}

/// The broadcast channels worth reading, strongest first; `peaks` come strongest first, and one
/// beside a stronger is that station's own sideband.
pub fn candidates(peaks: &[Peak], floor: f32) -> Vec<i64> {
    let mut out: Vec<i64> = Vec::new();
    for p in peaks {
        let hz = channel(p.hz);
        if BROADCAST_HZ.contains(&hz) && p.db - floor >= SCOUT_MARGIN_DB && out.iter().all(|k| (hz - k).abs() >= 2 * STEP_HZ) {
            out.push(hz);
        }
    }
    out
}

/// What one frame saw, for the scout to choose from.
#[derive(Clone, Copy)]
pub struct Seen<'a> {
    /// What stood out, strongest first.
    pub peaks: &'a [Peak],
    /// The noise floor, dBFS.
    pub floor: f32,
    /// Samples a second of the band captured.
    pub rate: u32,
    /// The centre of the band, Hz.
    pub freq: i64,
    /// The station someone listens to, which needs no scout.
    pub listening: Option<i64>,
}
/// The station the scout reads, and the tuning it was chosen in: IQ of another tuning is not of it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Target {
    /// Samples a second of the band it is read from.
    pub rate: u32,
    /// The centre of that band, Hz.
    pub freq: i64,
    /// The station's own frequency, Hz.
    pub hz: i64,
}
struct Reading {
    receiver: Receiver,
    since: f64,
    heard: usize, // samples, so that no rounding adds up
}

/// Reads the RDS of stations nobody listens to, one at a time.
#[derive(Default)]
pub struct Scout {
    left: BTreeMap<i64, f64>, // when it left each
    target: Option<Target>,
    reading: Option<Reading>,
    audio: Vec<f32>,
}

impl Scout {
    /// The station it wants the next blocks for; None when there is none to read.
    pub fn target(&self) -> Option<Target> {
        self.target
    }
    /// The next station to read: a new one first, then the one left longest ago.
    fn choose(&self, seen: Seen, stations: &Stations, now: f64) -> Option<i64> {
        if seen.rate > SCOUT_RATE_MAX || seen.rate % COMPOSITE_RATE != 0 {
            return None;
        }
        let reach = reach(seen.rate);
        candidates(seen.peaks, seen.floor).into_iter()
            .filter(|hz| Some(*hz) != seen.listening && (STEP_HZ..=reach).contains(&(hz - seen.freq).abs()))
            .filter_map(|hz| {
                let Some(left) = self.left.get(&hz) else { return Some((f64::NEG_INFINITY, hz)) };
                let named = stations.0.get(&hz).is_some_and(|s| s.name().is_some());
                (now - left >= if named { AGAIN_NAMED_S } else { AGAIN_UNNAMED_S }).then_some((*left, hz))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, hz)| hz)
    }
    /// Once a frame: keep the target while it can be read, or take the next.
    pub fn look(&mut self, seen: Seen, stations: &Stations, now: f64) {
        let stays = |t: &Target| (t.rate, t.freq) == (seen.rate, seen.freq) && Some(t.hz) != seen.listening;
        if !self.target.as_ref().is_some_and(stays) {
            self.reading = None;
            self.target = self.choose(seen, stations, now).map(|hz| Target { rate: seen.rate, freq: seen.freq, hz });
        }
    }
    /// A block of the radio's IQ, taken for `of`; one of another tuning is passed over. `hear` keeps a
    /// reading of `of.hz` with its time and says what is known of the station: a store shared with the
    /// radio's own thread is held only for that long.
    pub fn read(&mut self, iq: &[C32], of: Target, now: f64, hear: impl FnOnce(&RdsState, f64) -> Option<Station>) -> Result<(), String> {
        if self.target != Some(of) {
            return Ok(());
        }
        let r = match &mut self.reading {
            Some(r) => r,
            none => none.insert(Reading { receiver: Receiver::new(of.rate, (of.hz - of.freq) as f64, How::BROADCAST)?, since: now, heard: 0 }),
        };
        self.audio.clear();
        r.receiver.process(iq, &mut self.audio);
        r.heard += iq.len();
        let heard = r.heard as f64 / f64::from(of.rate);
        let known = r.receiver.quality().and_then(|q| hear(q.rds, r.since + heard));
        let told = known.is_some_and(|s| s.name.is_some() && !s.text.is_empty());
        if told || heard >= DWELL_S {
            self.left.insert(of.hz, now);
            (self.reading, self.target) = (None, None);
        }
        Ok(())
    }
}
