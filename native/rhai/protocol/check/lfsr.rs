//! A digest by a shift register: each bit of the row has a key of its own, the next key is the last one
//! shifted, and the digest is the exclusive or of the keys whose bits are ones.
use super::super::pair;
use serde_json::Value;

/// The digest of the bits `over` names. The first key is `key`; each next one is it shifted down by one,
/// with `gen` over it when the bit that fell out was a one. With `last` the row is taken from its end.
pub(super) fn of(c: &Value, row: &[bool]) -> Option<u64> {
    let [from, bits] = pair(&c["over"]).map(|x| x as usize);
    let (gen, mut key) = (c["gen"].as_u64()?, c["key"].as_u64()?);
    let row = row.get(from..from + bits)?;
    let mut digest = c["xor"].as_u64().unwrap_or(0);
    let mut take = |b: &bool| {
        digest ^= if *b { key } else { 0 };
        key = key >> 1 ^ if key & 1 == 1 { gen } else { 0 };
    };
    if c["last"] == true { row.iter().rev().for_each(&mut take) } else { row.iter().for_each(&mut take) }
    Some(digest)
}

#[cfg(test)]
mod tests {
    use super::super::super::bits::written;
    use super::*;
    use serde_json::json;

    #[test]
    fn the_keys_are_made_by_hand() {
        // 0x98 is the generator, 0xf1 the first key: f1, e0 (78 ^ 98), 70, 38
        let c = |more: &str| json!({ "width": 8, "gen": 0x98, "key": 0xf1, "over": [0, 4], "last": more == "last" });
        for (bits, first, last) in [(0b1000, 0xf1, 0x38), (0b0100, 0xe0, 0x70), (0b0010, 0x70, 0xe0), (0b0001, 0x38, 0xf1), (0b1100, 0x11, 0x48), (0, 0, 0)] {
            assert_eq!((of(&c(""), &written(bits, 4)), of(&c("last"), &written(bits, 4))), (Some(first), Some(last)), "{bits:04b}");
        }
        assert_eq!(of(&c(""), &[true; 3]), None, "bits the row has not");
        assert_eq!(of(&json!({ "over": [0, 4] }), &[true; 4]), None, "no key");
    }
    #[test]
    fn one_wrong_bit_and_two_neighbours_are_found() {
        let c = json!({ "gen": 0x98, "key": 0xf1, "over": [0, 64] });
        let row = written(0x0123_4567_89ab_cdef, 64);
        for i in 0..64 {
            for wide in 1..=2.min(64 - i) {
                let mut hurt = row.clone();
                hurt[i..i + wide].iter_mut().for_each(|b| *b = !*b);
                assert_ne!(of(&c, &hurt), of(&c, &row), "{wide} from bit {i}");
            }
        }
    }
}
