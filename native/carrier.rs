//! Where the centre may stand so that a protocol's receiver works: `within` MHz on each side of the
//! record's carrier must lie in the span. algoglyph's receiver of aircraft is made under the same limit
//! (native/tests/carrier.rs asks it), the page decides alike (src/carrier.js), and
//! proofs/Waveglass/Carrier.lean holds both.
use serde_json::{json, Value};

/// Above this rate the receivers cost more than half a core.
pub const RATE_MAX: u32 = 10_000_000;

/// The carrier and what must lie in view on each side of it, in Hz; None of a record without a radio.
fn radio(record: &Value) -> Option<(i64, i64)> {
    let hz = |key: &str| Some((record["radio"][key].as_f64()? * 1e6).round() as i64);
    Some((hz("mhz")?, hz("within")?))
}

/// How far from the carrier the centre may stand; under zero the span is too narrow.
fn room(within: i64, rate: u32) -> i64 {
    i64::from(rate / 2) - within
}

/// Whether the receiver of this record works there.
pub fn reads(record: &Value, rate: u32, freq: i64) -> bool {
    rate <= RATE_MAX && radio(record).is_some_and(|(hz, within)| (hz - freq).abs() <= room(within, rate))
}

/// What is missing where a carrier is in view and no record is read; null where nothing is.
pub fn needs(records: &[Value], rate: u32, freq: i64) -> Value {
    if records.iter().any(|r| reads(r, rate, freq)) {
        return Value::Null;
    }
    let Some((hz, within)) = records.iter().filter_map(radio).find(|(hz, _)| 2 * (hz - freq).abs() < i64::from(rate)) else { return Value::Null };
    let far = room(within, rate);
    let centre = (rate <= RATE_MAX && far >= 0).then(|| [hz - far, hz + far]);
    json!({ "hz": hz, "rates": [2 * within, i64::from(RATE_MAX)], "centre": centre })
}
