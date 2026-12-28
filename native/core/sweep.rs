//! A range wider than the radio, window by window, and which window comes next.
use crate::ledger::Ledger;
use crate::plan::{Plan, Sight, Step, Want};

/// The windows that cover a range twice: the second time moved by half a window, so what the
/// radio's own spike at the centre hides in one is in the clear in another.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Windows {
    low: i64,
    /// Half of what is used of a window: the rest is the filter's edge.
    half: i64,
    count: i64,
    hole: i64,
}
/// The centre of window `i` of the plain pass, or of the moved one (proofs/Waveglass/Plan.lean).
pub fn centre(low: i64, half: i64, moved: bool, i: i64) -> i64 {
    low + 2 * half * i + if moved { 0 } else { half }
}
impl Windows {
    /// Over `low..high` by a radio of `rate`, `hole` Hz either side of its centre hidden. None for
    /// an empty range, or a hole so wide that a moved window cannot see into it.
    pub fn new(low: i64, high: i64, rate: i64, hole: i64) -> Option<Self> {
        let half = rate * 2 / 5; // four fifths of the window
        if high <= low || hole < 0 || 2 * hole >= half {
            return None;
        }
        Some(Self { low, half, count: (high - low + 2 * half - 1) / (2 * half), hole })
    }
    /// How many there are, both passes together.
    pub fn count(&self) -> usize {
        2 * self.count as usize + 1
    }
    /// The centre of window `n`: the plain pass first.
    pub fn at(&self, n: usize) -> i64 {
        let n = n as i64;
        if n < self.count { centre(self.low, self.half, false, n) } else { centre(self.low, self.half, true, n - self.count) }
    }
    /// Whether window `n` sees `hz` clear of its hole.
    pub fn sees(&self, n: usize, hz: i64) -> bool {
        let off = (hz - self.at(n)).abs();
        off <= self.half && off > self.hole
    }
    /// How far from a window's centre it is used, and how far it is not.
    pub fn used(&self) -> (i64, i64) {
        (self.half, self.hole)
    }
}

/// Which window next.
pub trait Tour {
    /// The number of the next window.
    fn pick(&mut self, windows: &Windows, seen: &Ledger) -> usize;
    /// `mine` picks of this, then `theirs` of the other, over and over.
    fn mixed<B: Tour>(self, mine: u32, theirs: u32, other: B) -> Mixed<Self, B>
    where
        Self: Sized,
    {
        Mixed { a: self, b: other, mine, theirs, turn: 0 }
    }
}
/// Every window in its turn.
#[derive(Default)]
pub struct Cycle(usize);
impl Tour for Cycle {
    fn pick(&mut self, windows: &Windows, _: &Ledger) -> usize {
        let n = self.0 % windows.count();
        self.0 = n + 1;
        n
    }
}
/// The window nobody has looked at, or the one looked at longest ago.
pub struct Stalest;
impl Tour for Stalest {
    fn pick(&mut self, windows: &Windows, seen: &Ledger) -> usize {
        // a point of it that lies outside its hole and well inside its edge
        let point = |n: usize| windows.at(n) + (windows.half + windows.hole) / 2;
        (0..windows.count()).min_by_key(|n| seen.at(point(*n)).last).unwrap_or(0)
    }
}
/// Two tours that take turns; made by [`Tour::mixed`].
pub struct Mixed<A, B> {
    a: A,
    b: B,
    mine: u32,
    theirs: u32,
    turn: u32,
}
impl<A: Tour, B: Tour> Tour for Mixed<A, B> {
    fn pick(&mut self, windows: &Windows, seen: &Ledger) -> usize {
        let turn = self.turn;
        self.turn = (turn + 1) % (self.mine + self.theirs).max(1);
        if turn < self.mine { self.a.pick(windows, seen) } else { self.b.pick(windows, seen) }
    }
}

/// Looks at each window for a while and goes on.
pub struct Sweep<T> {
    /// The windows it goes through.
    pub windows: Windows,
    look: i64,
    tour: T,
    since: Option<i64>, // when the radio settled in the window
    sent: Option<i64>,
}
impl<T: Tour> Sweep<T> {
    /// `look` milliseconds in each window, from when the radio has settled there.
    pub fn new(windows: Windows, look: i64, tour: T) -> Self {
        Self { windows, look, tour, since: None, sent: None }
    }
}
impl<T: Tour> Plan for Sweep<T> {
    fn next(&mut self, s: &Sight) -> Want {
        if self.sent == Some(s.freq) {
            if !s.settled {
                return Want::Stay;
            }
            if s.now - *self.since.get_or_insert(s.now) < self.look {
                return Want::Stay;
            }
        }
        // done here, or somebody else had the radio meanwhile
        let freq = self.windows.at(self.tour.pick(&self.windows, s.seen));
        (self.sent, self.since) = (Some(freq), None);
        Want::Go(Step { freq: Some(freq), listen: None })
    }
}
