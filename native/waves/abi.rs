//! The page's door (src/entity.js): one call draws a wave and gives a block of 32-bit floats that stays
//! until the next call. Nine numbers first: samples to a unit of time, where the 99 % of the power
//! begin and end, the crest, what the trace is of, the time between two of its values, and how many pairs of samples,
//! pairs of points and values of the trace follow; the bins of the spectrum are the rest.
use crate::{draw, Wave, KINDS};
use std::cell::RefCell;

/// How many samples a page draws on the plane; an odd step meets every phase of a symbol.
const CLOUD: usize = 2048;

thread_local! { static ANSWER: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) }; }

/// The address of the block for the `kind`th of KINDS, or null where there is no such kind.
#[no_mangle]
pub extern "C" fn wg_wave(kind: u32, states: u32, index: f64, bt: f64, roll: f64, snr: f64) -> *const f32 {
    let Some((_, kind)) = KINDS.get(kind as usize) else { return std::ptr::null() };
    let d = draw(&Wave { kind: *kind, states: states as usize, index, bt, roll, snr });
    let cloud: Vec<(f64, f64)> = d.iq.iter().step_by(d.iq.len().div_ceil(CLOUD) | 1).copied().collect();
    let head = [d.rate, d.edges.0, d.edges.1, d.crest, f64::from(kind.carries() as u8), d.step as f64 / d.rate, cloud.len() as f64, d.points.len() as f64, d.trace.len() as f64];
    let pairs = cloud.iter().chain(&d.points).flat_map(|z| [z.0, z.1]);
    ANSWER.with_borrow_mut(|a| {
        *a = head.into_iter().chain(pairs).chain(d.trace.iter().copied()).chain(d.spectrum.iter().copied()).map(|v| v as f32).collect();
        a.as_ptr()
    })
}

/// How many floats the last block has.
#[no_mangle]
pub extern "C" fn wg_wave_len() -> usize { ANSWER.with_borrow(Vec::len) }

// Here and not in tests/: a function of the C ABI has one name in every test program, and only the
// library's own reading then counts its lines (scripts/rust-coverage.sh).
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_reads_one_block() {
        assert!(wg_wave(99, 2, 0.0, 0.0, 0.0, 0.0).is_null());
        for (i, (name, kind)) in KINDS.iter().enumerate() {
            let at = wg_wave(i as u32, 4, 0.5, 0.3, 0.35, 30.0);
            // SAFETY: the block is ours until the next call, and wg_wave_len is its length
            let block = unsafe { std::slice::from_raw_parts(at, wg_wave_len()) };
            let d = draw(&Wave { kind: *kind, states: 4, index: 0.5, bt: 0.3, roll: 0.35, snr: 30.0 });
            assert_eq!(block[4], kind.carries() as u8 as f32, "{name}");
            assert_eq!((block[0], block[1], block[2], block[3]), (d.rate as f32, d.edges.0 as f32, d.edges.1 as f32, d.crest as f32), "{name}");
            let (cloud, points, trace) = (block[6] as usize, block[7] as usize, block[8] as usize);
            assert!(cloud > 0 && cloud <= CLOUD, "{name}: {cloud}");
            assert_eq!((points, trace), (d.points.len(), d.trace.len()), "{name}");
            assert_eq!(block.len(), 9 + 2 * (cloud + points) + trace + d.spectrum.len(), "{name}");
        }
    }
}
