//! What came and went on a band while somebody watched: the digest of the tool `watch`. src/watch.js is
//! the page's, and test/watch.test.mjs holds both to the same answers (test/watch-cases.json).
//!
//! Peaks of different frames are one signal when they stand within a few bins of its strongest sighting,
//! or carry one station's name within its channel: a wideband station's peak swings with its sound.
//! A signal counts once a frame, so its share of the time is never above the whole.
use serde_json::{json, Value};
use crate::mcp::above;

/// Signals told, the strongest first.
const MOST: usize = 24;
/// Bins a peak may wander and still be the same signal.
const WANDER: f64 = 4.0;
/// Hz a named station's peak may swing with its sound; another transmitter of that name is further.
const SWING: f64 = 150_000.0;

struct Signal { hz: f64, db: f64, above: f64, frames: u32, last: u32, station: Value }

/// What was seen since the first frame, or since the last change of tuning.
#[derive(Default)]
pub struct Watch {
    tuning: (f64, f64),
    simulated: Value,
    frames: u32,
    retuned: bool,
    floor: (f64, f64),
    signals: Vec<Signal>,
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or(0.0)
}
fn tenth(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

impl Watch {
    /// The next frame. One of another tuning starts again: signals of two bands are not one answer.
    pub fn take(&mut self, f: &Value) {
        let tuning = (num(&f["freq"]), num(&f["rate"]));
        if self.frames > 0 && tuning != self.tuning {
            *self = Self { retuned: true, ..Self::default() };
        }
        let floor = num(&f["floor"]);
        self.floor = if self.frames == 0 { (floor, floor) } else { (self.floor.0.min(floor), self.floor.1.max(floor)) };
        self.tuning = tuning;
        self.simulated = f["simulated"].clone();
        self.frames += 1;
        for p in f["peaks"].as_array().into_iter().flatten() {
            self.peak(num(&p["hz"]), num(&p["db"]), above(p, f), WANDER * num(&f["rbw"]), &p["name"]);
        }
    }

    fn peak(&mut self, hz: f64, db: f64, above: f64, near: f64, station: &Value) {
        let at = self.signals.iter().position(|s| (s.hz - hz).abs() <= if !station.is_null() && *station == s.station { SWING } else { near }).unwrap_or_else(|| {
            self.signals.push(Signal { hz, db, above, frames: 0, last: 0, station: Value::Null });
            self.signals.len() - 1
        });
        let s = &mut self.signals[at];
        if s.last != self.frames {
            s.last = self.frames;
            s.frames += 1;
        }
        if db > s.db {
            (s.hz, s.db) = (hz, db);
        }
        s.above = s.above.max(above);
        if !station.is_null() {
            s.station = station.clone();
        }
    }

    /// The digest, in the form the tool `watch` answers with. `retuned` says that earlier frames of another tuning
    /// were thrown away. Take a frame first: without one the figures mean nothing.
    pub fn told(&self) -> Value {
        let mut all: Vec<&Signal> = self.signals.iter().collect();
        all.sort_by(|a, b| b.db.total_cmp(&a.db).then(a.hz.total_cmp(&b.hz)));
        let signals: Vec<Value> = all.iter().take(MOST).map(|s| json!({ "mhz": (s.hz / 100.0).round() / 1e4, "dbfs": tenth(s.db), "above_floor_db": tenth(s.above),
            "present_percent": (100.0 * f64::from(s.frames) / f64::from(self.frames)).round(), "station": s.station })).collect();
        json!({ "centre_mhz": self.tuning.0 / 1e6, "span_mhz": self.tuning.1 / 1e6, "simulated": self.simulated, "frames": self.frames,
            "retuned": self.retuned, "floor_dbfs": { "lowest": tenth(self.floor.0), "highest": tenth(self.floor.1) }, "signals": signals, "more": all.len().saturating_sub(MOST) })
    }
}
