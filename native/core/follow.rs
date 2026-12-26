//! From one transmission to the next, through a whole band. The radio sees its window at once, so
//! it never waits on an empty channel: it goes to who transmits, stays while they do, waits a moment
//! for the answer and moves on; from one that never stops it moves after the band's stay. A band
//! wider than the window is walked window by window. A tune by anybody else ends it.
use std::collections::BTreeSet;

use crate::plan::{Plan, Sight, Step, Want};

/// After the last word, for the reply.
pub const HANG_MS: i64 = 2_500;
/// In a new window, before it counts as empty.
pub const LOOK_MS: i64 = 3_000;

/// A band to follow the transmissions of, in Hz.
#[derive(Clone, Debug)]
pub struct Band {
    /// Its lowest and highest frequency; None for one that is all in any window.
    pub edges: Option<(i64, i64)>,
    /// How wide a channel is.
    pub width: i64,
    /// How far apart the channels stand.
    pub step: i64,
    /// How long one that never stops is listened to, ms.
    pub stay: i64,
}
impl Band {
    /// The same transmission: within three quarters of a channel.
    fn near(&self, a: i64, b: i64) -> bool {
        4 * (a - b).abs() < 3 * self.width.max(self.step)
    }
    /// The windows that cover it, lowest first: the centre, and where its part begins. None when
    /// it fits in one. The edge of a part stays in `reach` of its centre, which is rounded to a kHz
    /// (proofs/Waveglass/Plan.lean).
    pub fn windows(&self, reach: i64) -> Vec<(i64, i64)> {
        let Some((low, high)) = self.edges else { return Vec::new() };
        let (low, wide) = (low as f64, (high - low) as f64);
        let count = (wide / (2 * reach - 1000) as f64).ceil();
        if count < 2.0 {
            return Vec::new();
        }
        let part = wide / count;
        let near = |x: f64| (x + 0.5).floor() as i64;
        (0..count as i64).map(|i| (near((low + part * (i as f64 + 0.5)) / 1e3) * 1000, near(low + part * i as f64))).collect()
    }
}

/// The plan that goes from one transmission to the next.
pub struct Follow {
    band: Band,
    on: bool,
    /// Where it put the dial.
    target: Option<i64>,
    /// The next one lies above this.
    past: i64,
    since: i64,
    quiet: Option<i64>,
    looking: bool,
    skipped: BTreeSet<i64>,
}
impl Follow {
    /// Begins with the lowest transmission of `band`.
    pub fn new(band: Band) -> Self {
        Self { band, on: true, target: None, past: 0, since: 0, quiet: None, looking: false, skipped: BTreeSet::new() }
    }
    /// Whether it still follows: false once anybody else has moved the dial.
    pub fn on(&self) -> bool {
        self.on
    }
    /// The transmission it is on; None while it looks for one.
    pub fn target(&self) -> Option<i64> {
        self.target.filter(|_| self.on && !self.looking)
    }
    /// Never this one again.
    pub fn skip(&mut self) {
        self.skipped.extend(self.target());
    }
    /// Who transmits, lowest first, without those skipped.
    fn heard(&self, s: &Sight) -> Vec<i64> {
        let beside = s.live.iter().filter(|hz| !s.planned.iter().any(|p| self.band.near(*p, **hz)));
        let mut out: Vec<i64> = s.planned.iter().chain(beside).copied()
            .filter(|hz| !self.skipped.iter().any(|x| self.band.near(*x, *hz))).collect();
        out.sort_unstable();
        out
    }
    fn go(&mut self, listen: i64, freq: Option<i64>, now: i64) -> Want {
        (self.target, self.past, self.since, self.quiet, self.looking) = (Some(listen), listen, now, None, freq.is_some());
        Want::Go(Step { freq, listen: Some(listen) })
    }
    /// Whether it is done where it is.
    fn done(&mut self, s: &Sight, open: &[i64]) -> bool {
        let Some(target) = self.target else { return true };
        if self.looking {
            let shown = open.iter().any(|hz| 2 * (hz - s.freq) > -s.rate);
            return s.settled && (shown || s.now - self.since >= LOOK_MS);
        }
        if open.iter().any(|hz| self.band.near(*hz, target)) {
            self.quiet = None;
            return s.now - self.since >= self.band.stay;
        }
        s.now - *self.quiet.get_or_insert(s.now) >= HANG_MS || self.skipped.contains(&target)
    }
}
impl Plan for Follow {
    fn next(&mut self, s: &Sight) -> Want {
        self.on &= self.target.is_none_or(|t| t == s.dial);
        if !self.on {
            return Want::Free;
        }
        let open = self.heard(s);
        if !self.done(s, &open) {
            return Want::Stay;
        }
        let other = |hz: i64| self.target.is_none_or(|t| !self.band.near(hz, t));
        if let Some(&hz) = open.iter().find(|hz| **hz > self.past && (self.looking || other(**hz))) {
            return self.go(hz, None, s.now);
        }
        let windows = self.band.windows(s.reach);
        if let Some(&(freq, from)) = windows.iter().find(|w| w.1 > self.past + 1).or(windows.first()) {
            let go = self.go(from, Some(freq), s.now);
            self.past = from - 1; // one that stands on the edge is still to come
            return go;
        }
        let round = open.iter().copied().find(|hz| other(*hz));
        round.map_or(Want::Stay, |hz| self.go(hz, None, s.now))
    }
}
