//! The protocol decoder and encoder (native/rhai/protocol/) driven across the public JSON
//! boundary `waveglass_rhai::call`, the way the page and the serialiser reach it. The module keeps
//! its own `#[cfg(test)]` suite as well; this is the gate's registered test (proofs/registry.json),
//! and it runs every reading path from the outside: pulse-first and gap-first coding, the
//! unit-from-shortest-pulse clock, tri-state digits, the agree(n) check, the carrier filter, the
//! out-of-range and all-constant guards, a last bit whose gap ran into the silence, and the inverse
//! encode with its refusals.
use serde_json::{json, Value};
use waveglass_rhai::call;

fn ask(q: Value) -> Value {
    call(&q.to_string())
}
fn decode(record: &Value, runs: &[f64]) -> Value {
    ask(json!({ "op": "decode", "records": [record], "burst": { "runs": runs } }))["ok"].clone()
}
fn decode_hz(record: &Value, runs: &[f64], hz: f64) -> Value {
    ask(json!({ "op": "decode", "records": [record], "burst": { "runs": runs, "hz": hz } }))["ok"].clone()
}
fn encode(record: &Value, values: Value) -> Value {
    ask(json!({ "op": "encode", "record": record, "values": values }))
}
fn sent(record: &Value, values: Value) -> Vec<f64> {
    encode(record, values)["ok"]["runs"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap()).collect()
}

fn thermometer() -> Value {
    json!({ "id": "t", "radio": { "mhz": 433.92, "within": 0.15 },
        "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 },
        "frame": { "bits": 16, "repeats": 5 }, "checks": [{ "kind": "agree", "times": 3 }],
        "fields": [{ "name": "ok", "bits": 1 }, { "bits": 3, "fixed": 2 },
            { "name": "temperature", "bits": 8, "signed": true, "scale": 0.1, "min": -10, "max": 12 }, { "name": "channel", "bits": 4, "add": 1 }] })
}
fn remote() -> Value {
    json!({ "id": "r", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.4 },
        "frame": { "bits": 8, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "id", "bits": 8 }] })
}
fn keyfob() -> Value {
    json!({ "id": "k", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.4 },
        "frame": { "bits": 24, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }],
        "fields": [{ "name": "address", "bits": 16, "tristate": true }, { "name": "data", "bits": 8, "tristate": true }] })
}
fn gapfob() -> Value {
    json!({ "id": "g", "line": { "first": "gap", "zero": [1, 2], "one": [2, 1], "mark": [36, 1], "unit": [150, 600], "tolerance": 0.4 },
        "frame": { "bits": 8, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "id", "bits": 8 }] })
}

#[test]
fn a_frame_is_read_back_as_it_was_sent() {
    for v in [json!({ "ok": true, "temperature": -1.2, "channel": 2 }), json!({ "ok": false, "temperature": 12, "channel": 16 })] {
        let got = decode(&thermometer(), &sent(&thermometer(), v.clone()));
        for key in ["ok", "temperature", "channel"] {
            assert!(got[0]["values"][key] == v[key] || got[0]["values"][key].as_f64() == v[key].as_f64(), "{key}: {got}");
        }
        assert_eq!((&got[0]["count"], &got[0]["evidence"]), (&json!(5), &json!("repeats")));
    }
}

#[test]
fn the_clock_is_found_from_the_shortest_pulse() {
    let sky = sent(&remote(), json!({ "id": 165 }));
    for clock in [0.6, 1.0, 1.9] {
        let runs: Vec<f64> = sky.iter().map(|r| r * clock).collect();
        assert_eq!(decode(&remote(), &runs)[0]["raw"], "a5", "at a clock {clock} times the usual");
    }
    let runs: Vec<f64> = sky.iter().map(|r| r * 4.0).collect();
    assert_eq!(decode(&remote(), &runs), json!([]), "a unit no such chip has");
}

#[test]
fn a_gap_first_burst_reads_and_the_shift_is_real() {
    let sky = sent(&gapfob(), json!({ "id": 163 }));
    for clock in [0.6, 1.0, 1.9] {
        let runs: Vec<f64> = sky.iter().map(|r| r * clock).collect();
        assert_eq!(decode(&gapfob(), &runs)[0]["raw"], "a3", "gap-first at a clock {clock} times the usual");
    }
    let mut pulse = gapfob();
    pulse["line"]["first"] = json!("pulse");
    assert_eq!(decode(&pulse, &sky), json!([]), "a gap-first burst is no pulse-first reading");
    let clipped: Vec<f64> = sky[2..].to_vec();
    assert_eq!(decode(&gapfob(), &clipped)[0]["raw"], "a3", "a clipped opening still reads the later rows");
}

#[test]
fn a_weak_press_is_read_though_noise_breaks_it() {
    let whole = sent(&remote(), json!({ "id": 165 }));
    let mut runs = whole.clone();
    // noise in the first pause, and in the first gap of the second row
    for at in [21, 1] {
        let gap = runs[at];
        runs.splice(at..at + 1, [gap / 2.0, 50.0, gap / 2.0 - 50.0]);
    }
    assert_eq!(decode(&remote(), &runs), decode(&remote(), &whole));
    assert_eq!(decode(&remote(), &runs)[0]["count"], 4);
}

#[test]
fn a_tri_state_code_is_read_back() {
    let v = json!({ "address": "0F1F0F10", "data": "1F0F" });
    let got = decode(&keyfob(), &sent(&keyfob(), v.clone()));
    assert_eq!(got[0]["values"]["address"], json!("0F1F0F10"), "{got}");
    assert_eq!(got[0]["values"]["data"], json!("1F0F"), "{got}");
    assert_eq!(got[0]["count"], json!(4));
}

#[test]
fn a_last_bit_without_its_gap_is_still_a_bit() {
    let mut runs = sent(&remote(), json!({ "id": 165 }));
    assert_eq!(decode(&remote(), &runs)[0]["count"], 4, "the closing pulse is no bit");
    runs.pop();
    let whole = decode(&remote(), &runs)[0]["count"].clone();
    runs.pop();
    assert_eq!((whole, &decode(&remote(), &runs)[0]["count"]), (json!(4), &json!(4)));
    let mut long = runs.clone();
    long.push(90000.0);
    assert_eq!(decode(&remote(), &long)[0]["count"], 4);
    *long.iter_mut().rev().nth(1).unwrap() = 1.6 * 300.0;
    assert_eq!(decode(&remote(), &long)[0]["count"], 3);
    // and so is a last zero
    let mut zero = sent(&remote(), json!({ "id": 164 }));
    zero.truncate(zero.len() - 2);
    zero.push(90000.0);
    assert_eq!((&decode(&remote(), &zero)[0]["raw"], &decode(&remote(), &zero)[0]["count"]), (&json!("a4"), &json!(4)));
}

#[test]
fn a_pair_that_is_no_tri_state_digit_is_no_code() {
    let mut bits = keyfob();
    bits["fields"] = json!([{ "name": "all", "bits": 24 }]);
    assert_eq!(decode(&keyfob(), &sent(&bits, json!({ "all": 3 })))[0]["values"]["data"], "0001");
    assert_eq!(decode(&keyfob(), &sent(&bits, json!({ "all": 2 }))), json!([]), "a wide pulse and then a narrow one");
    let mut odd = keyfob();
    odd["fields"] = json!([{ "name": "code", "bits": 23, "tristate": true }, { "name": "last", "bits": 1 }]);
    assert_eq!(decode(&odd, &sent(&bits, json!({ "all": 3 }))), json!([]), "half a digit");
}

#[test]
fn what_proves_nothing_is_not_a_reading() {
    let t = thermometer();
    let runs = sent(&t, json!({ "ok": true, "temperature": 1, "channel": 1 }));
    let row = 2 * 17;
    assert_eq!(decode(&t, &runs[..2 * row + 1]), json!([]), "two rows are not three");
    assert_eq!(decode(&t, &runs[..3 * row + 1])[0]["count"], 3);
    let odd: Vec<f64> = runs.iter().map(|r| if *r == 2000.0 { 1000.0 } else { *r }).collect();
    assert_eq!(decode(&t, &odd), json!([]), "all zeros");
    let mut other = t.clone();
    other["fields"][1]["fixed"] = json!(5);
    assert_eq!(decode(&other, &runs), json!([]), "a constant that is not there");
    for v in [12.7, -12.8] {
        assert_eq!(decode(&t, &sent(&t, json!({ "ok": true, "temperature": v, "channel": 1 }))), json!([]), "{v} is out of range");
    }
    assert_eq!(decode_hz(&t, &runs, 433.92e6).as_array().unwrap().len(), 1);
    assert_eq!(decode_hz(&t, &runs, 434.4e6), json!([]), "another frequency");
}

#[test]
fn nonsense_and_bad_values_are_refused() {
    for runs in [json!([]), json!([1, 0]), json!([1, "a"])] {
        assert!(ask(json!({ "op": "decode", "records": [], "burst": { "runs": runs } }))["error"]["message"].is_string());
    }
    let t = thermometer();
    for (v, says) in [(json!({}), "ok has no value"), (json!({ "ok": true, "temperature": 99, "channel": 1 }), "does not fit its 8 bits"),
        (json!({ "ok": true, "temperature": 1, "channel": 0 }), "channel does not fit")] {
        assert!(encode(&t, v.clone())["error"]["message"].as_str().unwrap().contains(says), "{v}");
    }
    assert!(encode(&keyfob(), json!({ "address": "0F1F0F1", "data": "1F0F" }))["error"]["message"].as_str().unwrap().contains("does not fit"));
    assert!(encode(&keyfob(), json!({ "address": "0F1F0FX0", "data": "1F0F" }))["error"]["message"].as_str().unwrap().contains("is not a code of 0, 1 and F"));
}
