//! The exclusive or of a row's bytes or digits, which others call a longitudinal check.
use super::super::bits::read;
use super::super::pair;
use serde_json::Value;

/// The exclusive or of the bits `over` names, `width` of them at a time, and of `xor`.
pub(super) fn of(c: &Value, row: &[bool]) -> Option<u64> {
    let [from, bits] = pair(&c["over"]).map(|x| x as usize);
    let wide = (c["width"].as_u64()? as usize).max(1);
    Some(row.get(from..from + bits)?.chunks(wide).fold(c["xor"].as_u64().unwrap_or(0), |n, u| n ^ read(u)))
}

#[cfg(test)]
mod tests {
    use super::super::super::bits::written;
    use super::*;
    use serde_json::json;

    #[test]
    fn it_is_made_by_hand() {
        let row = written(0x12_34_f0, 24);
        for (c, is) in [(json!({ "width": 8 }), 0xd6), (json!({ "width": 4 }), 0xb), (json!({ "width": 8, "xor": 255 }), 0x29)] {
            let mut c = c;
            c["over"] = json!([0, 24]);
            assert_eq!(of(&c, &row), Some(is), "{c}");
        }
        assert_eq!(of(&json!({ "width": 8, "over": [8, 24] }), &row), None, "bits the row has not");
    }
}
