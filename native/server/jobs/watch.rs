//! The job `watch`: the radio stands on a band and says how it is there. Nothing is decoded, recorded or kept
//! but the newest look.
use serde_json::{json, Value};

use super::{Frame, Job, Kind, Peak};

/// How many values a row has at most: enough for a card, and one poll draws every card.
pub const ROW: usize = 64;

pub static KIND: Kind = Kind {
    id: "watch",
    about: "stands on a band: when it last received, the noise floor, the strongest signal and a coarse row of the band",
    tuning: &["freq", "rate", "fft", "gains", "switches"],
    fields: &[],
    check,
    result,
};

/// The band has a centre, and every value is of its kind. Whether the radio reaches it, the radio says.
fn check(job: &Job) -> Result<(), String> {
    let whole = |v: &Value| v.as_u64().is_some_and(|n| n > 0);
    if !job.tuning.get("freq").is_some_and(whole) {
        return Err("a job of the kind watch needs tuning.freq, the middle of its band in whole Hz".into());
    }
    let each = |v: &Value, holds: fn(&Value) -> bool| v.as_object().is_some_and(|o| o.values().all(holds));
    for (name, value) in &job.tuning {
        let (holds, wrong) = match name.as_str() {
            "gains" => (each(value, Value::is_number), format!("tuning.{name} takes numbers in dB by the gain's name")),
            "switches" => (each(value, Value::is_boolean), format!("tuning.{name} takes true or false by the switch's name")),
            _ => (whole(value), format!("tuning.{name} takes a whole number")),
        };
        if !holds {
            return Err(wrong);
        }
    }
    Ok(())
}

/// The strongest of the signals above the noise.
pub fn strongest(peaks: &[Peak]) -> Option<&Peak> {
    peaks.iter().reduce(|best, p| if p.db > best.db { p } else { best })
}

/// Which of at most `most` values the bin `i` of `bins` falls in.
fn cell(bins: usize, most: usize, i: usize) -> usize {
    i * bins.min(most) / bins
}

/// The levels as a coarse row, each value the strongest of its bins: a narrow signal is not averaged away.
pub fn row(db: &[f64], most: usize) -> Vec<i64> {
    let mut row = vec![i64::MIN; db.len().min(most)];
    for (i, level) in db.iter().enumerate() {
        let value = &mut row[cell(db.len(), most, i)];
        *value = (*value).max(level.round() as i64);
    }
    row
}

fn result(f: &Frame) -> Value {
    let edge = |half: f64| (f.freq + half * f.rate).round() as i64;
    json!({ "hz": [edge(-0.5), edge(0.5)], "row": row(&f.db, ROW), "at": f.t, "floor_dbfs": f.floor, "strongest": strongest(&f.peaks).map(|p| json!({ "hz": p.hz.round() as i64, "dbfs": p.db })) })
}
