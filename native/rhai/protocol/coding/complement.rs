//! Every bit is sent and then its complement, each as a symbol of `pairs.rs`: a zero is the symbol of a zero
//! and that of a one, a one the other way about. Two equal symbols are no bit, so a row with a wrong symbol
//! is no row. The proof that bits and symbols are each other's inverse is proofs/Waveglass/Complement.lean.
use super::{pairs, Air};

/// The symbols of these bits: each bit, then its complement.
fn doubled(bits: &[bool]) -> Vec<bool> {
    bits.iter().flat_map(|b| [*b, !*b]).collect()
}
/// The bits of these symbols, or none where two that belong together are equal or one stands alone.
fn halved(symbols: &[bool]) -> Option<Vec<bool>> {
    symbols.chunks(2).map(|s| (s.len() == 2 && s[0] != s[1]).then(|| s[0])).collect()
}

/// The rows of a burst that have `bits` bits.
pub(super) fn rows(line: &pairs::Line, runs: &[f64], bits: usize) -> Vec<Vec<bool>> {
    line.rows(runs, 2 * bits, None, 0).iter().filter_map(|row| halved(row)).collect()
}
/// The burst these bits are on the air, the inverse of `rows`.
pub(super) fn air(line: &pairs::Line, bits: &[bool], repeats: u64) -> Air {
    let air = line.air(&doubled(bits), 0, repeats);
    Air { at: air.at.iter().step_by(2).copied().collect(), ..air }
}

#[cfg(test)]
mod tests {
    use super::super::super::bits::written;
    use super::super::super::encode;
    use super::super::super::samples::{heard, sent, switch};
    use super::*;
    use serde_json::json;

    #[test]
    fn a_bit_is_itself_and_its_complement() {
        assert_eq!(doubled(&[false, true]), [false, true, true, false]);
        for v in 0..256 {
            assert_eq!(halved(&doubled(&written(v, 8))), Some(written(v, 8)));
        }
        for none in [&[true, true][..], &[false, false], &[true, false, true]] {
            assert_eq!(halved(none), None, "{none:?}");
        }
    }
    #[test]
    fn a_waveform_written_by_hand_is_read() {
        // the mark, then 1010 0101: a one is a long gap and a short one, a zero a short gap and a long one
        let (one, zero) = ([250.0, 1250.0, 250.0, 250.0], [250.0, 250.0, 250.0, 1250.0]);
        let row = [&[250.0, 2500.0][..], &one, &zero, &one, &zero, &zero, &one, &zero, &one].concat();
        let burst = [&row[..], &[250.0, 9900.0], &row, &[250.0, 9900.0], &row, &[250.0]].concat();
        let got = &heard(&switch(), &burst)[0];
        assert_eq!((&got["raw"], &got["count"]), (&json!("a5"), &json!(3)));
    }
    #[test]
    fn a_wrong_symbol_breaks_its_row_and_no_other() {
        let runs = sent(&switch(), json!({ "id": 165 }));
        assert_eq!(heard(&switch(), &runs)[0]["count"], 4);
        for symbol in 0..16 {
            let mut hurt = runs.clone();
            let gap = 2 * (1 + symbol) + 1;
            hurt[gap] = 1500.0 - hurt[gap];
            assert_eq!(heard(&switch(), &hurt)[0]["count"], 3, "symbol {symbol}");
        }
    }
    #[test]
    fn a_burst_says_where_its_bits_stand() {
        let burst = encode(&switch(), &json!({ "id": 165 })).unwrap();
        assert_eq!((&burst["rows"], &burst["row"]), (&json!([0, 34, 68, 102]), &json!(34)));
        let at: Vec<f64> = (0..=8).map(|i| 2750.0 + 2000.0 * f64::from(i)).collect();
        assert_eq!(burst["at"], json!(at));
    }
}
