//! The job `listen`: the radio stays on one station with its receiver, and whoever opens it hears it at once.
//!
//! Its station is what it holds, not only its band: another channel or another receiver there is a take-over
//! (`leaves` in runner.rs, proven in proofs/Waveglass/Jobs.lean), and after one it comes back to its own. The sound is
//! made while somebody listens, as ever; the job keeps the radio where that sound is. What the job does not say of the
//! receiver it names is that receiver's default, and `receiver` in what is told of the job says all of it.
//!
//! ```
//! use waveglass::jobs::Job;
//! let job: Job = serde_json::from_str(r#"{ "kind": "listen", "tuning": { "listen": 99100000, "profile": "wfm" } }"#).unwrap();
//! assert_eq!(job.check(), Ok(()));
//! assert_eq!(job.tunes()["freq"], 99350000, "beside the station: the radio's own spike stands in the middle");
//! ```
use serde_json::{json, Map, Value};

use super::watch::edges;
use super::{values, whole, Frame, Job, Keep, Kind, Wrong};

/// How far from the station the middle of the band is, where the job does not say. The radio's own spike stands there:
/// it is outside the widest channel, and the channel is well inside the narrowest band a radio here has.
pub const ASIDE_HZ: u64 = 250_000;
/// How far to each side its signal is looked for when the job names no width.
const HALF_HZ: f64 = 5_000.0;

/// The kind `listen`.
pub static KIND: Kind = Kind {
    id: "listen",
    station: true,
    check,
    tunes,
    keeper: |job| Box::new(Station {
        hz: job.tuning.get("listen").and_then(Value::as_f64).unwrap_or_default(),
        half: job.tuning.get("parameters").and_then(|p| p["width"].as_f64()).map_or(HALF_HZ, |w| w / 2.0),
        name: None,
        last: None,
    }),
};

fn check(job: &Job) -> Result<(), Wrong> {
    if !job.tuning.get("listen").is_some_and(whole) {
        return Err(Wrong::at("tuning.listen", "a job of the kind listen needs tuning.listen, the frequency of its station in whole Hz"));
    }
    values(job)
}

fn tunes(job: &Job) -> Vec<(Map<String, Value>, &'static str)> {
    let mut tuning = job.tuning.clone();
    if tuning.contains_key("freq") {
        return vec![(tuning, "tuning.freq")];
    }
    let station = job.tuning.get("listen").and_then(Value::as_u64).unwrap_or_default();
    tuning.insert("freq".into(), json!(station.saturating_add(ASIDE_HZ)));
    vec![(tuning, "tuning.listen")]
}

/// What a `listen` keeps: how strong its station is, and what the station calls itself.
struct Station {
    hz: f64,
    half: f64,
    name: Option<String>,
    last: Option<Value>,
}
impl Keep for Station {
    fn take(&mut self, f: Frame) {
        let near = |hz: f64| (hz - self.hz).abs() <= self.half;
        // a name comes now and then, and is the station's until it sends another
        let name = f.peaks.iter().filter(|p| near(p.hz)).find_map(|p| p.name.clone());
        self.name = name.or(self.name.take());
        let bin = f.rate / f.db.len().max(1) as f64;
        // the bin the station falls in counts, however narrow its channel is
        let level = f.db.iter().enumerate().filter(|(i, _)| {
            let hz = f.freq - f.rate / 2.0 + (*i as f64 + 0.5) * bin;
            near(hz) || (hz - self.hz).abs() <= bin / 2.0
        }).map(|(_, db)| *db).reduce(f64::max);
        self.last = Some(json!({ "at": f.t, "hz": edges(&f), "station": { "hz": self.hz.round() as i64, "dbfs": level, "name": self.name }, "floor_dbfs": f.floor }));
    }
    fn last(&self, _: f64) -> Option<Value> {
        self.last.clone()
    }
}
