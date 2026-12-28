//! Manchester: a bit is two cells, and the carrier changes between them. Which change is a one differs
//! by maker: a pulse and then a gap, or with `line.first` "gap" the other way about.
use super::cells::Symbols;
use serde_json::Value;

/// The cells of a zero and of a one.
pub(super) fn symbols(record: &Value) -> Symbols {
    let one = record["line"]["first"].as_str() != Some("gap");
    Symbols { zero: vec![!one, one], one: vec![one, !one] }
}

#[cfg(test)]
mod tests {
    use super::super::super::samples::{heard, meter, sent};
    use super::*;
    use serde_json::json;

    #[test]
    fn the_carrier_changes_in_the_middle_of_a_bit() {
        for (first, zero, one) in [("pulse", [false, true], [true, false]), ("gap", [true, false], [false, true])] {
            let s = symbols(&json!({ "line": { "first": first } }));
            assert_eq!((s.zero, s.one), (zero.to_vec(), one.to_vec()), "{first}");
        }
    }
    #[test]
    fn a_waveform_written_by_hand_is_read() {
        // sync 0101, then 1100 1010: no encoder made these runs. A one is pulse, gap; the zero that opens
        // the sync hides its gap in the silence before the burst
        let runs = [1000.0, 1000.0, 1000.0, 500.0, 500.0, 1000.0, 500.0, 500.0, 1000.0, 1000.0, 1000.0, 1000.0, 500.0];
        let mut r = meter();
        r["frame"] = json!({ "bits": 8, "repeats": 1, "after": [4, 0b0101] });
        r["fields"] = json!([{ "name": "id", "bits": 8 }]);
        r["checks"] = json!([]);
        // 0 1 0 1 | 1 1 0 0 1 0 1 0 as cells: 01 10 01 10 | 10 10 01 01 10 01 10 01
        let cells = "011001101010010110011001";
        let mut by_hand: Vec<f64> = Vec::new();
        for (i, c) in cells.trim_start_matches('0').chars().enumerate() {
            match by_hand.last_mut() {
                Some(last) if i > 0 && cells.trim_start_matches('0').as_bytes()[i - 1] == c as u8 => *last += 500.0,
                _ => by_hand.push(500.0),
            }
        }
        assert_eq!(heard(&r, &by_hand)[0]["raw"], "ca");
        assert_eq!(heard(&r, &runs), json!([]), "a half bit out of step is no reading");
    }
    #[test]
    fn a_frame_is_read_back_whichever_change_is_a_one() {
        for first in ["pulse", "gap"] {
            let mut r = meter();
            r["line"]["first"] = json!(first);
            for id in 0..256 {
                let v = json!({ "id": id, "temperature": -3.5 });
                assert_eq!(heard(&r, &sent(&r, v.clone()))[0]["values"], v, "{first}");
            }
        }
    }
}
