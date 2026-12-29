//! RDS as a transmitter sends it (EN 62106), written apart from algoglyph's decoder so that the two
//! check each other: groups of four 26-bit blocks, each 16 data bits and a check word with an offset.
use serde_json::Value;

/// The generator polynomial of the check word.
const POLY: u32 = 0x5B9;
/// Of the blocks A, B, C and D.
pub const OFFSETS: [u32; 4] = [0x0FC, 0x198, 0x168, 0x1B4];

/// The remainder of a 26-bit word divided by the generator (proofs/Waveglass/Rds.lean).
pub fn remainder(word: u32) -> u32 {
    (10..26).rev().fold(word, |w, i| if w >> i & 1 == 1 { w ^ POLY << (i - 10) } else { w }) & 0x3FF
}

/// A block on the air: its data, then the check word that leaves `offset` as the remainder.
pub fn block(data: u16, offset: u32) -> u32 {
    let word = u32::from(data) << 10;
    word | (remainder(word) ^ offset)
}

/// `text` as `len` bytes of ASCII, spaces behind it.
fn padded(text: &str, len: usize) -> Vec<u8> {
    let mut out: Vec<u8> = text.bytes().filter(u8::is_ascii).take(len).collect();
    out.resize(len, b' ');
    out
}

/// Groups 0A (the name in four segments) between groups 2A (the text to its carriage return), as
/// stations interleave them; without a text, the name alone. None for a `pi` that is no hex number.
pub fn groups(cfg: &Value) -> Option<Vec<[u16; 4]>> {
    let pi = u16::from_str_radix(cfg["pi"].as_str()?, 16).ok()?;
    let pty = (cfg["pty"].as_u64().unwrap_or(0) as u16 & 31) << 5;
    let pair = |b: &[u8]| u16::from(b[0]) << 8 | u16::from(b[1]);
    let ps = padded(cfg["ps"].as_str()?, 8);
    let name: Vec<[u16; 4]> = (0..4).map(|s| [pi, pty | 1 << 3 | s as u16, 0xE0CD, pair(&ps[2 * s..])]).collect();
    let said = cfg["rt"].as_str().unwrap_or("");
    let full = said.len().min(63);
    let mut rt = padded(said, full);
    rt.push(b'\r');
    rt.resize(rt.len().next_multiple_of(4), b' ');
    let text: Vec<[u16; 4]> = rt.chunks(4).enumerate().map(|(s, c)| [pi, 2 << 12 | pty | s as u16, pair(c), pair(&c[2..])]).collect();
    Some((0..text.len().max(4)).flat_map(|i| [name[i % 4], text[i % text.len()]]).collect())
}

/// The differentially coded levels, twice round: after two rounds the level is where it began, so
/// the sequence repeats without a step.
pub fn levels(cfg: &Value) -> Option<Vec<f32>> {
    let bits: Vec<bool> = groups(cfg)?.iter()
        .flat_map(|g| g.iter().zip(OFFSETS).map(|(&d, o)| block(d, o)).collect::<Vec<_>>())
        .flat_map(|b| (0..26).rev().map(move |i| b >> i & 1 == 1))
        .collect();
    let mut level = false;
    Some(bits.iter().chain(&bits).map(|bit| { level ^= bit; if level { 1.0 } else { -1.0 } }).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_block_leaves_its_offset() {
        for data in [0, 1, 0x1234, 0xFFFF] {
            for offset in OFFSETS {
                assert_eq!(remainder(block(data, offset)), offset);
            }
        }
    }
    #[test]
    fn the_name_comes_between_the_text() {
        let g = groups(&json!({"pi": "C0DE", "pty": 10, "ps": "SIM FM 3", "rt": "RDS by algoglyph"})).unwrap();
        assert_eq!(g.len(), 10); // 17 bytes with the carriage return: five segments
        assert_eq!(g.iter().step_by(2).map(|g| g[1] & 3).collect::<Vec<_>>(), [0, 1, 2, 3, 0]);
        assert!(g.iter().skip(1).step_by(2).all(|g| g[1] >> 12 == 2));
        assert_eq!((g[0][0], g[0][1] >> 5 & 31, g[0][3]), (0xC0DE, 10, u16::from_be_bytes(*b"SI")));
    }
    #[test]
    fn levels_repeat_without_a_step() {
        let l = levels(&json!({"pi": "1", "ps": "X"})).unwrap();
        assert_eq!(l.len(), 2 * 8 * 104);
        let first = groups(&json!({"pi": "1", "ps": "X"})).unwrap()[0][0] >> 15 == 1;
        assert_eq!(l[0] != l[l.len() - 1], first);
        assert_eq!(l.iter().filter(|x| x.abs() == 1.0).count(), l.len());
    }
    #[test]
    fn a_station_without_an_identity_sends_none() {
        assert!(levels(&json!({"pi": "xyz", "ps": "X"})).is_none());
        assert!(groups(&json!({"pi": "1"})).is_none());
        assert!(groups(&json!({})).is_none());
    }
}
