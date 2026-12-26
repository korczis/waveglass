//! What the bits of a row say by the fields of a record, and the bits that say it.
use super::bits::{ordered, read, written};
use super::list;
use serde_json::{json, Map, Value};

/// The number a field's bits are: four bits a digit where it is written in decimal, None for no digit.
pub(super) fn number(f: &Value, bits: &[bool]) -> Option<u64> {
    let mut bits = ordered(f, bits);
    if f["bcd"] != true {
        return Some(read(&bits));
    }
    // a sign before decimal digits is the highest bit of the first: it is no part of that digit
    let sign = if f["magnitude"] == true && bits.first() == Some(&true) { 1 << (bits.len() - 1) } else { 0 };
    if sign > 0 {
        bits[0] = false;
    }
    Some(sign + bits.chunks(4).map(read).try_fold(0, |n, d| (d < 10).then_some(n * 10 + d))?)
}
/// A field's number from its bits, with the sign, the scale and the offset its record states.
pub(super) fn value(f: &Value, raw: u64, bits: u32) -> Value {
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
/// How many bits a field has.
pub(super) fn width(f: &Value) -> usize {
    f["bits"].as_u64().unwrap_or(0) as usize
}

/// What one row says, or nothing when a constant or a range of the record is not met.
pub(super) fn values(record: &Value, row: &[bool]) -> Option<Map<String, Value>> {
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
            if f["name"].is_null() {
                continue;
            }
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

/// The bits of one field for the values given: the inverse of `values`.
pub(super) fn bits(f: &Value, given: &Value) -> Result<Vec<bool>, String> {
    let n = width(f);
    if f["tristate"] == true {
        let name = f["name"].as_str().unwrap_or_default();
        let code = given[name].as_str().ok_or_else(|| format!("{name} has no value"))?;
        if code.chars().count() * 2 != n {
            return Err(format!("{name} does not fit its {n} bits"));
        }
        let mut pairs = Vec::with_capacity(n);
        for c in code.chars() {
            pairs.extend(match c {
                '0' => [false, false],
                '1' => [true, true],
                'F' | 'f' => [false, true],
                _ => return Err(format!("{name} is not a tri-state code of 0, 1 and F")),
            });
        }
        return Ok(pairs);
    }
    let raw = match f["fixed"].as_u64() {
        Some(v) => v,
        None if f["check"] == true || f["spare"] == true => 0, // the one is made of the others below; the other is not known
        None if f["of"].is_array() && f["name"].is_null() => f["of"][0].as_u64().unwrap_or(0),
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
            if f["of"].as_array().is_some_and(|known| !known.contains(&json!(raw))) {
                return Err(format!("{name} is none of the numbers it can be"));
            }
            if !range.contains(&raw) {
                return Err(format!("{name} does not fit its {n} bits"));
            }
            let sign = if f["magnitude"] == true && raw < 0 { half } else { 0 };
            let raw = if sign > 0 { -raw } else { raw };
            if f["bcd"] == true {
                if raw >= 10i64.pow(n as u32 / 4) || (f["magnitude"] == true && raw >= 8 * 10i64.pow(n as u32 / 4 - 1)) {
                    return Err(format!("{name} does not fit its {} digits", n / 4));
                }
                (0..n as u32 / 4).fold(sign as u64, |out, d| out | (raw as u64 / 10u64.pow(d) % 10) << (4 * d))
            } else {
                (sign + raw) as u64 & ((1u64 << n) - 1)
            }
        }
    };
    Ok(ordered(f, &written(raw, n)))
}

#[cfg(test)]
mod tests {
    use super::super::samples::{heard, keyfob, sent};
    use super::super::{encode, examine};
    use super::*;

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
            // a sign before the digits: 8084 is minus 84, and nothing where the rest is no digit
            (json!({ "bcd": true, "magnitude": true }), "1000000010000100", Some(32768 + 84)),
            (json!({ "bcd": true, "magnitude": true }), "0000000010000100", Some(84)),
            (json!({ "bcd": true, "magnitude": true }), "1000000010101000", None),
        ] {
            assert_eq!(number(&f, &bits(row)), is, "{f}");
        }
    }

    #[test]
    fn a_tri_state_code_is_read_back() {
        let v = json!({ "address": "0F1F0F10", "data": "1F0F" });
        let got = heard(&keyfob(), &sent(&keyfob(), v.clone()));
        assert_eq!(got[0]["values"]["address"], json!("0F1F0F10"), "{got}");
        assert_eq!(got[0]["values"]["data"], json!("1F0F"), "{got}");
        assert_eq!(got[0]["count"], json!(4));
        // a wide pulse and then a narrow one is no digit, and neither is half a pair
        let mut row = written(0, 24);
        row[0] = true;
        assert!(values(&keyfob(), &row).is_none());
        assert!(values(&json!({ "fields": [{ "name": "code", "bits": 3, "tristate": true }] }), &row[1..]).is_none());
        // a code of the wrong length, and a digit that is no tri-state digit, are refused
        assert!(encode(&keyfob(), &json!({ "address": "0F1F0F1", "data": "1F0F" })).unwrap_err().contains("does not fit"));
        assert!(encode(&keyfob(), &json!({ "address": "0F1F0FX0", "data": "1F0F" })).unwrap_err().contains("tri-state code"));
    }

    #[test]
    fn a_named_field_may_be_one_of_a_few_numbers() {
        let r = json!({ "id": "f", "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 },
            "frame": { "bits": 8, "repeats": 3 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "button", "bits": 8, "of": [17, 85] }] });
        let runs = sent(&r, json!({ "button": 85 }));
        assert_eq!(heard(&r, &runs)[0]["values"], json!({ "button": 85 }));
        assert!(encode(&r, &json!({ "button": 18 })).unwrap_err().contains("none of the numbers"));
        let mut other = r.clone();
        other["fields"][0]["of"] = json!([17, 18]);
        assert_eq!(examine(&[other], &json!({ "runs": runs })).unwrap()["status"], "no_match");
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
}
