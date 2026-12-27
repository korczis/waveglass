//! Whether a source gives samples faster than there can be any. A radio at a rate gives so many a second and
//! no more; one that gives more gives old ones again.
use std::time::Duration;

/// How far ahead of the clock a source may be, in nanoseconds, and in samples, whichever lasts longer: after a
/// stall a driver gives all it held at once, and SoapyHackRF holds 15 buffers of 131072 samples whatever the rate.
const MOST: u64 = 2_000_000_000;
const HELD: u64 = 1 << 22;
/// A radio's own clock may be faster than ours, by a fiftieth and not more.
const FASTER: u64 = 50;

/// How far ahead of the clock the samples are, in nanoseconds; a pause is not saved up.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Pace(u64);

impl Pace {
    /// Takes `count` samples at `rate` that came `after` the ones before; true once no radio gives so many.
    pub fn races(&mut self, count: usize, rate: u32, after: Duration) -> bool {
        let rate = u64::from(rate.max(1));
        let most = MOST.max(HELD * 1_000_000_000 / rate);
        let lasts = (count as u128 * 1_000_000_000 / u128::from(rate)).min(u128::from(most) * 2) as u64;
        let gone = after.as_nanos().min(u128::from(u64::MAX / 2)) as u64;
        self.0 = (self.0.min(most * 2) + lasts).saturating_sub(gone + gone / FASTER);
        self.0 > most
    }
}
