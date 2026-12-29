//! How many channels a raster has: the count behind a script's `channels`.

/// Of a step: what sums of steps in floating point may fall short of the upper edge.
const EDGE: f64 = 1e-6;

/// The channels from `from` up to `to`, one every `step`; where that is more than `most`, the number
/// that was asked for as the error. It is judged before it is cast: a cast stops at the widest whole
/// number there is, and one more of those is no channel at all (proofs/Waveglass/RasterCount.lean).
pub fn count(from: f64, to: f64, step: f64, most: usize) -> Result<usize, f64> {
    let asked = ((to - from) / step + EDGE).floor() + 1.0;
    if asked <= most as f64 { Ok(asked as usize) } else { Err(asked) }
}
