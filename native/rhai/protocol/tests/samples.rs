//! The invented devices the tests of this folder read.
use super::{decode, encode};
use serde_json::{json, Value};

pub(super) fn thermometer() -> Value {
    json!({ "id": "t", "radio": { "mhz": 433.92, "within": 0.15 },
        "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 },
        "frame": { "bits": 16, "repeats": 5 }, "checks": [{ "kind": "agree", "times": 3 }],
        "fields": [{ "name": "ok", "bits": 1 }, { "bits": 3, "fixed": 2 },
            { "name": "temperature", "bits": 8, "signed": true, "scale": 0.1, "min": -10, "max": 12 }, { "name": "channel", "bits": 4, "add": 1 }] })
}
pub(super) fn remote() -> Value {
    json!({ "id": "r", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.4 },
        "frame": { "bits": 8, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "id", "bits": 8 }] })
}
pub(super) fn keyfob() -> Value {
    // a tri-state remote (PT2262-style): every two elements are one 0/1/F digit
    json!({ "id": "k", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.4 },
        "frame": { "bits": 24, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }],
        "fields": [{ "name": "address", "bits": 16, "tristate": true }, { "name": "data", "bits": 8, "tristate": true }] })
}
/// A socket's remote with code wheels: pins that are low or open, the lowest digit first, then on or off.
pub(super) fn wheels() -> Value {
    json!({ "id": "w", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.35, "open": 1 },
        "frame": { "bits": 24, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }],
        "fields": [{ "name": "id", "bits": 8, "digits": [0, -1, 1], "lsb": true }, { "name": "channel", "bits": 8, "digits": [0, -1, 1], "lsb": true, "add": 1 }, { "bits": 4, "fixed": 1 }, { "name": "on", "bits": 4, "of": [4, 5] }] })
}
pub(super) fn gapfob() -> Value {
    // a gap-first remote (HT12E/HT6P20-style): a bit is the gap before its pulse, so the record
    // states its pairs [gap, pulse] and the mark [pilot, sync]
    json!({ "id": "g", "line": { "first": "gap", "zero": [1, 2], "one": [2, 1], "mark": [36, 1], "unit": [150, 600], "tolerance": 0.4 },
        "frame": { "bits": 8, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "id", "bits": 8 }] })
}
/// One lone row told by its pulses, with a sum of eight bits over the rest.
pub(super) fn station() -> Value {
    json!({ "id": "s", "line": { "zero": [1500, 1000], "one": [500, 1000], "tolerance": 0.25 }, "frame": { "bits": 32, "repeats": 1, "lead": [6, 9] },
        "checks": [{ "kind": "crc", "width": 8, "poly": 0x31, "init": 0, "over": [0, 24] }],
        "fields": [{ "bits": 4, "fixed": 4 }, { "name": "temperature", "bits": 12, "magnitude": true, "scale": 0.1 }, { "name": "humidity", "bits": 8, "absent": 255 }, { "bits": 8, "check": true }] })
}
/// A wall switch that sends every bit and then its complement, told by the gap.
pub(super) fn switch() -> Value {
    json!({ "id": "w", "line": { "complement": true, "zero": [250, 250], "one": [250, 1250], "mark": [250, 2500], "tolerance": 0.3 },
        "frame": { "bits": 8, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "id", "bits": 8 }] })
}
pub(super) fn sent(r: &Value, v: Value) -> Vec<f64> {
    encode(r, &v).unwrap()["runs"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap()).collect()
}
pub(super) fn heard(r: &Value, runs: &[f64]) -> Value {
    decode(std::slice::from_ref(r), &json!({ "runs": runs })).unwrap()
}
/// A thermometer in Manchester code, with an exclusive or of its bytes.
pub(super) fn meter() -> Value {
    json!({ "id": "m", "line": { "code": "manchester", "cell": 500, "gap": 4000, "tolerance": 0.3 }, "frame": { "bits": 32, "repeats": 1, "after": [12, 0x001] },
        "checks": [{ "kind": "xor", "width": 8, "over": [0, 24] }],
        "fields": [{ "name": "id", "bits": 8 }, { "name": "temperature", "bits": 16, "signed": true, "scale": 0.1 }, { "bits": 8, "check": true }] })
}
/// A probe that keys its bits as they are, with a digest and a parity.
pub(super) fn probe() -> Value {
    json!({ "id": "p", "line": { "code": "nrz", "cell": 100, "gap": 3000, "tolerance": 0.25 }, "frame": { "bits": 25, "repeats": 1, "after": [16, 0xaa2d] },
        "checks": [{ "kind": "lfsr", "width": 8, "gen": 0x98, "key": 0xf1, "over": [0, 16] }, { "kind": "parity", "width": 1, "odd": true, "over": [0, 24] }],
        "fields": [{ "name": "id", "bits": 8 }, { "name": "moisture", "bits": 8 }, { "bits": 8, "check": true }, { "bits": 1, "check": true }] })
}
