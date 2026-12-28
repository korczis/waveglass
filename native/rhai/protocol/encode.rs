//! The burst a device of a record would send. It makes the tests and the simulated air; nothing here transmits.
use super::bits::hex;
use super::check::{carried, proof};
use super::coding::Coding;
use super::frame::Frame;
use super::{field, list, MAX_BITS};
use serde_json::{json, Value};

/// The runs a device of this record would send for these values: the decoder's exact inverse.
/// `rows` are the runs its rows start at, `row` how many runs a row is, `at` when each bit of the first
/// one starts and the last one ends.
pub fn encode(record: &Value, given: &Value) -> Result<Value, String> {
    let mut bits: Vec<bool> = Vec::new();
    let mut above: Vec<(usize, Vec<bool>)> = Vec::new(); // what stands elsewhere in the frame, and where
    for f in list(record, "fields") {
        let n = field::width(f);
        if n == 0 || bits.len() + n > MAX_BITS {
            return Err(format!("a frame has 1 to {MAX_BITS} bits"));
        }
        let made = field::bits(&record["line"], f, given)?;
        let (from, more) = field::above(f);
        above.push((from, made[..more].to_vec()));
        bits.extend(&made[more..]);
    }
    for (from, high) in above.iter().filter(|(_, high)| !high.is_empty()) {
        bits.get_mut(*from..*from + high.len()).ok_or("a field asks for bits the frame has not")?.copy_from_slice(high);
    }
    // a check may cover another that stands behind it, so they are made until none changes
    let places = carried(record);
    let mut before = Vec::new();
    for _ in 0..=places.len() {
        before.clone_from(&bits);
        for (at, c) in &places {
            let asked = proof(c, &bits).ok_or("the check covers bits the frame has not")?;
            bits.get_mut(*at..*at + asked.len()).ok_or("the check is wider than its place")?.copy_from_slice(&asked);
        }
    }
    if before != bits {
        return Err("the checks of the record cover each other".into());
    }
    let frame = Frame::of(record).ok_or("the record states no bits of a frame")?;
    let air = Coding::of(record).ok_or("the record names a coding that is none")?.air(&bits, &frame);
    Ok(json!({ "runs": air.runs, "raw": hex(&bits), "rows": air.rows, "row": air.row, "at": air.at }))
}

#[cfg(test)]
mod tests {
    use super::super::samples::{gapfob, meter, probe, remote, station};
    use super::*;

    #[test]
    fn a_record_that_is_none_is_refused() {
        let mut r = remote();
        r["line"]["code"] = json!("semaphore");
        assert!(encode(&r, &json!({ "id": 1 })).unwrap_err().contains("coding"));
        r["frame"] = json!({});
        assert!(encode(&r, &json!({ "id": 1 })).unwrap_err().contains("no bits"));
    }

    #[test]
    fn a_burst_says_where_its_bits_stand() {
        for (r, v, first, rows, row) in [
            (remote(), json!({ "id": 165 }), 1.0 + 31.0, vec![0, 18, 36, 54], 18),
            (gapfob(), json!({ "id": 163 }), 1.0, vec![0, 18, 36, 54], 18),
        ] {
            let (sent, unit) = (encode(&r, &v).unwrap(), 300.0);
            assert_eq!((&sent["rows"], &sent["row"], &sent["at"][0]), (&json!(rows), &json!(row), &json!(first * unit)));
            // eight bits of three units each, or of four
            assert_eq!(sent["at"][8], json!((first + if r["line"]["first"] == "gap" { 24.0 } else { 32.0 }) * unit), "{sent}");
        }
        let lone = encode(&station(), &json!({ "temperature": 0, "humidity": 0 })).unwrap();
        assert_eq!((&lone["at"][0], &lone["row"]), (&json!(9.0 * 1500.0), &json!(81)));
        let cells = encode(&meter(), &json!({ "id": 90, "temperature": 21.5 })).unwrap();
        assert_eq!((&cells["at"][0], &cells["at"][1], &cells["rows"]), (&json!(23.0 * 500.0), &json!(25.0 * 500.0), &json!([0])));
        let bits = encode(&probe(), &json!({ "id": 7, "moisture": 41 })).unwrap();
        assert_eq!((&bits["at"][0], &bits["at"][8]), (&json!(1600.0), &json!(2400.0)));
    }

    #[test]
    fn a_check_may_cover_one_behind_it_but_not_itself() {
        let mut r = remote();
        r["frame"]["bits"] = json!(17);
        r["fields"] = json!([{ "bits": 1, "check": true }, { "name": "id", "bits": 8 }, { "bits": 8, "check": true }]);
        r["checks"] = json!([{ "kind": "parity", "width": 1, "over": [1, 16] }, { "kind": "xor", "width": 8, "xor": 1, "over": [1, 8] }]);
        for id in 0..256 {
            let sent = encode(&r, &json!({ "id": id })).unwrap();
            let read = super::super::decode(std::slice::from_ref(&r), &json!({ "runs": sent["runs"] })).unwrap();
            assert_eq!(read[0]["values"]["id"], id);
        }
        r["checks"][0] = json!({ "kind": "parity", "width": 1, "odd": true, "over": [0, 9] });
        assert!(encode(&r, &json!({ "id": 0 })).unwrap_err().contains("cover each other"));
    }
}
