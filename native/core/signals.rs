//! From looks to things: a signal that comes, stays, goes and comes back is one signal with a
//! history. What was not looked at cannot end one: that becomes unknown, not gone.

/// How far over the noise a signal opens, and under what it no longer counts as there, dB.
pub const OPENS_DB: f32 = 10.0;
pub const CLOSES_DB: f32 = 7.0;
/// Looks at its frequency without it, one after another, before it is gone.
pub const MISSES: u32 = 3;
/// Not looked at for this long, nobody knows.
pub const STALE_MS: i64 = 60_000;
/// The most kept: past it the one gone longest is forgotten.
pub const KEPT: usize = 4_096;

/// Something that stood out in a look.
#[derive(Clone, Debug, PartialEq)]
pub struct Hit {
    pub hz: i64,
    /// Its level, dBFS, and that over the noise.
    pub db: f32,
    pub snr: f32,
    /// What a decoder calls it. Anybody can transmit a name.
    pub name: Option<String>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    Active,
    Gone,
    /// It was there, and nobody has looked since.
    Unknown,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Signal {
    pub id: u64,
    pub hz: i64,
    pub name: Option<String>,
    /// Its level when last heard, and the most it stood over the noise.
    pub db: f32,
    pub best: f32,
    pub first: i64,
    pub last: i64,
    /// When it was found gone.
    pub ended: Option<i64>,
    /// Looks at its frequency since it was found, and those that heard it.
    pub visits: u32,
    pub hits: u32,
    /// The last look at its frequency, and the looks without it since it was heard.
    pub looked: i64,
    pub misses: u32,
}
impl Signal {
    pub fn state(&self, now: i64) -> State {
        match self.ended {
            Some(_) => State::Gone,
            None if now - self.looked > STALE_MS => State::Unknown,
            None => State::Active,
        }
    }
}

/// How many looks in a row have missed it, and whether that makes it gone
/// (proofs/Waveglass/Signals.lean).
pub fn missed(misses: u32, heard: bool) -> (u32, bool) {
    let n = if heard { 0 } else { misses.saturating_add(1) };
    (n, n >= MISSES)
}

#[derive(Default)]
pub struct Signals {
    all: Vec<Signal>, // lowest first
    named: u64,
}
impl Signals {
    /// The signals kept by somebody, as [`Signals::all`] gave them.
    pub fn restore(mut all: Vec<Signal>) -> Self {
        all.sort_by_key(|s| s.hz);
        let named = all.iter().map(|s| s.id).max().unwrap_or(0);
        Self { all, named }
    }
    pub fn all(&self) -> &[Signal] {
        &self.all
    }
    /// The index of the nearest within `reach`.
    pub fn near(&self, hz: i64, reach: i64) -> Option<usize> {
        let from = self.all.partition_point(|s| s.hz < hz - reach);
        (from..self.all.len()).take_while(|i| self.all[*i].hz <= hz + reach).min_by_key(|i| (self.all[*i].hz - hz).abs())
    }
    /// One look at `at`: what it `saw` of the spectrum, and the hits in it, strongest first. Two
    /// hits within `reach` of a frequency are one signal.
    pub fn look(&mut self, at: i64, saw: impl Fn(i64) -> bool, hits: &[Hit], reach: impl Fn(i64) -> i64) {
        let mut heard: Vec<u64> = Vec::new();
        for h in hits.iter().filter(|h| h.snr >= CLOSES_DB && saw(h.hz)) {
            let known = self.near(h.hz, reach(h.hz));
            let i = match known {
                Some(i) if self.all[i].ended.is_none() || h.snr >= OPENS_DB => i,
                None if h.snr >= OPENS_DB => self.open(h, at),
                _ => continue,
            };
            let s = &mut self.all[i];
            if heard.contains(&s.id) {
                continue; // its own shoulder
            }
            heard.push(s.id);
            (s.db, s.best, s.last, s.ended) = (h.db, s.best.max(h.snr), at, None);
            s.name = h.name.clone().or(s.name.take());
        }
        for s in self.all.iter_mut().filter(|s| saw(s.hz)) {
            let here = heard.contains(&s.id);
            let (misses, gone) = missed(s.misses, here);
            (s.misses, s.looked) = (misses, at);
            s.visits = s.visits.saturating_add(1);
            s.hits = s.hits.saturating_add(here.into());
            if gone && s.ended.is_none() {
                s.ended = Some(at);
            }
        }
    }
    fn open(&mut self, h: &Hit, at: i64) -> usize {
        if self.all.len() >= KEPT {
            // one gone goes before one that may still be there
            let least = (0..self.all.len()).min_by_key(|i| (self.all[*i].ended.is_none(), self.all[*i].last));
            least.map(|i| self.all.remove(i));
        }
        self.named += 1;
        let i = self.all.partition_point(|s| s.hz < h.hz);
        self.all.insert(i, Signal { id: self.named, hz: h.hz, name: None, db: h.db, best: h.snr, first: at, last: at, ended: None, visits: 0, hits: 0, looked: at, misses: 0 });
        i
    }
}
