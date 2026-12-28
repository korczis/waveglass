//! One bit that makes the number of ones even, or odd.
use super::super::pair;
use serde_json::Value;

/// The bit that makes the ones of the bits `over` names, and itself, even in number, or with `odd` odd.
pub(super) fn of(c: &Value, row: &[bool]) -> Option<u64> {
    let [from, bits] = pair(&c["over"]).map(|x| x as usize);
    Some(row.get(from..from + bits)?.iter().fold(u64::from(c["odd"] == true), |n, b| n ^ u64::from(*b)))
}

#[cfg(test)]
mod tests {
    use super::super::super::bits::written;
    use super::*;
    use serde_json::json;

    #[test]
    fn the_ones_are_counted() {
        for v in 0..256u64 {
            let ones = u64::from(v.count_ones());
            assert_eq!(of(&json!({ "over": [0, 8] }), &written(v, 8)), Some(ones % 2));
            assert_eq!(of(&json!({ "over": [0, 8], "odd": true }), &written(v, 8)), Some((ones + 1) % 2));
        }
        assert_eq!(of(&json!({ "over": [1, 8] }), &written(0, 8)), None, "bits the row has not");
    }
}
