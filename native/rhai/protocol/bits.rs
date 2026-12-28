//! Bits, the numbers they are and the order they are written in.
use serde_json::Value;

/// The number bits are, the highest first.
pub(super) fn read(bits: &[bool]) -> u64 {
    bits.iter().fold(0, |n, b| n << 1 | u64::from(*b))
}
/// Bits as hexadecimal digits, four a digit.
pub(super) fn hex(bits: &[bool]) -> String {
    bits.chunks(4).map(|c| char::from_digit(read(c) as u32, 16).unwrap_or('?')).collect()
}
/// The lowest `n` bits of a number, the highest first: the inverse of `read`.
pub(super) fn written(value: u64, n: usize) -> Vec<bool> {
    (0..n).rev().map(|i| value >> i & 1 == 1).collect()
}
/// The bits of a field in the order its number is written in: some makers send the lowest bit first, some
/// the lowest byte. The same step taken twice changes nothing (`little` in whole
/// bytes, which the build asks of a record), so an encoder takes it too.
pub(super) fn ordered(f: &Value, bits: &[bool]) -> Vec<bool> {
    match () {
        () if f["lsb"] == true => bits.iter().rev().copied().collect(),
        () if f["little"] == true => bits.rchunks(8).flatten().copied().collect(),
        () => bits.to_vec(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_number_written_is_the_number_read() {
        for n in 1..=12 {
            for v in 0..1u64 << n {
                assert_eq!(read(&written(v, n)), v);
            }
        }
        assert_eq!(read(&written(u64::MAX, 64)), u64::MAX);
        assert_eq!(hex(&written(0xa5f, 12)), "a5f");
    }
    #[test]
    fn an_order_taken_twice_changes_nothing() {
        let bits = written(0x1234_5678, 32);
        for f in [json!({}), json!({ "lsb": true }), json!({ "little": true })] {
            assert_eq!(ordered(&f, &ordered(&f, &bits)), bits, "{f}");
        }
    }
}
