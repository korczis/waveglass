//! The sum of a row's bytes or digits.
use super::super::bits::{ordered, read};
use super::super::pair;
use serde_json::Value;

/// The sum of the bits `over` names, `unit` of them at a time, and `add`: what the frame carries, or with
/// `minus` what brings it to nothing. `pad` zeros stand after the bits, where the last unit is not whole. With `wrap`
/// what runs over is added at the low end again, so the sum is what is left by all ones and never all ones itself.
pub(super) fn of(c: &Value, row: &[bool]) -> Option<u64> {
    let [from, bits] = pair(&c["over"]).map(|x| x as usize);
    let unit = c["unit"].as_u64()? as usize;
    let zeros = std::iter::repeat(&false).take(c["pad"].as_u64().unwrap_or(0) as usize);
    let covered: Vec<bool> = row.get(from..from + bits)?.iter().chain(zeros).copied().collect();
    let total = covered.chunks(unit).fold(c["add"].as_u64().unwrap_or(0), |n, u| n + read(&ordered(c, u)));
    let all = (1u64 << c["width"].as_u64()?) - 1;
    if c["wrap"] == true {
        return Some(total % all);
    }
    Some(if c["minus"] == true { total.wrapping_neg() } else { total } & all)
}

#[cfg(test)]
mod tests {
    use super::super::super::bits::written;
    use super::*;
    use serde_json::json;

    #[test]
    fn a_sum_is_added_by_hand() {
        let row = written(0x12_34_f0, 24);
        for (c, is) in [
            (json!({ "width": 8, "unit": 8 }), 0x36),         // 12 + 34 + f0 = 136
            (json!({ "width": 8, "unit": 4 }), 0x19),         // 1 + 2 + 3 + 4 + f + 0
            (json!({ "width": 4, "unit": 4 }), 0x9),
            (json!({ "width": 8, "unit": 8, "add": 1 }), 0x37),
            (json!({ "width": 8, "unit": 8, "minus": true }), 0xca), // brings 36 to nothing
            (json!({ "width": 8, "unit": 8, "lsb": true }), 0x83), // 48 + 2c + 0f
            (json!({ "width": 8, "unit": 8, "wrap": true }), 0x37),  // 136 is 36 and the 1 that ran over
            (json!({ "width": 8, "unit": 8, "wrap": true, "add": 0xc8 }), 0), // 1fe is twice ff
        ] {
            let mut c = c;
            c["over"] = json!([0, 24]);
            assert_eq!(of(&c, &row), Some(is), "{c}");
        }
        assert_eq!(of(&json!({ "width": 8, "unit": 8, "over": [0, 32] }), &row), None, "bits the row has not");
        // seven bits and a zero are two digits: 0001 001(0)
        assert_eq!(of(&json!({ "width": 6, "unit": 4, "pad": 1, "over": [0, 7] }), &row), Some(3));
    }
}
