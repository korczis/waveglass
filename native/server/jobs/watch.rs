//! The job `watch`: the radio stands on a band and says how it is there. Nothing is decoded, recorded or kept
//! but the newest look.
use serde_json::{json, Value};

use super::{Frame, Job, Kind, Peak};

pub static KIND: Kind = Kind {
    id: "watch",
    about: "stands on a band: when it last received, the noise floor and the strongest signal",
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
        let (holds, takes) = match name.as_str() {
            "gains" => (each(value, Value::is_number), "numbers in dB by the gain's name"),
            "switches" => (each(value, Value::is_boolean), "true or false by the switch's name"),
            _ => (whole(value), "a whole number"),
        };
        if !holds {
            return Err(format!("tuning.{name} takes {takes}"));
        }
    }
    Ok(())
}

/// The strongest of the signals above the noise.
pub fn strongest(peaks: &[Peak]) -> Option<&Peak> {
    peaks.iter().reduce(|best, p| if p.db > best.db { p } else { best })
}

fn result(f: &Frame) -> Value {
    json!({ "at": f.t, "floor_dbfs": f.floor, "strongest": strongest(&f.peaks).map(|p| json!({ "hz": p.hz.round() as i64, "dbfs": p.db })) })
}
