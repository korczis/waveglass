//! The job `scan`: the radio goes through a range wider than it sees at once, window by window and over again, and
//! the server remembers what it looked at and what it found there.
//!
//! What was not looked at is said to be unseen, never quiet. The windows, the memory and the signals are
//! native/core's and native/survey's, the same that answer an agent about one band; the spectrum and its peaks are
//! the receiver's. Here is only which window comes next. The radio is moved by the runner, in the one place where a
//! job tunes, and never away from somebody who listens: the scan stands still until they stop. Who only looks sees the
//! radio move; to tune it, or to choose a channel, they take it over.
//!
//! It is kept in memory: a restart of the server, or another job, forgets it.
//!
//! ```
//! use waveglass::jobs::Job;
//! let job: Job = serde_json::from_str(r#"{ "kind": "scan", "tuning": { "rate": 2400000 },
//!     "from": 144000000, "to": 148000000, "look_ms": 500 }"#).unwrap();
//! assert_eq!(job.check(), Ok(()));
//! ```
use serde_json::{json, Map, Value};
use spectrum_core::sweep::Windows;
use spectrum_core::watch::used;
use waveglass_survey::{Seen, Survey};

use super::{values, Frame, Job, Keep, Kind, Wrong};

/// How long it looks at a window, in ms, when it does not say.
pub const LOOK_MS: u64 = 500;
/// The shortest look it may ask for, ms.
pub const LOOK_LEAST_MS: u64 = 200;
/// The longest, ms.
pub const LOOK_MOST_MS: u64 = 60_000;
/// The narrowest and the widest window, Hz.
pub const RATES: (u64, u64) = (250_000, 20_000_000);
/// The highest frequency of a range, Hz.
pub const TOP_HZ: u64 = 10_000_000_000;
/// The most windows of one pass: at the usual look, a pass of an hour.
pub const WINDOWS_MAX: usize = 7_200;
/// The most signals of a card.
const CARD: u64 = 3;

/// The kind `scan`.
pub static KIND: Kind = Kind {
    id: "scan",
    station: false,
    check,
    tunes,
    keeper: |job| Box::new(Scan::new(job)),
};

fn field(job: &Job, name: &str) -> Option<u64> {
    job.more.get(name).and_then(Value::as_u64)
}
/// The windows of a range at this rate: twice over it, so the radio's own spike hides nothing.
fn windows(from: u64, to: u64, rate: u64) -> Option<Windows> {
    Windows::new(from as i64, to as i64, rate as i64, used(rate as i64).1)
}

/// It goes from one end of its range to the other, so its radio has to reach both.
fn tunes(job: &Job) -> Vec<(Map<String, Value>, &'static str)> {
    ["from", "to"].into_iter().map(|end| {
        let mut tuning = job.tuning.clone();
        tuning.insert("freq".into(), json!(field(job, end)));
        (tuning, end)
    }).collect()
}

fn check(job: &Job) -> Result<(), Wrong> {
    values(job)?;
    let rate = job.tuning.get("rate").and_then(Value::as_u64).filter(|r| (RATES.0..=RATES.1).contains(r))
        .ok_or_else(|| Wrong::at("tuning.rate", format!("a job of the kind scan needs tuning.rate, the width of one window, from {} to {} Hz", RATES.0, RATES.1)))?;
    let (Some(from), Some(to)) = (field(job, "from"), field(job, "to")) else {
        let lacks = if field(job, "from").is_none() { "from" } else { "to" };
        return Err(Wrong::at(lacks, "a job of the kind scan needs from and to, the ends of its range in whole Hz"));
    };
    if from == 0 || from >= to || to > TOP_HZ {
        return Err(Wrong::at(if to > TOP_HZ { "to" } else { "from" }, format!("from must be over 0 and under to, and to at most {TOP_HZ} Hz")));
    }
    if job.more.contains_key("look_ms") && !field(job, "look_ms").is_some_and(|n| (LOOK_LEAST_MS..=LOOK_MOST_MS).contains(&n)) {
        return Err(Wrong::at("look_ms", format!("look_ms takes a whole number from {LOOK_LEAST_MS} to {LOOK_MOST_MS}")));
    }
    match windows(from, to, rate).map(|w| w.count()) {
        Some(n) if n <= WINDOWS_MAX => Ok(()),
        _ => Err(Wrong::at("tuning.rate", format!("this range takes more than {WINDOWS_MAX} windows of {rate} Hz: a wider rate or a narrower range"))),
    }
}

/// Where a window is really tuned to: never outside the range, which the radio may not reach. What it would have
/// seen inside the range it sees from there too, but for the spike's own width at the very end
/// (proofs/Waveglass/Scan.lean); what stays unseen there is said to be unseen.
pub fn held(centre: i64, from: i64, to: i64) -> i64 {
    centre.clamp(from, to)
}

/// What a `scan` keeps.
struct Scan {
    from: u64,
    to: u64,
    look: f64,
    windows: Windows,
    /// The rate the windows are laid for: the radio's own, once it said one.
    rate: u64,
    /// Windows it is done with since it began: the one it stands in is the next.
    done: usize,
    /// How long it has looked at this window; None before its first frame. It is the time between frames, added up:
    /// a computer whose clock is set back an hour does not stand still for that hour.
    stood: Option<f64>,
    /// How long all windows it is done with took, the way to each of them included.
    spent: f64,
    /// When it began, and its newest frame.
    began: Option<f64>,
    at: f64,
    survey: Survey,
}

impl Scan {
    fn new(job: &Job) -> Self {
        let (from, to) = (field(job, "from").unwrap_or(1), field(job, "to").unwrap_or(2));
        let rate = job.tuning.get("rate").and_then(Value::as_u64).unwrap_or(RATES.0);
        Self {
            from, to, rate,
            look: field(job, "look_ms").unwrap_or(LOOK_MS) as f64 / 1e3,
            windows: windows(from, to, rate).or_else(|| windows(1, 2, RATES.0)).expect("a range of one hertz has windows"),
            done: 0, stood: None, spent: 0.0, began: None, at: 0.0,
            survey: Survey::new(&crate::mcp::BANDS),
        }
    }
    fn here(&self) -> i64 {
        held(self.windows.at(self.done % self.windows.count()), self.from as i64, self.to as i64)
    }
    fn mhz(hz: u64) -> f64 {
        hz as f64 / 1e6
    }
    /// How far it is: passes that are over, the window it stands in, and how much of the range it ever saw.
    fn way(&self, now: f64) -> Value {
        let count = self.windows.count();
        json!({ "at": self.at, "hz": [self.from, self.to], "passes": self.done / count, "window": self.done % count + 1, "windows": count,
            "pass_s": (count as f64 * if self.done == 0 { self.look } else { self.spent / self.done as f64 }).round(), "on_mhz": Self::mhz(self.here() as u64), "seen": self.told("survey", 1, now)["seen"] })
    }
    /// An answer about the whole range, in at most so many stretches or signals.
    fn told(&self, question: &str, most: u64, now: f64) -> Value {
        let bound = if question == "survey" { "points" } else { "limit" };
        self.ask(question, &Map::from_iter([(bound.to_owned(), json!(most))]), now).and_then(Result::ok).unwrap_or_default()
    }
}

impl Keep for Scan {
    fn take(&mut self, f: Frame) {
        // a radio that gives another width than it was asked for is taken at its word, or there would be holes
        let rate = f.rate as u64;
        if rate != self.rate {
            if let Some(w) = windows(self.from, self.to, rate) {
                (self.windows, self.rate, self.done, self.stood, self.spent) = (w, rate, 0, None, 0.0);
            }
        }
        let passed = self.began.map_or(0.0, |_| (f.t - self.at).clamp(0.0, self.look));
        self.at = f.t;
        self.began.get_or_insert(f.t);
        if self.stood.is_none_or(|s| s < self.look) {
            self.spent += passed; // while somebody holds it here, no window takes longer for that
        }
        if (f.freq - self.here() as f64).abs() <= f.rate / 1e3 {
            self.stood = Some(self.stood.map_or(0.0, |s| s + passed));
        }
        let Some(floor) = f.floor else { return };
        let peaks = f.peaks.into_iter().map(|p| waveglass_survey::Peak { hz: p.hz, db: p.db, above: p.above, name: p.name }).collect();
        self.survey.look(Seen { t: f.t, freq: f.freq, rate: f.rate, floor, between: f.between, db: f.db.iter().map(|d| *d as f32).collect(), peaks }, f.t);
    }

    fn centre(&mut self) -> Option<u64> {
        if self.stood.is_some_and(|s| s >= self.look) {
            (self.done, self.stood) = (self.done + 1, None);
            self.survey.close();
        }
        Some(self.here() as u64)
    }

    fn last(&self, now: f64) -> Option<Value> {
        self.began?;
        let mut told = self.way(now);
        let found = self.told("emissions", CARD, now);
        (told["found"], told["strongest"]) = (json!(found["emissions"].as_array().map_or(0, Vec::len) as u64 + found["more"].as_u64().unwrap_or(0)), found["emissions"].clone());
        Some(told)
    }

    fn ask(&self, question: &str, asked: &Map<String, Value>, now: f64) -> Option<Result<Value, String>> {
        // what is asked without a range is asked of the one it scans
        let mut asked = asked.clone();
        if matches!(question, "survey" | "emissions") {
            asked.entry("from_mhz").or_insert_with(|| json!(Self::mhz(self.from)));
            asked.entry("to_mhz").or_insert_with(|| json!(Self::mhz(self.to)));
        }
        Some(self.survey.tell(question, &asked, now))
    }
}
