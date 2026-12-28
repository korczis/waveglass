//! Which samples of a radio that was just told another frequency are surely of that frequency.
use crate::pace::HELD;

/// Counted in samples, not in time: a reader that was held up has old ones before it, however late it reads them.
/// It begins when nothing a driver gave without waiting is left. What came before the setting is then in the buffer
/// that was being filled, or in more of them that nobody handed on yet: those show by coming faster than a radio
/// makes samples (proofs/Waveglass/Settle.lean).
///
/// ```
/// use spectrum_core::settle::Settle;
/// // a buffer of 100, then 120 ms at 1000 samples a second
/// let mut s = Settle::new(1_000, 120_000_000, 100);
/// assert_eq!((s.passes(200, 200_000_000), s.passes(100, 300_000_000)), (200, 20));
/// ```
#[derive(Clone, Copy, Debug)]
pub struct Settle {
    rate: u32,
    /// Samples of a radio that is not there yet.
    settles: u64,
    /// The most that may have been made before the setting, and how many came.
    old: u64,
    got: u64,
}

impl Settle {
    /// At `rate`, for a radio that settles for `nanos` and a driver that fills buffers of `buffer` samples.
    pub fn new(rate: u32, nanos: u64, buffer: u64) -> Self {
        Self { rate, settles: made(rate, nanos), old: buffer.min(HELD), got: 0 }
    }
    /// How many of the next `count` samples are passed over, which came `after` nanoseconds after it began. Once it is
    /// fewer than all, it is over.
    pub fn passes(&mut self, count: usize, after: u64) -> usize {
        let before = self.got;
        self.got = self.got.saturating_add(count as u64);
        self.old = self.old.max(self.got.saturating_sub(made(self.rate, after)).min(HELD));
        (self.old + self.settles).saturating_sub(before).min(count as u64) as usize
    }
}
/// The samples of `nanos` at `rate`.
fn made(rate: u32, nanos: u64) -> u64 {
    (u128::from(nanos) * u128::from(rate) / 1_000_000_000).min(u128::from(u64::MAX / 2)) as u64
}
