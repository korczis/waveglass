//! The job `decode`: the radio stands on a band and what its devices said is kept, with no page open.
//!
//! It decodes nothing itself. The radio's own decoder (native/devices.rs) runs while anybody reads the frames, a
//! job among them, and each frame carries its table; the job takes the readings out of it before the table forgets
//! them. So a device has no number of its own here either, only the one this job gives it in the order it was heard.
//! The radio's process forgets its table when it lets the device go or starts again, and a sensor heard after that
//! is a new one here: nothing that is given out says that it was heard before.
//!
//! What is kept is bounded in number and age ([`Bound`], proven in proofs/Waveglass/Readings.lean). It is kept in
//! memory: a restart of the server, or another job, forgets it.
//!
//! ```
//! use waveglass::jobs::Job;
//! let job: Job = serde_json::from_str(r#"{ "kind": "decode", "tuning": { "freq": 433920000, "rate": 2000000 },
//!     "protocols": ["nexus-th"], "keep": { "readings": 500, "age_s": 3600 } }"#).unwrap();
//! assert_eq!(job.check(), Ok(()));
//! ```
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::sync::{Arc, LazyLock, PoisonError, RwLock};

use serde::Deserialize;
use serde_json::{json, Map, Value};
use waveglass_profile::carrier;

use super::{as_said, band, strange, Frame, Job, Keep, Kind, Wrong};

/// The most readings a job may keep: some hundred bytes each, and an answer with all of them stays small enough
/// for a web server to pass on.
pub const READINGS_MAX: u64 = 4_000;
/// The longest a job may keep one: a week.
pub const AGE_MAX_S: u64 = 604_800;
/// What it keeps when it does not say.
pub const READINGS: u64 = 1_000;
/// How long it keeps one when it does not say: a day.
pub const AGE_S: u64 = 86_400;

/// The kind `decode`.
pub static KIND: Kind = Kind {
    id: "decode",
    station: false,
    check,
    tunes: as_said,
    keeper: |job| Box::new(Readings::new(job)),
};

/// The protocols a job may name: the shipped records, until the server has read its own beside them ([`install`]).
static KNOWN: LazyLock<RwLock<Arc<Vec<Value>>>> = LazyLock::new(|| {
    let all: Value = serde_json::from_str(include_str!("../../../server/protocols.json")).expect("server/protocols.json is JSON");
    RwLock::new(Arc::new(all["protocols"].as_array().cloned().unwrap_or_default()))
});
/// What the radio's decoder is made from, one's own among them (protocols.rs). The server says it as it starts and
/// again with each radio that starts, for that is when a radio reads its protocols.
pub fn install(records: Vec<Value>) {
    *KNOWN.write().unwrap_or_else(PoisonError::into_inner) = Arc::new(records);
}
fn known() -> Arc<Vec<Value>> {
    KNOWN.read().unwrap_or_else(PoisonError::into_inner).clone()
}
fn id(record: &Value) -> &str {
    record["id"].as_str().unwrap_or_default()
}
fn mhz(record: &Value) -> f64 {
    record["radio"]["mhz"].as_f64().unwrap_or_default()
}
/// The rates at which some protocol is read: twice what the narrowest of them needs beside its carrier, to what the
/// decoder can afford.
pub fn rates(records: &[Value]) -> (u64, u64) {
    let least = records.iter().filter_map(|r| r["radio"]["within"].as_f64()).fold(f64::INFINITY, f64::min);
    ((least * 2e6).round() as u64, u64::from(carrier::RATE_MAX))
}

/// Whether a device heard at `hz` is in a band.
fn inside(hz: f64, freq: f64, rate: f64) -> bool {
    (hz - freq).abs() < rate / 2.0
}
/// Whether a device of some protocol would be heard in this band.
pub fn receives(freq: u64, rate: u64) -> bool {
    reads(&known(), freq, rate)
}
fn reads(records: &[Value], freq: u64, rate: u64) -> bool {
    u32::try_from(rate).is_ok_and(|rate| records.iter().any(|r| carrier::reads(r, rate, freq as i64)))
}
/// Why none of these is read although its carrier is in the band; None where it is not even there.
fn missing(records: &[Value], freq: u64, rate: u64) -> Option<Wrong> {
    let needs = carrier::needs(records, u32::try_from(rate).ok()?, freq as i64);
    let (at, mega) = (needs["hz"].as_f64()?, |v: &Value| v.as_f64().unwrap_or_default() / 1e6);
    Some(match needs["centre"].as_array() {
        Some(c) => Wrong::at("tuning.freq", format!("what sends at {} MHz cannot be read from this middle: tune between {} and {} MHz", at / 1e6, mega(&c[0]), mega(&c[1]))),
        None => Wrong::at("tuning.rate", format!("what sends at {} MHz cannot be read at this rate: choose one from {} to {} Hz", at / 1e6, needs["rates"][0], needs["rates"][1])),
    })
}

fn check(job: &Job) -> Result<(), Wrong> {
    band(job)?;
    let (freq, rate) = (job.tuning["freq"].as_u64().unwrap_or(0), job.tuning.get("rate").and_then(Value::as_u64).unwrap_or(0));
    let known = known();
    let (least, most) = rates(&known);
    if !(least..=most).contains(&rate) {
        // without it nobody could say here whether the band holds a device
        return Err(Wrong::at("tuning.rate", format!("a job of the kind decode needs tuning.rate, the width of its band, from {least} to {most} Hz")));
    }
    if let Some(named) = job.more.get("protocols") {
        let ids: Option<Vec<&str>> = named.as_array().filter(|a| !a.is_empty()).and_then(|a| a.iter().map(Value::as_str).collect());
        for its in ids.ok_or_else(|| Wrong::at("protocols", "protocols takes a list of protocol ids; left out, every one that sends in the band is kept"))? {
            let Some(at) = known.iter().position(|r| id(r) == its) else {
                let name: String = its.chars().take(32).collect();
                return Err(Wrong::at("protocols", format!("no protocol {name} is known here; GET /api/protocols names them all")));
            };
            let one = &known[at..=at];
            if !reads(one, freq, rate) {
                return Err(missing(one, freq, rate).unwrap_or_else(|| Wrong::at("protocols", format!("{its} sends at {} MHz, outside this band", mhz(&one[0])))));
            }
        }
    }
    if !reads(&known, freq, rate) {
        if let Some(why) = missing(&known, freq, rate) {
            return Err(why);
        }
        let mut at: Vec<f64> = known.iter().map(mhz).collect();
        at.sort_by(f64::total_cmp);
        at.dedup();
        return Err(Wrong::at("tuning.freq", format!("no protocol known here sends in this band; they send at {} MHz", at.iter().map(f64::to_string).collect::<Vec<_>>().join(", "))));
    }
    let Some(keep) = job.more.get("keep") else { return Ok(()) };
    let keep = keep.as_object().ok_or_else(|| Wrong::at("keep", "keep takes readings and age_s"))?;
    if let Some((first, names)) = strange(keep, &["readings", "age_s"]) {
        return Err(Wrong::at(format!("keep.{first}"), format!("keep has no {names}; it takes readings and age_s")));
    }
    for (name, most) in [("readings", READINGS_MAX), ("age_s", AGE_MAX_S)] {
        if keep.get(name).is_some_and(|v| !v.as_u64().is_some_and(|n| (1..=most).contains(&n))) {
            return Err(Wrong::at(format!("keep.{name}"), format!("keep.{name} takes a whole number from 1 to {most}")));
        }
    }
    Ok(())
}

/// The radio's table of devices, in a frame.
#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Table {
    /// Every device it heard, as the radio lists them.
    pub devices: Vec<Device>,
}
/// One device, with what it said last.
#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Device {
    /// Its number in the radio's table, and when it took it: a table that began anew gives both again.
    device: u64,
    first: f64,
    protocol: String,
    hz: f64,
    level_db: Option<f64>,
    snr_db: Option<f64>,
    last: f64,
    trend: Vec<Said>,
}
#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct Said {
    at: f64,
    values: Map<String, Value>,
}

/// How many readings are kept at most, and how old.
#[derive(Clone, Copy, Debug)]
struct Bound {
    readings: usize,
    age_s: f64,
}
impl Bound {
    /// How many of them, the oldest first, are over it at `now`: too old, or too many.
    fn over(&self, all: &VecDeque<Reading>, now: f64) -> usize {
        all.partition_point(|r| r.at + self.age_s < now).max(all.len().saturating_sub(self.readings))
    }
}

struct Reading {
    at: f64,
    device: u64,
    values: Map<String, Value>,
}
impl Reading {
    fn shown(&self) -> Value {
        json!({ "at": self.at, "device": self.device, "values": self.values })
    }
}
/// A device as this job knows it.
struct Heard {
    number: u64,
    protocol: String,
    /// Its newest reading that was taken.
    until: f64,
    hz: f64,
    level_db: Option<f64>,
    snr_db: Option<f64>,
    last: f64,
}

/// What a `decode` keeps.
struct Readings {
    bound: Bound,
    /// Those it takes; none named, all.
    protocols: Vec<String>,
    /// When its first frame came: what the radio heard before is not this job's.
    from: Option<f64>,
    at: f64,
    named: u64,
    /// By the time and the number the radio's table gave them.
    heard: BTreeMap<(i64, u64), Heard>,
    /// The oldest first.
    all: VecDeque<Reading>,
}

impl Readings {
    fn new(job: &Job) -> Self {
        let keep = |name: &str, unsaid: u64| job.more.get("keep").and_then(|k| k[name].as_u64()).unwrap_or(unsaid);
        let protocols = job.more.get("protocols").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect();
        Self { bound: Bound { readings: keep("readings", READINGS) as usize, age_s: keep("age_s", AGE_S) as f64 }, protocols, from: None, at: 0.0, named: 0, heard: BTreeMap::new(), all: VecDeque::new() }
    }

    fn hear(&mut self, d: Device, from: f64) {
        let known = self.heard.entry(((d.first * 10.0).round() as i64, d.device));
        if matches!(known, std::collections::btree_map::Entry::Vacant(_)) && d.trend.last().is_none_or(|s| s.at < from) {
            return; // it said nothing since this job began
        }
        let one = known.or_insert_with(|| {
            self.named += 1;
            Heard { number: self.named, protocol: d.protocol, until: f64::NEG_INFINITY, hz: 0.0, level_db: None, snr_db: None, last: 0.0 }
        });
        (one.hz, one.level_db, one.snr_db, one.last) = (d.hz, d.level_db, d.snr_db, d.last);
        for Said { at, values } in d.trend.into_iter().filter(|s| s.at >= from) {
            if at > one.until {
                let place = self.all.partition_point(|r| r.at <= at);
                self.all.insert(place, Reading { at, device: one.number, values });
                one.until = at;
            } else if at == one.until {
                // one that speaks many times a second goes on filling its newest reading
                if let Some(r) = self.all.iter_mut().rev().take_while(|r| r.at >= at).find(|r| r.device == one.number) {
                    r.values = values;
                }
            }
        }
    }

    /// Those within the bound at `now`, the oldest first.
    fn fresh(&self, now: f64) -> impl DoubleEndedIterator<Item = &Reading> + ExactSizeIterator {
        self.all.range(self.bound.over(&self.all, now)..)
    }
}

impl Keep for Readings {
    fn take(&mut self, f: Frame) {
        let from = *self.from.get_or_insert(f.t);
        self.at = f.t;
        let table = f.devices.unwrap_or_default();
        let there: BTreeSet<_> = table.devices.iter().map(|d| ((d.first * 10.0).round() as i64, d.device)).collect();
        for d in table.devices {
            // the radio's table outlives a retune: what it heard in another band is not this job's
            if inside(d.hz, f.freq, f.rate) && (self.protocols.is_empty() || self.protocols.contains(&d.protocol)) {
                self.hear(d, from);
            }
        }
        self.all.drain(..self.bound.over(&self.all, f.t));
        if self.heard.len() > there.len() {
            // a device is known while the radio knows it or a reading of it is kept
            let kept: BTreeSet<u64> = self.all.iter().map(|r| r.device).collect();
            self.heard.retain(|key, d| there.contains(key) || kept.contains(&d.number));
        }
    }

    fn last(&self, now: f64) -> Option<Value> {
        self.from?;
        let devices: BTreeSet<u64> = self.fresh(now).map(|r| r.device).collect();
        let newest = self.fresh(now).next_back().map(|r| {
            let mut shown = r.shown();
            shown["protocol"] = json!(self.heard.values().find(|d| d.number == r.device).map(|d| &d.protocol));
            shown
        });
        Some(json!({ "at": self.at, "devices": devices.len(), "readings": self.fresh(now).len(), "newest": newest }))
    }

    fn all(&self, now: f64, most: usize) -> Option<Value> {
        let fresh = self.fresh(now);
        let more = fresh.len().saturating_sub(most);
        let readings: Vec<&Reading> = fresh.rev().take(most).collect();
        let mut devices: Vec<(&Heard, Value)> = self.heard.values().filter_map(|d| {
            let mut its = readings.iter().filter(|r| r.device == d.number);
            let newest = its.next()?;
            let (first, count) = its.fold((newest.at, 1), |(_, n), r| (r.at, n + 1));
            Some((d, json!({ "device": d.number, "protocol": d.protocol, "values": newest.values, "hz": d.hz, "level_db": d.level_db, "snr_db": d.snr_db,
                "first": first, "last": d.last, "readings": count })))
        }).collect();
        devices.sort_by(|(a, _), (b, _)| b.last.total_cmp(&a.last));
        Some(json!({ "schema": "waveglass-readings/1", "keep": { "readings": self.bound.readings, "age_s": self.bound.age_s as u64 },
            "devices": devices.into_iter().map(|(_, shown)| shown).collect::<Vec<_>>(), "readings": readings.iter().map(|r| r.shown()).collect::<Vec<_>>(), "more": more }))
    }
}
