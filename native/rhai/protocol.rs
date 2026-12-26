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
    /// The rows of a burst: what stands between two marks, or a mark and an end, and is all bits. A record
    /// without a mark has its rows apart by a gap no bit has. `lead` is how many ones may stand before the
    /// `bits`; they are taken off, so a preamble that lost its first pulse is no other frame.
    fn rows(&self, runs: &[f64], bits: usize, lead: Option<[usize; 2]>, tail: usize) -> Vec<Vec<bool>> {
        let marked = self.mark[0] > 0.0;
        let Some(unit) = self.unit(runs) else { return Vec::new() };
        let mut rows = Vec::new();
        let mut row = Vec::new();
        // gap-first: skip the burst's opening sync pulse and read (gap, pulse) pairs, which the
        // record states in that order; the pilot and the next sync then form one mark pair. unit()
        // above still measured the original runs, so the sync pulse counted.
        let start = usize::from(self.gap_first);
        for p in runs.get(start..).unwrap_or(&[]).chunks(2) {
            if !self.gap_first && marked && p.len() == 1 && row.len() == bits {
                break; // the pulse that closes the last row, not one bit more
            }
            match self.symbol(p[0], p.get(1).copied(), unit) {
                Symbol::Zero => row.push(false),
                Symbol::One => row.push(true),
                other => {
                    // a last bit whose gap ran into the silence after the burst is still a bit
                    // (pulse-first only; a gap-first word ends on a whole pulse-gap-… pair)
                    if other == Symbol::None && !self.gap_first && (row.len() + 1 == bits || tail > 0 || !marked) && self.zero[0] != self.one[0] {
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
        // the preamble is ones up to the first zero, which the frame begins with; some makes send more after
        // the frame, and nobody here knows what that says
        rows.iter()
            .filter_map(|r| {
                let ones = lead.map_or(0, |_| r.iter().take_while(|b| **b).count());
                let known = lead.is_none_or(|[least, most]| (least..=most).contains(&ones));
                (known && (bits..=bits + tail).contains(&(r.len() - ones))).then(|| r[ones..ones + bits].to_vec())
            })
            .collect()
    }
}

fn read(bits: &[bool]) -> u64 {
    bits.iter().fold(0, |n, b| n << 1 | u64::from(*b))
}
fn hex(bits: &[bool]) -> String {
    bits.chunks(4).map(|c| char::from_digit(read(c) as u32, 16).unwrap_or('?')).collect()
}
/// A field's number from its bits, with the sign, the scale and the offset its record states.
/// The bits of a field in the order its number is written in: some makers send the lowest bit first, some
/// the lowest byte. The same step taken twice changes nothing, so an encoder takes it too.
fn ordered(f: &Value, bits: &[bool]) -> Vec<bool> {
    match () {
        () if f["lsb"] == true => bits.iter().rev().copied().collect(),
        () if f["little"] == true => bits.rchunks(8).flatten().copied().collect(),
        () => bits.to_vec(),
    }
}
/// The number a field's bits are: four bits a digit where it is written in decimal, None for no digit.
fn number(f: &Value, bits: &[bool]) -> Option<u64> {
    let bits = ordered(f, bits);
    if f["bcd"] != true {
        return Some(read(&bits));
    }
    bits.chunks(4).map(read).try_fold(0, |n, d| (d < 10).then_some(n * 10 + d))
}
fn value(f: &Value, raw: u64, bits: u32) -> Value {
    if bits == 1 {
        return json!((raw == 1) != (f["flip"] == true));
    }
    let negative = raw >> (bits - 1) == 1;
    let raw = raw as i64;
    let n = match () {
        () if negative && f["signed"] == true => raw - (1i64 << bits),
        () if negative && f["magnitude"] == true => -(raw - (1i64 << (bits - 1))), // a sign, then how much
        () => raw,
    } + f["add"].as_i64().unwrap_or(0);
    match f["scale"].as_f64() {
        // sent in degrees Fahrenheit, told in Celsius to a tenth: finer than the device measures
        Some(s) if f["fahrenheit"] == true => json!(((n as f64 * s - 32.0) / 1.8 * 10.0).round() / 10.0),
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
        if f["check"] == true || f["spare"] == true {
            continue; // `whole` judged the one, and nobody knows what the other says
        }
        let raw = number(f, slice)?;
        if let Some(known) = f["of"].as_array() {
            if !known.contains(&json!(raw)) {
                return None;
            }
            continue;
        }
        if f["absent"].as_u64() == Some(raw) {
            continue; // the device says that it does not measure this: no value, and not a zero
        }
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

/// The checks a record's rows carry, in the order they stand in the frame: each with its first bit.
fn carried(record: &Value) -> Vec<(usize, &Value)> {
    let mut at = 0;
    let mut places = Vec::new();
    for f in list(record, "fields") {
        if f["check"] == true {
            places.push(at);
        }
        at += width(f);
    }
    places.into_iter().zip(list(record, "checks").iter().filter(|c| c["kind"] != "agree")).collect()
}
/// A cyclic redundancy check, bit by bit from the highest, with nothing reflected: the remainder of
/// the bits `over` names, and `pad` zeros after them, by the polynomial `poly` from `init`.
fn crc(c: &Value, row: &[bool]) -> Option<u64> {
    let (wide, poly) = (c["width"].as_u64()?, c["poly"].as_u64()?);
    let [from, bits] = pair(&c["over"]).map(|x| x as usize);
    let (top, all) = (1u64 << (wide - 1), (1u64 << wide) - 1);
    let zeros = std::iter::repeat(&false).take(c["pad"].as_u64().unwrap_or(0) as usize);
    let left = row.get(from..from + bits)?.iter().chain(zeros).fold(c["init"].as_u64().unwrap_or(0), |left, b| {
        let out = (left & top != 0) != *b;
        (left << 1 & all) ^ if out { poly } else { 0 }
    });
    Some(left ^ c["xor"].as_u64().unwrap_or(0))
}
/// The sum of the bits `over` names, `unit` of them at a time, and `add`: what the frame carries, or with
/// `minus` what brings it to nothing.
fn sum(c: &Value, row: &[bool]) -> Option<u64> {
    let [from, bits] = pair(&c["over"]).map(|x| x as usize);
    let unit = c["unit"].as_u64()? as usize;
    let total = row.get(from..from + bits)?.chunks(unit).fold(c["add"].as_u64().unwrap_or(0), |n, u| n + read(&ordered(c, u)));
    let all = (1u64 << c["width"].as_u64()?) - 1;
    Some(if c["minus"] == true { total.wrapping_neg() } else { total } & all)
}
/// The bits a check asks for in a row, or None where it covers bits the row has not.
fn proof(c: &Value, row: &[bool]) -> Option<Vec<bool>> {
    let (n, wide) = (if c["kind"] == "crc" { crc(c, row) } else { sum(c, row) }?, c["width"].as_u64()?);
    Some(ordered(c, &(0..wide).rev().map(|i| n >> i & 1 == 1).collect::<Vec<_>>()))
}
/// Whether every check in a row is the one its bits make: None for a record that sends none.
fn whole(record: &Value, row: &[bool]) -> Option<bool> {
    let checks = carried(record);
    let holds = |(at, c): &(usize, &Value)| proof(c, row).is_some_and(|p| row.get(*at..at + p.len()) == Some(&p[..]));
    (!checks.is_empty()).then(|| checks.iter().all(holds))
}

/// What one record makes of a burst, or nothing when no row of it is this record's: `status` valid, or
/// partial with `why` it is not one. `integrity` says only what a sum in the frame says: passed, failed
/// or absent. Rows that agree are evidence of their own, counted beside it; `short` is how many more of
/// them would make it a reading, for who hears the same frame again.
fn candidate(record: &Value, runs: &[f64]) -> Option<Value> {
    let bits = record["frame"]["bits"].as_u64()? as usize;
    let lead = record["frame"]["lead"].is_array().then(|| pair(&record["frame"]["lead"]).map(|x| x as usize));
    let mut counted: Vec<(Vec<bool>, u64)> = Vec::new();
    for row in Line::of(record).rows(runs, bits, lead, record["frame"]["tail"].as_u64().unwrap_or(0) as usize) {
        match counted.iter_mut().find(|(r, _)| *r == row) {
            Some((_, n)) => *n += 1,
            None => counted.push((row, 1)),
        }
    }
    // all zeros or all ones is a stuck transmitter or noise, never a device
    counted.retain(|(r, _)| r.iter().any(|b| *b != r[0]));
    let need = list(record, "checks").iter().find(|c| c["kind"] == "agree").map_or(1, |c| c["times"].as_u64().unwrap_or(u64::MAX));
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
        Some(json!({ "protocol": record["id"], "status": status, "why": why, "integrity": integrity, "evidence": evidence,
            "values": values, "raw": hex(row), "count": count, "short": if sound { need.saturating_sub(*count) } else { 0 } }))
    };
    // the most repeated row that is a reading; else the most repeated that is nearly one
    counted.sort_by(|a, b| b.1.cmp(&a.1));
    let mut all: Vec<Value> = counted.iter().filter_map(judged).collect();
    let best = all.iter().position(|c| c["status"] == "valid").unwrap_or(0);
    (!all.is_empty()).then(|| all.swap_remove(best))
}

/// What a burst is by these records: `status` valid with the `reading`, ambiguous when more than one
/// record reads it with the same strength of proof, partial when one nearly does, or no_match. The
/// `candidates` say what each record made of it. A sum that holds outweighs a frame that has none; the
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
    let candidates: Vec<Value> = records.iter().filter(near).filter_map(|r| candidate(r, &runs)).collect();
    let valid: Vec<&Value> = candidates.iter().filter(|c| c["status"] == "valid").collect();
    let passed: Vec<&Value> = valid.iter().copied().filter(|c| c["integrity"] == "passed").collect();
    let (status, reading) = match (valid.as_slice(), passed.as_slice()) {
        (_, [one]) | ([one], _) => ("valid", (*one).clone()),
        ([], _) => (if candidates.is_empty() { "no_match" } else { "partial" }, Value::Null),
        _ => ("ambiguous", Value::Null),
    };
    Ok(json!({ "status": status, "reading": reading, "candidates": candidates }))
}

/// Every record that reads the burst, whichever of them is right: `examine` weighs them.
pub fn decode(records: &[Value], burst: &Value) -> Result<Value, String> {
    let all = examine(records, burst)?;
    Ok(list(&all, "candidates").iter().filter(|c| c["status"] == "valid").cloned().collect())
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
            None if f["check"] == true || f["spare"] == true => 0, // the one is made of the others below; the other is not known
            None if f["of"].is_array() => f["of"][0].as_u64().unwrap_or(0),
            None if f["absent"].is_u64() && given[f["name"].as_str().unwrap_or_default()].is_null() => f["absent"].as_u64().unwrap_or(0),
            None => {
                let name = f["name"].as_str().unwrap_or_default();
                let v = &given[name];
                let v = v.as_f64().or_else(|| v.as_bool().map(|b| f64::from(u8::from(b != (f["flip"] == true))))).ok_or_else(|| format!("{name} has no value"))?;
                let v = if f["fahrenheit"] == true { v * 1.8 + 32.0 } else { v };
                let raw = (v / f["scale"].as_f64().unwrap_or(1.0)).round() as i64 - f["add"].as_i64().unwrap_or(0);
                let half = 1i64 << (n - 1);
                let range = match () {
                    () if f["signed"] == true => -half..half,
                    () if f["magnitude"] == true => 1 - half..half,
                    () => 0..1i64 << n,
                };
                if !range.contains(&raw) {
                    return Err(format!("{name} does not fit its {n} bits"));
                }
                let raw = if f["magnitude"] == true && raw < 0 { half - raw } else { raw };
                if f["bcd"] == true {
                    if raw >= 10i64.pow(n as u32 / 4) {
                        return Err(format!("{name} does not fit its {} digits", n / 4));
                    }
                    (0..n as u32 / 4).fold(0, |out, d| out | (raw as u64 / 10u64.pow(d) % 10) << (4 * d))
                } else {
                    raw as u64 & ((1u64 << n) - 1)
                }
            }
        };
        bits.extend(ordered(f, &(0..n).rev().map(|i| raw >> i & 1 == 1).collect::<Vec<_>>()));
    }
    for (at, c) in carried(record) {
        let asked = proof(c, &bits).ok_or("the check covers bits the frame has not")?;
        bits.get_mut(at..at + asked.len()).ok_or("the check is wider than its place")?.copy_from_slice(&asked);
    }
    let line = Line::of(record);
    let lead = pair(&record["frame"]["lead"])[1] as usize; // the ones before the frame, all of them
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
    } else if line.mark[0] == 0.0 {
        // one row and nothing around it: its last gap is the silence of the air
        for b in std::iter::repeat(&true).take(lead).chain(&bits) {
            runs.extend((if *b { line.one } else { line.zero }).map(u));
        }
        runs.pop();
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

    /// One lone row told by its pulses, with a sum of eight bits over the rest.
    fn station() -> Value {
        json!({ "id": "s", "line": { "zero": [1500, 1000], "one": [500, 1000], "tolerance": 0.25 }, "frame": { "bits": 32, "repeats": 1, "lead": [6, 9] },
            "checks": [{ "kind": "crc", "width": 8, "poly": 0x31, "init": 0, "over": [0, 24] }],
            "fields": [{ "bits": 4, "fixed": 4 }, { "name": "temperature", "bits": 12, "magnitude": true, "scale": 0.1 }, { "name": "humidity", "bits": 8, "absent": 255 }, { "bits": 8, "check": true }] })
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
    fn a_remainder_is_the_published_one() {
        // the check values the catalogues of CRCs give for "123456789"
        let bits: Vec<bool> = b"123456789".iter().flat_map(|c| (0..8).rev().map(move |i| c >> i & 1 == 1)).collect();
        for (width, poly, init, xor, is) in [(8, 0x07, 0, 0, 0xf4), (8, 0x31, 0, 0, 0xa2), (16, 0x1021, 0xffff, 0, 0x29b1), (16, 0x1021, 0xffff, 0xffff, 0xd64e)] {
            assert_eq!(crc(&json!({ "width": width, "poly": poly, "init": init, "xor": xor, "over": [0, 72] }), &bits), Some(is), "{width} {poly:x}");
        }
        assert_eq!(crc(&json!({ "width": 8, "poly": 7, "over": [0, 80] }), &bits), None, "bits the row has not");
        let mut wide = station();
        wide["checks"][0]["over"] = json!([0, 99]);
        assert!(encode(&wide, &json!({ "temperature": 1, "humidity": 1 })).unwrap_err().contains("covers bits"));
        let mut nowhere = station();
        nowhere["fields"][3] = json!({ "bits": 8, "fixed": 0 });
        assert_eq!(whole(&nowhere, &[false; 32]), None);
        let mut narrow = station();
        narrow["fields"][3]["bits"] = json!(4);
        assert!(encode(&narrow, &json!({ "temperature": 1, "humidity": 1 })).unwrap_err().contains("wider than its place"));
    }
    #[test]
    fn a_number_is_read_in_the_order_its_maker_wrote_it() {
        let bits = |s: &str| s.chars().map(|c| c == '1').collect::<Vec<_>>();
        for (f, row, is) in [
            (json!({}), "0001001000110100", Some(0x1234)),
            (json!({ "lsb": true }), "0001001000110100", Some(0x2c48)),
            (json!({ "little": true }), "0001001000110100", Some(0x3412)),
            (json!({ "bcd": true }), "0001001000110100", Some(1234)),
            (json!({ "bcd": true }), "0001001000111010", None),
            (json!({ "bcd": true, "lsb": true }), "01101100", Some(36)),
        ] {
            assert_eq!(number(&f, &bits(row)), is, "{f}");
        }
    }
    #[test]
    fn every_way_to_write_a_field_is_encoded_and_read_back() {
        let r = |fields: Value, checks: Value, bits: u64| json!({ "id": "f", "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 },
            "frame": { "bits": bits, "repeats": 3 }, "checks": checks, "fields": fields });
        let all = r(
            json!([{ "bits": 4, "of": [9, 5] }, { "name": "a", "bits": 16, "little": true, "scale": 0.3 }, { "name": "b", "bits": 8, "bcd": true }, { "name": "c", "bits": 8, "lsb": true, "bcd": true },
                { "name": "ok", "bits": 1, "flip": true }, { "bits": 3, "spare": true }, { "name": "t", "bits": 12, "add": 900, "scale": 0.1, "fahrenheit": true }, { "bits": 8, "check": true }, { "bits": 4, "check": true }]),
            json!([{ "kind": "sum", "width": 8, "unit": 8, "over": [4, 48] }, { "kind": "sum", "width": 4, "unit": 4, "minus": true, "add": 1, "lsb": true, "over": [0, 60] }, { "kind": "agree", "times": 3 }]),
            64,
        );
        let v = json!({ "a": 83.7, "b": 42, "c": 36, "ok": true, "t": 68.3 });
        let runs = sent(&all, v.clone());
        let got = &heard(&all, &runs)[0];
        assert_eq!((&got["values"], &got["integrity"]), (&v, &json!("passed")));
        // the spare bits say nothing, and are under the sum: another number there and the sum does not hold
        let mut hurt = runs.clone();
        for row in 0..3 {
            hurt[row * 130 + 2 * (1 + 38) + 1] = 2000.0;
        }
        assert_eq!(examine(&[all.clone()], &json!({ "runs": hurt })).unwrap()["candidates"][0]["integrity"], "failed");
        // a number of no kind it may be, and digits that are none, are another device's
        for (bit, to) in [(1, 2000.0), (20, 2000.0)] {
            let mut other = runs.clone();
            for row in 0..3 {
                other[row * 130 + 2 * (1 + bit) + 1] = to;
            }
            assert_eq!(examine(&[all.clone()], &json!({ "runs": other })).unwrap()["status"], "no_match", "bit {bit}");
        }
        assert!(encode(&all, &json!({ "a": 1, "b": 100, "c": 1, "ok": true, "t": 1 })).unwrap_err().contains("2 digits"));
        let bare = r(json!([{ "name": "a", "bits": 8 }, { "bits": 8, "check": true }]), json!([{ "kind": "sum", "width": 8, "over": [0, 8] }]), 16);
        assert!(encode(&bare, &json!({ "a": 1 })).is_err(), "a sum of no unit");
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
    fn bits_after_the_frame_are_left_out() {
        let mut long = remote();
        long["frame"]["tail"] = json!(2);
        let row = 2 * 9;
        let runs = sent(&remote(), json!({ "id": 165 }));
        let more: Vec<f64> = runs[..4 * row].chunks(row).flat_map(|r| [r, &r[2..6]].concat()).chain(runs[4 * row..].to_vec()).collect();
        assert_eq!((heard(&remote(), &more), &heard(&long, &more)[0]["raw"], &heard(&long, &runs)[0]["count"]), (json!([]), &json!("a5"), &json!(4)));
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
