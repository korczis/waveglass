//! What the bits of a row say by the fields of a record, and the bits that say it.
use super::bits::{ordered, read, written};
use super::{list, pair, states};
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

/// Where in the frame the bits stand that are above a field's own, and how many: none for most fields.
pub(super) fn above(f: &Value) -> (usize, usize) {
    let [from, bits] = pair(&f["high"]);
    (from as usize, bits as usize)
}

/// What one row says, or nothing when a constant or a range of the record is not met.
pub(super) fn values(record: &Value, row: &[bool]) -> Option<Map<String, Value>> {
    let mut out = Map::new();
    let mut at = 0;
    for f in list(record, "fields") {
        let n = width(f);
        let slice = row.get(at..at + n)?;
        at += n;
        if f["tristate"] == true {
            out.insert(f["name"].as_str()?.into(), json!(states::text(&record["line"], slice)?));
            continue;
        }
        if f["check"] == true || f["spare"] == true {
            continue; // `whole` judged the one, and nobody knows what the other says
        }
        let mut raw = if f["digits"].is_array() { states::number(&record["line"], f, slice)? } else { number(f, slice)? };
        let (from, more) = above(f);
        if more > 0 {
            raw |= read(row.get(from..from + more)?) << n;
        }
        let mut wide = n + more;
        if let Some(known) = f["of"].as_array() {
            let place = known.iter().position(|k| *k == json!(raw))?;
            if f["name"].is_null() {
                continue;
            }
            // a field that has a name says which of them it is; two are a no and a yes, as of a single bit
            (raw, wide) = (place as u64, if known.len() == 2 { 1 } else { wide });
        }
        if f["only"].as_array().is_some_and(|known| !known.contains(&json!(raw))) {
            return None; // it is itself the number, and this one is not among those the device sends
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
        let v = value(f, raw, wide as u32);
        let beyond = |key: &str, off: fn(f64, f64) -> bool| f[key].as_f64().zip(v.as_f64()).is_some_and(|(limit, x)| off(x, limit));
        if beyond("min", |x, low| x < low) || beyond("max", |x, high| x > high) {
            return None; // a humidity of 180 % is another device's frame
        }
        out.insert(f["name"].as_str()?.into(), v);
    }
    Some(out)
}

/// The bits of one field for the values given, on this line: the inverse of `values`. Those that stand `above` it
/// elsewhere in the frame come first.
pub(super) fn bits(line: &Value, f: &Value, given: &Value) -> Result<Vec<bool>, String> {
    let n = width(f) + above(f).1;
    if f["tristate"] == true {
        let name = f["name"].as_str().unwrap_or_default();
        let code = given[name].as_str().ok_or_else(|| format!("{name} has no value"))?;
        let pins = states::from_text(line, code).ok_or_else(|| format!("{name} is not a code of 0, 1 and F"))?;
        return if pins.len() == n { Ok(pins) } else { Err(format!("{name} does not fit its {n} bits")) };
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
                () => 0..f["of"].as_array().map(|of| of.len() as i64).or(states::room(f, n).map(|r| r as i64)).unwrap_or(1i64 << n),
            };
            if f["only"].as_array().is_some_and(|known| !known.contains(&json!(raw))) {
                return Err(format!("{name} is none of the numbers it can be"));
            }
            if !range.contains(&raw) {
                return Err(format!("{name} does not fit its {n} bits"));
            }
            let sign = if f["magnitude"] == true && raw < 0 { half } else { 0 };
            let raw = if sign > 0 { -raw } else { raw };
            if f["digits"].is_array() {
                return states::written(line, f, raw as u64, n).ok_or_else(|| format!("{name} is {raw}, which no state of its pins makes"));
            }
            if let Some(known) = f["of"].as_array() {
                known[raw as usize].as_u64().unwrap_or(0)
            } else if f["bcd"] == true {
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
    use super::super::samples::{heard, sent};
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
    fn a_number_may_stand_in_two_places() {
        // the low byte of a counter, a constant, then its high byte
        let r = json!({ "id": "h", "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 }, "frame": { "bits": 24, "repeats": 3 }, "checks": [{ "kind": "agree", "times": 3 }],
            "fields": [{ "name": "rain", "bits": 8, "high": [16, 8], "signed": true, "add": 10, "scale": 0.5 }, { "bits": 8, "fixed": 0xaa }, { "bits": 8, "spare": true }] });
        for (rain, raw) in [(0.0, "f6aaff"), (5.0, "00aa00"), (155.0, "2caa01"), (-2.5, "f1aaff")] {
            let got = &heard(&r, &sent(&r, json!({ "rain": rain })))[0];
            assert_eq!((&got["values"], &got["raw"]), (&json!({ "rain": rain }), &json!(raw)));
        }
        assert!(encode(&r, &json!({ "rain": 20_000 })).unwrap_err().contains("does not fit its 16 bits"));
        let mut far = r.clone();
        far["fields"][0]["high"] = json!([20, 8]);
        assert!(encode(&far, &json!({ "rain": 1 })).unwrap_err().contains("bits the frame has not"));
        assert!(values(&far, &written(0xf6aaff, 24)).is_none());
    }

    #[test]
    fn a_field_may_be_one_of_a_list() {
        let r = json!({ "id": "l", "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 }, "frame": { "bits": 16, "repeats": 3 }, "checks": [{ "kind": "agree", "times": 3 }],
            "fields": [{ "name": "channel", "bits": 8, "of": [0x15, 0x45, 0x51, 0x54], "add": 1 }, { "name": "on", "bits": 4, "of": [4, 1] }, { "name": "off", "bits": 4, "of": [4, 1], "flip": true }] });
        for (channel, on, raw) in [(1, true, "1514"), (4, false, "5441")] {
            let v = json!({ "channel": channel, "on": on, "off": on });
            let got = &heard(&r, &sent(&r, v.clone()))[0];
            assert_eq!((&got["values"], &got["raw"]), (&v, &json!(raw)));
        }
        for channel in [0, 5] {
            assert!(encode(&r, &json!({ "channel": channel, "on": true, "off": true })).unwrap_err().contains("channel does not fit"), "{channel}");
        }
        assert!(values(&r, &written(0x1614, 16)).is_none(), "0x16 is none of the list");
    }

    #[test]
    fn a_named_field_may_be_one_of_a_few_numbers() {
        let r = json!({ "id": "f", "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 },
            "frame": { "bits": 8, "repeats": 3 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "button", "bits": 8, "only": [17, 85] }] });
        let runs = sent(&r, json!({ "button": 85 }));
        assert_eq!(heard(&r, &runs)[0]["values"], json!({ "button": 85 }));
        assert!(encode(&r, &json!({ "button": 18 })).unwrap_err().contains("none of the numbers"));
        let mut other = r.clone();
        other["fields"][0]["only"] = json!([17, 18]);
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
