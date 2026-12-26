//! Device protocols as data (ADR 0009): a record says how a device keys its carrier, what a frame
//! holds and what proves a reading. One decoder reads every record and one encoder writes it back,
//! so a new device is a new record and no new code.
//!
//! A burst is `runs`: how long the carrier was on, off, on, ... in microseconds, starting with on.
//! A symbol is an on-off pair, which covers both ways cheap transmitters send a bit: by the length
//! of the gap (PPM) or of the pulse (PWM).
use serde_json::{json, Map, Value};

const MAX_RUNS: usize = 4096;
const MAX_BITS: usize = 512;

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v[key].as_array().map(Vec::as_slice).unwrap_or(&[])
}
fn pair(v: &Value) -> [f64; 2] {
    [v[0].as_f64().unwrap_or(0.0), v[1].as_f64().unwrap_or(0.0)]
}

/// How a record's bits stand on the air.
struct Line {
    zero: [f64; 2],
    one: [f64; 2],
    mark: [f64; 2],
    tolerance: f64,
    unit: Option<[f64; 2]>,
    // gap-first coding (first = "gap"): a bit is the gap before its pulse, not the pulse then the
    // gap. Chips like the Holtek HT12E and HT6P20 key this way. The reader is the same one run later.
    gap_first: bool,
}

#[derive(PartialEq, Clone, Copy)]
enum Symbol {
    Zero,
    One,
    Mark,
    None,
}

impl Line {
    fn of(record: &Value) -> Line {
        let l = &record["line"];
        Line {
            zero: pair(&l["zero"]),
            one: pair(&l["one"]),
            mark: pair(&l["mark"]),
            tolerance: l["tolerance"].as_f64().unwrap_or(0.25),
            unit: l["unit"].is_array().then(|| pair(&l["unit"])),
            gap_first: l["first"].as_str() == Some("gap"),
        }
    }
    /// One time unit in microseconds. A transmitter clocked by a resistor states its times as
    /// multiples of a unit nobody knows beforehand: the shortest pulses of the burst are one unit.
    fn unit(&self, runs: &[f64]) -> Option<f64> {
        let Some([low, high]) = self.unit else { return Some(1.0) };
        let on = || runs.iter().step_by(2).copied();
        let shortest = on().fold(f64::INFINITY, f64::min);
        let (sum, n) = on().filter(|r| *r < shortest * 1.6).fold((0.0, 0), |(s, n), r| (s + r, n + 1));
        let unit = sum / f64::from(n.max(1));
        (unit >= low && unit <= high).then_some(unit)
    }
    /// The symbol of a pulse and the gap after it; the burst's last pulse has no gap.
    fn symbol(&self, on: f64, off: Option<f64>, unit: f64) -> Symbol {
        let near = |x: f64, want: f64| (x - want * unit).abs() <= want * unit * self.tolerance;
        let is = |s: [f64; 2]| near(on, s[0]) && off.map_or(true, |x| near(x, s[1]));
        match off {
            Some(_) if is(self.mark) => Symbol::Mark,
            // without its gap only a pulse of a length of its own is a bit
            None if self.zero[0] == self.one[0] => Symbol::None,
            _ if is(self.zero) => Symbol::Zero,
            _ if is(self.one) => Symbol::One,
            _ => Symbol::None,
        }
    }
    /// The rows of a burst: what stands between two marks, or a mark and an end, and is all bits.
    fn rows(&self, runs: &[f64], bits: usize) -> Vec<Vec<bool>> {
        let Some(unit) = self.unit(runs) else { return Vec::new() };
        let mut rows = Vec::new();
        let mut row = Vec::new();
        // gap-first: skip the burst's opening sync pulse and read (gap, pulse) pairs, which the
        // record states in that order; the pilot and the next sync then form one mark pair. unit()
        // above still measured the original runs, so the sync pulse counted.
        let start = usize::from(self.gap_first);
        for p in runs.get(start..).unwrap_or(&[]).chunks(2) {
            if !self.gap_first && p.len() == 1 && row.len() == bits {
                break; // the pulse that closes the last row, not one bit more
            }
            match self.symbol(p[0], p.get(1).copied(), unit) {
                Symbol::Zero => row.push(false),
                Symbol::One => row.push(true),
                other => {
                    // a last bit whose gap ran into the silence after the burst is still a bit
                    // (pulse-first only; a gap-first word ends on a whole pulse-gap-… pair)
                    if other == Symbol::None && !self.gap_first && row.len() + 1 == bits && self.zero[0] != self.one[0] {
                        match self.symbol(p[0], None, unit) {
                            Symbol::Zero => row.push(false),
                            Symbol::One => row.push(true),
                            _ => {}
                        }
                    }
                    rows.push(std::mem::take(&mut row));
                }
            }
        }
        rows.push(row);
        rows.retain(|r| r.len() == bits);
        rows
    }
}

fn read(bits: &[bool]) -> u64 {
    bits.iter().fold(0, |n, b| n << 1 | u64::from(*b))
}
fn hex(bits: &[bool]) -> String {
    bits.chunks(4).map(|c| char::from_digit(read(c) as u32, 16).unwrap_or('?')).collect()
}
/// A field's number from its bits, with the sign, the scale and the offset its record states.
fn value(f: &Value, raw: u64, bits: u32) -> Value {
    if bits == 1 {
        return json!(raw == 1);
    }
    let signed = f["signed"] == true && raw >> (bits - 1) == 1;
    let n = raw as i64 - if signed { 1i64 << bits } else { 0 } + f["add"].as_i64().unwrap_or(0);
    match f["scale"].as_f64() {
        Some(s) => json!((n as f64 * s * 1e6).round() / 1e6), // -12 * 0.1 is -1.2, without a tail of digits
        None => json!(n),
    }
}
fn width(f: &Value) -> usize {
    f["bits"].as_u64().unwrap_or(0) as usize
}

/// What one row says, or nothing when a constant or a range of the record is not met.
fn values(record: &Value, row: &[bool]) -> Option<Map<String, Value>> {
    let mut out = Map::new();
    let mut at = 0;
    for f in list(record, "fields") {
        let n = width(f);
        let slice = row.get(at..at + n)?;
        at += n;
        // a tri-state field (PT2262 and its kin): every two elements are one digit, 0, 1 or F (float)
        if f["tristate"] == true {
            let mut code = String::new();
            for p in slice.chunks(2) {
                if p.len() != 2 {
                    return None;
                }
                code.push(match (p[0], p[1]) {
                    (false, false) => '0',
                    (true, true) => '1',
                    (false, true) => 'F',
                    (true, false) => return None, // a wide-then-narrow pair keys no tri-state digit
                });
            }
            out.insert(f["name"].as_str()?.into(), json!(code));
            continue;
        }
        let raw = read(slice);
        if let Some(fixed) = f["fixed"].as_u64() {
            if raw != fixed {
                return None;
            }
            continue;
        }
        let v = value(f, raw, n as u32);
        let beyond = |key: &str, off: fn(f64, f64) -> bool| f[key].as_f64().zip(v.as_f64()).is_some_and(|(limit, x)| off(x, limit));
        if beyond("min", |x, low| x < low) || beyond("max", |x, high| x > high) {
            return None; // a humidity of 180 % is another device's frame
        }
        out.insert(f["name"].as_str()?.into(), v);
    }
    Some(out)
}

/// The reading of one record in a burst: its most repeated row, when every check of the record holds.
fn reading(record: &Value, runs: &[f64]) -> Option<Value> {
    let bits = record["frame"]["bits"].as_u64()? as usize;
    let mut counted: Vec<(Vec<bool>, u64)> = Vec::new();
    for row in Line::of(record).rows(runs, bits) {
        match counted.iter_mut().find(|(r, _)| *r == row) {
            Some((_, n)) => *n += 1,
            None => counted.push((row, 1)),
        }
    }
    // all zeros or all ones is a stuck transmitter or noise, never a device
    counted.retain(|(r, _)| r.iter().any(|b| *b != r[0]));
    let (row, count) = counted.into_iter().max_by_key(|(_, n)| *n)?;
    let holds = |c: &Value| c["kind"] == "agree" && count >= c["times"].as_u64().unwrap_or(u64::MAX);
    if !list(record, "checks").iter().all(holds) {
        return None;
    }
    Some(json!({ "protocol": record["id"], "values": values(record, &row)?, "raw": hex(&row), "count": count, "evidence": "repeats" }))
}

/// Every record that reads the burst. `hz` is the burst's carrier; without it no record is left out.
pub fn decode(records: &[Value], burst: &Value) -> Result<Value, String> {
    let runs: Vec<f64> = list(burst, "runs").iter().filter_map(Value::as_f64).collect();
    if runs.is_empty() || runs.len() > MAX_RUNS || runs.len() != list(burst, "runs").len() || runs.iter().any(|r| *r <= 0.0) {
        return Err(format!("a burst is 1 to {MAX_RUNS} runs, each longer than nothing"));
    }
    let near = |r: &&Value| match (burst["hz"].as_f64(), r["radio"]["mhz"].as_f64(), r["radio"]["within"].as_f64()) {
        (Some(hz), Some(mhz), Some(within)) => (hz / 1e6 - mhz).abs() <= within,
        _ => true,
    };
    Ok(records.iter().filter(near).filter_map(|r| reading(r, &runs)).collect())
}

/// The runs a device of this record would send for these values: the decoder's exact inverse. It
/// makes the tests and the simulated air; nothing here transmits.
pub fn encode(record: &Value, given: &Value) -> Result<Value, String> {
    let mut bits: Vec<bool> = Vec::new();
    for f in list(record, "fields") {
        let n = width(f);
        if n == 0 || bits.len() + n > MAX_BITS {
            return Err(format!("a frame has 1 to {MAX_BITS} bits"));
        }
        if f["tristate"] == true {
            let name = f["name"].as_str().unwrap_or_default();
            let code = given[name].as_str().ok_or_else(|| format!("{name} has no value"))?;
            if code.chars().count() * 2 != n {
                return Err(format!("{name} does not fit its {n} bits"));
            }
            for c in code.chars() {
                bits.extend(match c {
                    '0' => [false, false],
                    '1' => [true, true],
                    'F' | 'f' => [false, true],
                    _ => return Err(format!("{name} is not a tri-state code of 0, 1 and F")),
                });
            }
            continue;
        }
        let raw = match f["fixed"].as_u64() {
            Some(v) => v,
            None => {
                let name = f["name"].as_str().unwrap_or_default();
                let v = &given[name];
                let v = v.as_f64().or_else(|| v.as_bool().map(|b| f64::from(u8::from(b)))).ok_or_else(|| format!("{name} has no value"))?;
                let raw = (v / f["scale"].as_f64().unwrap_or(1.0)).round() as i64 - f["add"].as_i64().unwrap_or(0);
                let range = if f["signed"] == true { -(1i64 << (n - 1))..1i64 << (n - 1) } else { 0..1i64 << n };
                if !range.contains(&raw) {
                    return Err(format!("{name} does not fit its {n} bits"));
                }
                raw as u64 & ((1u64 << n) - 1)
            }
        };
        bits.extend((0..n).rev().map(|i| raw >> i & 1 == 1));
    }
    let line = Line::of(record);
    let unit = line.unit.map_or(1.0, |[low, high]| (low * high).sqrt());
    let repeats = record["frame"]["repeats"].as_u64().unwrap_or(1);
    let mut runs: Vec<f64> = Vec::new();
    let u = |x: f64| (x * unit).round();
    if line.gap_first {
        // a leading sync pulse, then (gap, pulse) for each bit, then the pilot that closes the row.
        // The mark is stated as [pilot, sync], so between two rows the pilot and the next sync are
        // one mark pair, and the burst's opening sync is the one run the reader skips.
        for _ in 0..repeats {
            runs.push(u(line.mark[1]));
            for b in &bits {
                let s = if *b { line.one } else { line.zero };
                runs.push(u(s[0]));
                runs.push(u(s[1]));
            }
            runs.push(u(line.mark[0]));
        }
        runs.pop(); // the pilot after the last row is the silence of the air, no run
    } else {
        for _ in 0..repeats {
            runs.extend(line.mark.map(u));
            for b in &bits {
                runs.extend((if *b { line.one } else { line.zero }).map(u));
            }
        }
        runs.extend(line.mark.map(u)); // the last row ends as every other does; its silence is no run
        runs.pop();
    }
    Ok(json!({ "runs": runs, "raw": hex(&bits) }))
}

#[cfg(test)]
mod tests {
    use super::*;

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
        // a tri-state remote (PT2262-style): every two elements are one 0/1/F digit
        json!({ "id": "k", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.4 },
            "frame": { "bits": 24, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }],
            "fields": [{ "name": "address", "bits": 16, "tristate": true }, { "name": "data", "bits": 8, "tristate": true }] })
    }
    fn gapfob() -> Value {
        // a gap-first remote (HT12E/HT6P20-style): a bit is the gap before its pulse, so the record
        // states its pairs [gap, pulse] and the mark [pilot, sync]
        json!({ "id": "g", "line": { "first": "gap", "zero": [1, 2], "one": [2, 1], "mark": [36, 1], "unit": [150, 600], "tolerance": 0.4 },
            "frame": { "bits": 8, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "id", "bits": 8 }] })
    }
    fn sent(r: &Value, v: Value) -> Vec<f64> {
        encode(r, &v).unwrap()["runs"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap()).collect()
    }
    fn heard(r: &Value, runs: &[f64]) -> Value {
        decode(std::slice::from_ref(r), &json!({ "runs": runs })).unwrap()
    }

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
    fn a_tri_state_code_is_read_back() {
        let v = json!({ "address": "0F1F0F10", "data": "1F0F" });
        let got = heard(&keyfob(), &sent(&keyfob(), v.clone()));
        assert_eq!(got[0]["values"]["address"], json!("0F1F0F10"), "{got}");
        assert_eq!(got[0]["values"]["data"], json!("1F0F"), "{got}");
        assert_eq!(got[0]["count"], json!(4));
        // a code of the wrong length, and a digit that is no tri-state digit, are refused
        assert!(encode(&keyfob(), &json!({ "address": "0F1F0F1", "data": "1F0F" })).unwrap_err().contains("does not fit"));
        assert!(encode(&keyfob(), &json!({ "address": "0F1F0FX0", "data": "1F0F" })).unwrap_err().contains("tri-state code"));
    }

    #[test]
    fn a_gap_first_record_reads_the_air() {
        // a bit keyed gap-before-pulse round-trips, at any clock the resistor sets
        let sky = sent(&gapfob(), json!({ "id": 163 }));
        for clock in [0.6, 1.0, 1.9] {
            let runs: Vec<f64> = sky.iter().map(|r| r * clock).collect();
            assert_eq!(heard(&gapfob(), &runs)[0]["raw"], "a3", "gap-first at a clock {clock} times the usual");
        }
        // reading the same gap-first burst as if it were pulse-first finds nothing: the shift is real
        let mut pulse = gapfob();
        pulse["line"]["first"] = json!("pulse");
        assert_eq!(heard(&pulse, &sky), json!([]), "a gap-first burst is no pulse-first reading");
        // the radio's runs always open on a pulse, so a lost sync drops the sync and the first gap
        // (sky[2..]); the opening word is then unframed, but a3 still reads from the later rows
        let clipped: Vec<f64> = sky[2..].to_vec();
        assert_eq!(heard(&gapfob(), &clipped)[0]["raw"], "a3", "a clipped opening still reads the later rows");
    }

    #[test]
    fn a_last_bit_without_its_gap_is_still_a_bit() {
        let mut runs = sent(&remote(), json!({ "id": 165 }));
        assert_eq!(heard(&remote(), &runs)[0]["count"], 4, "the closing pulse is no bit");
        runs.pop(); // the closing pulse, then the last gap
        let whole = heard(&remote(), &runs)[0]["count"].clone();
        runs.pop();
        assert_eq!((whole, &heard(&remote(), &runs)[0]["count"]), (json!(4), &json!(4)));
        let mut long = runs.clone();
        long.push(90000.0); // the silence after the burst, taken for a gap
        assert_eq!(heard(&remote(), &long)[0]["count"], 4);
        *long.iter_mut().rev().nth(1).unwrap() = 1.6 * 300.0; // neither pulse
        assert_eq!(heard(&remote(), &long)[0]["count"], 3);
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
