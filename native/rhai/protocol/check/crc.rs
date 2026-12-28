//! The remainder of a division: a cyclic redundancy check of any width a record states, by the parameters
//! the catalogues of CRCs publish: width, polynomial, start, reflection and a last exclusive or.
use super::super::pair;
use serde_json::Value;

/// A cyclic redundancy check, bit by bit from the highest: the remainder of
/// the bits `over` names, and `pad` zeros after them, by the polynomial `poly` from
/// `init`. With `fold` it is of the exclusive or of those bits, `fold` at a time. With `reflect` each byte
/// is taken from its lowest bit, and the remainder is turned about.
pub(super) fn of(c: &Value, row: &[bool]) -> Option<u64> {
    let (wide, poly) = (c["width"].as_u64()?, c["poly"].as_u64()?);
    let [from, bits] = pair(&c["over"]).map(|x| x as usize);
    let (top, all) = (1u64 << (wide - 1), (1u64 << wide) - 1);
    let zeros = std::iter::repeat(&false).take(c["pad"].as_u64().unwrap_or(0) as usize);
    let covered = row.get(from..from + bits)?;
    let folded: Vec<bool>;
    let covered = match c["fold"].as_u64() {
        Some(n) if n > 0 => {
            let n = n as usize;
            folded = (0..n).map(|i| covered.iter().skip(i).step_by(n).fold(false, |x, b| x ^ *b)).collect();
            &folded[..]
        }
        _ => covered,
    };
    let turned: Vec<bool>;
    let covered = if c["reflect"] == true {
        turned = covered.chunks(8).flat_map(|byte| byte.iter().rev()).copied().collect();
        &turned[..]
    } else {
        covered
    };
    let left = covered.iter().chain(zeros).fold(c["init"].as_u64().unwrap_or(0), |left, b| {
        let out = (left & top != 0) != *b;
        (left << 1 & all) ^ if out { poly } else { 0 }
    });
    let left = if c["reflect"] == true { left.reverse_bits() >> (64 - wide) } else { left };
    Some(left ^ c["xor"].as_u64().unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_remainder_is_the_published_one() {
        // the check values the catalogues of CRCs give for "123456789"
        let bits: Vec<bool> = b"123456789".iter().flat_map(|c| (0..8).rev().map(move |i| c >> i & 1 == 1)).collect();
        for (width, poly, init, xor, is) in [(8, 0x07, 0, 0, 0xf4), (8, 0x31, 0, 0, 0xa2), (16, 0x1021, 0xffff, 0, 0x29b1), (16, 0x1021, 0xffff, 0xffff, 0xd64e)] {
            assert_eq!(of(&json!({ "width": width, "poly": poly, "init": init, "xor": xor, "over": [0, 72] }), &bits), Some(is), "{width} {poly:x}");
        }
        // the reflected ones: MAXIM-DOW, ARC, MODBUS, KERMIT and the X-25 of HDLC
        for (width, poly, init, xor, is) in [(8, 0x31, 0, 0, 0xa1), (16, 0x8005, 0, 0, 0xbb3d), (16, 0x8005, 0xffff, 0, 0x4b37), (16, 0x1021, 0, 0, 0x2189), (16, 0x1021, 0xffff, 0xffff, 0x906e)] {
            let c = json!({ "width": width, "poly": poly, "init": init, "xor": xor, "reflect": true, "over": [0, 72] });
            assert_eq!(of(&c, &bits), Some(is), "{width} {poly:x} reflected");
        }
        assert_eq!(of(&json!({ "width": 8, "poly": 7, "over": [0, 80] }), &bits), None, "bits the row has not");
        // the exclusive or of 1 to 9 as characters is 31, and what is folded is the remainder of that one byte
        let one = [false, false, true, true, false, false, false, true];
        let c = |over: usize| json!({ "width": 8, "poly": 0x31, "init": 0x53, "fold": 8, "over": [0, over] });
        assert_eq!(of(&c(72), &bits), of(&c(8), &one));
        assert_ne!(of(&c(72), &bits), of(&c(64), &bits));
    }
}
