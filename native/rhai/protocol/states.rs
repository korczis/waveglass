//! Symbols of three states. An encoder chip reads each of its pins as low, high or left open, and sends
//! that as two bits: 00 is low, 11 is high, and one of the two mixed pairs is open. `line.open` of a record
//! says which: 1 for 01 (PT2262), 2 for 10 (Holtek 3^18). The other mixed pair is no symbol, so a
//! row that has it is another device's. The proof is proofs/Waveglass/States.lean.
//!
//! A field of symbols states its `digits`: what a low, a high and an open pin are in its number, or -1 for a
//! state this device never sends there. `lsb` puts the lowest digit first. `tristate: true` gives the pins
//! as text instead, one of 0, 1 and F each.
use serde_json::Value;

/// How the text of a field of symbols names the three states.
const NAMES: [char; 3] = ['0', '1', 'F'];

/// The two bits of a state: 0 low, 1 high, 2 open.
fn pair(line: &Value, state: usize) -> [bool; 2] {
    let first = line["open"].as_u64() == Some(2);
    [[false; 2], [true; 2], [first, !first]][state]
}
/// The state two bits are, or None for the pair that is no symbol and for half a pair.
fn state(line: &Value, bits: &[bool]) -> Option<usize> {
    (0..3).find(|s| pair(line, *s)[..] == *bits)
}

/// What a field of symbols says as text, one letter a pin.
pub(super) fn text(line: &Value, bits: &[bool]) -> Option<String> {
    bits.chunks(2).map(|p| state(line, p).map(|s| NAMES[s])).collect()
}
/// The bits of such a text: the inverse of `text`.
pub(super) fn from_text(line: &Value, text: &str) -> Option<Vec<bool>> {
    let places: Option<Vec<usize>> = text.chars().map(|c| NAMES.iter().position(|n| *n == c.to_ascii_uppercase())).collect();
    Some(places?.into_iter().flat_map(|s| pair(line, s)).collect())
}

/// What each state is as a digit of a field's number: None for a field of plain bits.
fn digits(f: &Value) -> Option<[i64; 3]> {
    f["digits"].is_array().then(|| [0, 1, 2].map(|i| f["digits"][i].as_i64().unwrap_or(-1)))
}
/// How many digits there are: 2 where a device uses two of the states, else 3.
fn base(digits: [i64; 3]) -> u64 {
    digits.into_iter().max().unwrap_or(0).max(0) as u64 + 1
}
/// How many numbers a field of `n` bits has, or None for a field of plain bits.
pub(super) fn room(f: &Value, n: usize) -> Option<u64> {
    digits(f).map(|d| base(d).pow(n as u32 / 2))
}
/// The number a field of symbols is. None where two bits are no symbol, or a state it never sends.
pub(super) fn number(line: &Value, f: &Value, bits: &[bool]) -> Option<u64> {
    let known = digits(f)?;
    let mut each: Vec<u64> = bits.chunks(2).map(|p| u64::try_from(known[state(line, p)?]).ok()).collect::<Option<_>>()?;
    if f["lsb"] == true {
        each.reverse();
    }
    Some(each.into_iter().fold(0, |n, d| n * base(known) + d))
}
/// The bits of a number in a field of `n` bits: the inverse of `number`. None for a digit no state is.
pub(super) fn written(line: &Value, f: &Value, value: u64, n: usize) -> Option<Vec<bool>> {
    let known = digits(f)?;
    let places = (0..n as u32 / 2).map(|i| value / base(known).pow(i) % base(known)); // the lowest digit first
    let mut each: Vec<usize> = places.map(|d| known.iter().position(|k| *k == d as i64)).collect::<Option<_>>()?;
    if f["lsb"] != true {
        each.reverse();
    }
    Some(each.into_iter().flat_map(|s| pair(line, s)).collect())
}

#[cfg(test)]
mod tests {
    use super::super::bits;
    use super::super::samples::{heard, keyfob, sent, wheels};
    use super::super::{encode, examine};
    use super::*;
    use serde_json::json;

    #[test]
    fn a_pin_is_two_bits_and_one_pair_is_none() {
        for (open, line, none) in [("01", json!({}), "10"), ("01", json!({ "open": 1 }), "10"), ("10", json!({ "open": 2 }), "01")] {
            let bits = |s: &str| s.chars().map(|c| c == '1').collect::<Vec<_>>();
            for (i, two) in ["00", "11", open].into_iter().enumerate() {
                assert_eq!((state(&line, &bits(two)), pair(&line, i).to_vec()), (Some(i), bits(two)), "{two} of {line}");
            }
            assert_eq!((state(&line, &bits(none)), state(&line, &[true])), (None, None), "{none} of {line}");
        }
    }

    #[test]
    fn every_number_of_symbols_is_written_and_read_and_no_other_row_is() {
        let fields = [([0, 1, 2], 3), ([2, 0, 1], 3), ([0, -1, 1], 2), ([1, -1, 0], 2), ([0, 1, -1], 2)];
        for (digits, base) in fields {
            for (open, lsb) in [(1, false), (1, true), (2, false), (2, true)] {
                let (line, f) = (json!({ "open": open }), json!({ "digits": digits, "lsb": lsb }));
                assert_eq!(room(&f, 8), Some(base * base * base * base));
                let mut read = 0;
                for row in 0..256 {
                    let bits = bits::written(row, 8);
                    if let Some(n) = number(&line, &f, &bits) {
                        assert_eq!(written(&line, &f, n, 8), Some(bits), "{n} by {f}");
                        read += 1;
                    }
                }
                assert_eq!(Some(read), room(&f, 8), "each number once: {f}");
            }
        }
        assert_eq!((room(&json!({}), 8), number(&json!({}), &json!({}), &[true; 2]), written(&json!({}), &json!({}), 0, 2)), (None, None, None));
        assert_eq!(written(&json!({}), &json!({ "digits": [0, -1, 2] }), 1, 2), None, "a digit no state is");
    }

    #[test]
    fn a_code_wheel_is_read_the_lowest_digit_first() {
        // house B is F000, the sixth receiver F0F0
        let v = json!({ "id": 1, "channel": 6, "on": true });
        let runs = sent(&wheels(), v.clone());
        let got = &heard(&wheels(), &runs)[0];
        assert_eq!((&got["values"], &got["raw"], &got["count"]), (&v, &json!("404415"), &json!(4)));
        // the same row with a high pin, which these wheels never have, is another device's
        let mut high = runs.clone();
        for row in 0..4 {
            high.splice(row * 50 + 2..row * 50 + 4, [900.0, 300.0]);
        }
        assert_eq!(examine(&[wheels()], &json!({ "runs": high })).unwrap()["status"], "no_match");
        for (v, says) in [(json!({ "id": 16, "channel": 1, "on": true }), "id does not fit"), (json!({ "id": 1, "channel": 17, "on": true }), "channel does not fit"), (json!({ "id": 1, "channel": 1 }), "on has no value")] {
            assert!(encode(&wheels(), &v).unwrap_err().contains(says), "{v}");
        }
        let mut holes = wheels();
        holes["fields"][0]["digits"] = json!([0, -1, 2]);
        assert!(encode(&holes, &json!({ "id": 1, "channel": 1, "on": true })).unwrap_err().contains("no state"));
    }

    #[test]
    fn a_code_is_read_as_text() {
        let v = json!({ "address": "0F1F0F10", "data": "1F0F" });
        for open in [1, 2] {
            let mut fob = keyfob();
            fob["line"]["open"] = json!(open);
            let got = heard(&fob, &sent(&fob, v.clone()));
            assert_eq!((&got[0]["values"], &got[0]["count"]), (&v, &json!(4)));
        }
        // a wide pulse and then a narrow one is no digit, and neither is half a pair
        assert_eq!((text(&json!({}), &[false, false, true, false]), text(&json!({}), &[false; 3])), (None, None));
        for (address, says) in [(json!("0F1F0F1"), "does not fit"), (json!("0F1F0FX0"), "of 0, 1 and F"), (json!(7), "has no value")] {
            assert!(encode(&keyfob(), &json!({ "address": address, "data": "1F0F" })).unwrap_err().contains(says), "{address}");
        }
    }
}
