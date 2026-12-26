//! NRZ, which others call PCM: a bit is one cell, a one with the carrier on. Equal bits run together, so
//! only the length of a run says how many they are.
use super::cells::Symbols;

/// The cells of a zero and of a one.
pub(super) fn symbols() -> Symbols {
    Symbols { zero: vec![false], one: vec![true] }
}

#[cfg(test)]
mod tests {
    use super::super::super::samples::{heard, probe, sent};
    use super::*;
    use serde_json::json;

    #[test]
    fn a_bit_is_the_carrier() {
        assert_eq!((symbols().zero, symbols().one), (vec![false], vec![true]));
    }
    #[test]
    fn a_waveform_written_by_hand_is_read() {
        // sync 1010 1101, then 1100 0110 and its xor with ff: no encoder made these runs
        let mut r = probe();
        r["frame"] = json!({ "bits": 16, "repeats": 1, "after": [8, 0b1010_1101] });
        r["fields"] = json!([{ "name": "id", "bits": 8 }, { "bits": 8, "check": true }]);
        r["checks"] = json!([{ "kind": "xor", "width": 8, "xor": 255, "over": [0, 8] }]);
        // 1 0 1 0 11 0 1 11 | 000 11 0 | 00 111 00 1
        let runs = [1, 1, 1, 1, 2, 1, 3, 3, 2, 3, 3, 2, 1].map(|n| f64::from(n) * 100.0);
        assert_eq!((&heard(&r, &runs)[0]["raw"], &heard(&r, &runs)[0]["integrity"]), (&json!("c639"), &json!("passed")));
    }
    #[test]
    fn a_frame_that_ends_in_silence_keeps_its_zeros() {
        for moisture in 0..=100 {
            let v = json!({ "id": 0, "moisture": moisture });
            assert_eq!(heard(&probe(), &sent(&probe(), v.clone()))[0]["values"], v);
        }
    }
}
