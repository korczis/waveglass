//! What a burst is by the records that read it.
use super::bits::hex;
use super::check::{agree, bits, whole};
use super::coding::Coding;
use super::field::values;
use super::frame::Frame;
use super::{list, MAX_RUNS};
use serde_json::{json, Value};

/// The bits a frame's checks need before they outweigh a record that has none. Four of them hold by chance
/// in one of sixteen rows of another device: that proves too little to name one and not the other.
const DECIDES: u64 = 8;

/// What one record makes of a burst, or nothing when no row of it is this record's: `status` valid, or
/// partial with `why` it is not one. `integrity` says only what a sum in the frame says: passed, failed
/// or absent. Rows that agree are evidence of their own, counted beside it; `short` is how many more of
/// them would make it a reading, for who hears the same frame again.
fn candidate(record: &Value, runs: &[f64]) -> Option<Value> {
    let frame = Frame::of(record)?;
    let mut counted: Vec<(Vec<bool>, u64)> = Vec::new();
    for row in Coding::of(record)?.rows(runs, &frame, &|row| whole(record, row) == Some(true)) {
        match counted.iter_mut().find(|(r, _)| *r == row) {
            Some((_, n)) => *n += 1,
            None => counted.push((row, 1)),
        }
    }
    // all zeros or all ones is a stuck transmitter or noise, never a device
    counted.retain(|(r, _)| r.iter().any(|b| *b != r[0]));
    let need = agree::needed(record);
    let judged = |(row, count): &(Vec<bool>, u64)| {
        let values = values(record, row)?; // a constant or a range that is not met: another device's row
        let (integrity, sound) = match whole(record, row) {
            None => ("absent", true),
            Some(true) => ("passed", true),
            Some(false) => ("failed", false),
        };
        let why = match () {
            () if !sound => json!("the check in the frame does not hold"),
            () if *count < need => json!(format!("equal rows: {count} of the {need} asked for")),
            () => Value::Null,
        };
        let status = if why.is_null() { "valid" } else { "partial" };
        let evidence = if integrity == "passed" { "checksum" } else { "repeats" };
        Some(json!({ "protocol": record["id"], "device": record["device"], "status": status, "why": why, "integrity": integrity, "evidence": evidence,
            "values": values, "raw": hex(row), "count": count, "short": if sound { need.saturating_sub(*count) } else { 0 } }))
    };
    // the most repeated row that is a reading; else the most repeated that is nearly one
    counted.sort_by(|a, b| b.1.cmp(&a.1));
    let mut all: Vec<Value> = counted.iter().filter_map(judged).collect();
    let best = all.iter().position(|c| c["status"] == "valid").unwrap_or(0);
    (!all.is_empty()).then(|| all.swap_remove(best))
}

/// Whether these readings are the messages of one device in one burst: their records name the same
/// `device`, and no two of them read the same row.
fn parts_of_one(readings: &[&Value]) -> bool {
    let other = |i: usize, r: &Value| readings[..i].iter().all(|x| x["raw"] != r["raw"]);
    readings.len() > 1 && readings.iter().enumerate().all(|(i, r)| r["device"].is_string() && r["device"] == readings[0]["device"] && other(i, r))
}

/// What a burst is by these records: `status` valid with the `reading` (and
/// `readings`, more than one where a device says its parts in one burst), ambiguous when more than one
/// record reads it with the same strength of proof, partial when one nearly does, or no_match. The
/// `candidates` say what each record made of it. Checks of eight bits or more that hold outweigh a frame
/// that has none; shorter ones do not. The
/// order of the records never decides. `hz` is the burst's carrier; without it no record is left out.
pub fn examine(records: &[Value], burst: &Value) -> Result<Value, String> {
    let runs: Vec<f64> = list(burst, "runs").iter().filter_map(Value::as_f64).collect();
    if runs.is_empty() || runs.len() > MAX_RUNS || runs.len() != list(burst, "runs").len() || runs.iter().any(|r| *r <= 0.0) {
        return Err(format!("a burst is 1 to {MAX_RUNS} runs, each longer than nothing"));
    }
    let near = |r: &&Value| match (burst["hz"].as_f64(), r["radio"]["mhz"].as_f64(), r["radio"]["within"].as_f64()) {
        (Some(hz), Some(mhz), Some(within)) => (hz / 1e6 - mhz).abs() <= within,
        _ => true,
    };
    let heard: Vec<(bool, Value)> = records.iter().filter(near).filter_map(|r| Some((bits(r) >= DECIDES, candidate(r, &runs)?))).collect();
    let passed: Vec<&Value> = heard.iter().filter(|(decides, c)| *decides && c["status"] == "valid" && c["integrity"] == "passed").map(|h| &h.1).collect();
    let candidates: Vec<&Value> = heard.iter().map(|h| &h.1).collect();
    let valid: Vec<&Value> = candidates.iter().copied().filter(|c| c["status"] == "valid").collect();
    let (status, readings) = match (valid.as_slice(), passed.as_slice()) {
        (_, [one]) | ([one], _) => ("valid", vec![*one]),
        ([], _) => (if candidates.is_empty() { "no_match" } else { "partial" }, Vec::new()),
        (_, parts) if parts_of_one(parts) => ("valid", parts.to_vec()),
        _ => ("ambiguous", Vec::new()),
    };
    Ok(json!({ "status": status, "reading": readings.first(), "readings": readings, "candidates": candidates }))
}

/// Every record that reads the burst, whichever of them is right: `examine` weighs them.
pub fn decode(records: &[Value], burst: &Value) -> Result<Value, String> {
    let all = examine(records, burst)?;
    Ok(list(&all, "candidates").iter().filter(|c| c["status"] == "valid").cloned().collect())
}

#[cfg(test)]
mod tests {
    use super::super::encode;
    use super::super::samples::{heard, remote, sent, station, thermometer};
    use super::*;

    #[test]
    fn what_is_encoded_is_read_back() {
        for v in [json!({ "ok": true, "temperature": -1.2, "channel": 2 }), json!({ "ok": false, "temperature": 12, "channel": 16 })] {
            let got = heard(&thermometer(), &sent(&thermometer(), v.clone()));
            for key in ["ok", "temperature", "channel"] {
                assert!(got[0]["values"][key] == v[key] || got[0]["values"][key].as_f64() == v[key].as_f64(), "{key}: {got}");
            }
            assert_eq!((&got[0]["count"], &got[0]["evidence"]), (&json!(5), &json!("repeats")));
        }
        let sky = sent(&remote(), json!({ "id": 165 }));
        for clock in [0.6, 1.0, 1.9] {
            let runs: Vec<f64> = sky.iter().map(|r| r * clock).collect();
            assert_eq!(heard(&remote(), &runs)[0]["raw"], "a5", "at a clock {clock} times the usual");
        }
        assert_eq!(heard(&remote(), &sky.iter().map(|r| r * 4.0).collect::<Vec<_>>()), json!([]), "a unit no such chip has");
    }

    #[test]
    fn a_lone_row_is_proven_by_its_sum() {
        for (t, h) in [(-8.5, json!(41)), (0.0, json!(0)), (204.7, Value::Null), (-204.7, json!(100))] {
            let runs = sent(&station(), json!({ "temperature": t, "humidity": h }));
            assert_eq!(runs.len(), 2 * (9 + 32) - 1, "the last gap is silence");
            let got = &heard(&station(), &runs)[0];
            assert_eq!((got["values"]["temperature"].as_f64(), got["values"].get("humidity"), &got["integrity"]), (Some(t), (!h.is_null()).then_some(&h), &json!("passed")));
            // a preamble that lost pulses, down to the fewest; then one more
            assert_eq!(heard(&station(), &runs[6..])[0]["raw"], got["raw"]);
            assert_eq!(heard(&station(), &runs[8..]), json!([]));
        }
        assert!(encode(&station(), &json!({ "temperature": -204.8, "humidity": 1 })).is_err(), "a sign and eleven bits");
        // every single bit that is wrong is found, and said to be a sum that does not hold
        let runs = sent(&station(), json!({ "temperature": 21.5, "humidity": 60 }));
        for bit in 4..32 {
            let mut hurt = runs.clone();
            let at = 2 * (9 + bit);
            hurt[at] = 2000.0 - hurt[at];
            let e = examine(&[station()], &json!({ "runs": hurt })).unwrap();
            assert_eq!((&e["status"], &e["reading"], &e["candidates"][0]["integrity"]), (&json!("partial"), &Value::Null, &json!("failed")), "bit {bit}: {e}");
        }
    }

    #[test]
    fn two_messages_of_one_device_in_a_burst_are_two_readings() {
        // the same frame but for a constant that says which message it is
        let message = |id: &str, kind: u64, device: Value| {
            let mut r = station();
            (r["id"], r["device"], r["fields"][0]["fixed"]) = (json!(id), device, json!(kind));
            r
        };
        let of = |a: Value, b: Value| {
            let (a, b) = (message("a", 4, a), message("b", 5, b));
            let row = |r: &Value| sent(r, json!({ "temperature": 21.5, "humidity": 60 }));
            let runs = [row(&a), vec![9000.0], row(&b)].concat();
            examine(&[a, b], &json!({ "runs": runs })).unwrap()
        };
        let one = of(json!("d"), json!("d"));
        assert_eq!((&one["status"], &one["reading"], one["readings"].as_array().unwrap().len()), (&json!("valid"), &one["readings"][0], 2));
        for (a, b) in [(json!("d"), json!("e")), (Value::Null, Value::Null)] {
            assert_eq!(of(a, b)["status"], "ambiguous", "two devices");
        }
        // one row two records read is still open, whatever they call the device
        let (a, b) = (message("a", 4, json!("d")), message("b", 4, json!("d")));
        let runs = sent(&a, json!({ "temperature": 21.5, "humidity": 60 }));
        assert_eq!(examine(&[a, b], &json!({ "runs": runs })).unwrap()["status"], "ambiguous");
    }

    #[test]
    fn a_burst_is_one_thing_or_said_to_be_open() {
        let (t, v) = (thermometer(), json!({ "ok": true, "temperature": 1, "channel": 1 }));
        let runs = sent(&t, v);
        let is = |records: &[Value], runs: &[f64]| examine(records, &json!({ "runs": runs })).unwrap();
        let one = is(&[t.clone()], &runs);
        assert_eq!((&one["status"], &one["reading"]["integrity"], &one["reading"]["why"]), (&json!("valid"), &json!("absent"), &Value::Null));
        let mut twin = t.clone();
        twin["id"] = json!("twin");
        for records in [[t.clone(), twin.clone()], [twin, t.clone()]] {
            let e = is(&records, &runs);
            assert_eq!((&e["status"], &e["reading"], e["candidates"].as_array().unwrap().len()), (&json!("ambiguous"), &Value::Null, 2));
        }
        let few = is(&[t.clone()], &runs[..69]);
        assert_eq!((&few["status"], &few["candidates"][0]["why"]), (&json!("partial"), &json!("equal rows: 2 of the 3 asked for")));
        assert_eq!(is(&[t], &[500.0, 9000.0, 500.0])["status"], "no_match");
        assert!(examine(&[], &json!({})).is_err());
    }

    #[test]
    fn a_short_sum_does_not_outweigh_a_frame_without_one() {
        // the same frame with its check, and as a record that knows no check there
        let checked = |width: u64| {
            let mut a = station();
            a["fields"] = json!([{ "name": "temperature", "bits": 16 }, { "bits": width, "check": true }]);
            a["checks"] = json!([{ "kind": "sum", "width": width, "unit": 4, "over": [0, 16] }]);
            a["frame"]["bits"] = json!(16 + width);
            let mut b = a.clone();
            (b["id"], b["checks"]) = (json!("plain"), json!([]));
            b["fields"][1] = json!({ "name": "humidity", "bits": width });
            let runs = sent(&a, json!({ "temperature": 21 }));
            [examine(&[a.clone(), b.clone()], &json!({ "runs": runs })).unwrap(), examine(&[b, a], &json!({ "runs": runs })).unwrap()]
        };
        for e in checked(8) {
            assert_eq!((&e["status"], &e["reading"]["integrity"]), (&json!("valid"), &json!("passed")), "{e}");
        }
        for e in checked(4) {
            assert_eq!((&e["status"], &e["reading"], e["candidates"].as_array().unwrap().len()), (&json!("ambiguous"), &Value::Null, 2), "{e}");
        }
    }

    #[test]
    fn what_proves_nothing_is_not_a_reading() {
        let t = thermometer();
        let runs = sent(&t, json!({ "ok": true, "temperature": 1, "channel": 1 }));
        let row = 2 * 17;
        assert_eq!(heard(&t, &runs[..2 * row + 1]), json!([]), "two rows are not three");
        assert_eq!(heard(&t, &runs[..3 * row + 1])[0]["count"], 3);
        let odd: Vec<f64> = runs.iter().map(|r| if *r == 2000.0 { 1000.0 } else { *r }).collect();
        assert_eq!(heard(&t, &odd), json!([]), "all zeros");
        let mut other = t.clone();
        other["fields"][1]["fixed"] = json!(5);
        assert_eq!(heard(&other, &runs), json!([]), "a constant that is not there");
        for v in [12.7, -12.8] {
            assert_eq!(heard(&t, &sent(&t, json!({ "ok": true, "temperature": v, "channel": 1 }))), json!([]), "{v} is out of range");
        }
        let mut far = json!({ "runs": runs, "hz": 433.92e6 });
        assert_eq!(decode(&[t.clone()], &far).unwrap().as_array().unwrap().len(), 1);
        far["hz"] = json!(434.4e6);
        assert_eq!(decode(&[t], &far).unwrap(), json!([]), "another frequency");
    }

    #[test]
    fn nonsense_is_refused() {
        for runs in [json!([]), json!([1, 0]), json!([1, "a"]), json!(vec![1; MAX_RUNS + 1])] {
            assert!(decode(&[], &json!({ "runs": runs })).is_err());
        }
        let t = thermometer();
        for (v, says) in [(json!({}), "ok has no value"), (json!({ "ok": true, "temperature": 99, "channel": 1 }), "does not fit its 8 bits"),
            (json!({ "ok": true, "temperature": 1, "channel": 0 }), "channel does not fit")] {
            assert!(encode(&t, &v).unwrap_err().contains(says), "{v}");
        }
        assert!(encode(&json!({ "fields": [{ "name": "a" }] }), &json!({})).unwrap_err().contains("1 to 512 bits"));
    }
}
