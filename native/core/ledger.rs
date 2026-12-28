//! What has been seen: for each piece of spectrum how often it was looked at, for how long and what
//! was there. What nobody looked at is not quiet, it is unknown.
use std::collections::BTreeMap;
use std::ops::Range;

/// Under this many looks nothing is said of how much a frequency is used.
pub const ENOUGH: u32 = 30;
/// The level of what was never seen.
pub const NO_LEVEL: i16 = i16::MIN;

/// What is known of one piece. Two of the same piece add up in any order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Evidence {
    /// Looks at it.
    pub visits: u32,
    /// Looks that heard something in it.
    pub hits: u32,
    /// How long it was looked at, ms.
    pub time: u64,
    /// When last; `i64::MIN`: never.
    pub last: i64,
    /// The highest level, in tenths of a dB.
    pub top: i16,
}
impl Default for Evidence {
    fn default() -> Self {
        Self { visits: 0, hits: 0, time: 0, last: i64::MIN, top: NO_LEVEL }
    }
}
/// What may be said of how much a piece is used.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Use {
    /// Nobody has looked.
    Unseen,
    /// Seen, never heard, and too seldom to say more.
    TooFewLooks(u32),
    /// Never heard: with 95 % confidence in use for less than this many thousandths of the time.
    Quiet {
        /// Thousandths of the time, rounded up.
        under: u32,
    },
    /// Heard at least once.
    Heard {
        /// Looks that heard something.
        hits: u32,
        /// Looks in all.
        visits: u32,
    },
}
impl Evidence {
    /// Both together (proofs/Waveglass/Evidence.lean).
    pub fn merge(self, o: Self) -> Self {
        Self {
            visits: self.visits.saturating_add(o.visits),
            hits: self.hits.saturating_add(o.hits),
            time: self.time.saturating_add(o.time),
            last: self.last.max(o.last),
            top: self.top.max(o.top),
        }
    }
    /// What may be said of it. After k looks without a hit the use is under 3/k (the rule of three).
    pub fn usage(&self) -> Use {
        match (self.visits, self.hits) {
            (0, _) => Use::Unseen,
            (visits, hits) if hits > 0 => Use::Heard { hits, visits },
            (k, _) if k < ENOUGH => Use::TooFewLooks(k),
            (k, _) => Use::Quiet { under: 3_000u32.div_ceil(k) },
        }
    }
}

/// One look at a window.
pub struct Look<'a> {
    /// The centre of the window.
    pub centre: i64,
    /// How far from the centre it counts, and how far it does not (the radio's own spike).
    pub half: i64,
    /// How far from the centre it does not count.
    pub hole: i64,
    /// When it ended.
    pub at: i64,
    /// How long it lasted, ms.
    pub time: u64,
    /// Where signals stood: each the piece of spectrum it takes.
    pub hits: &'a [Range<i64>],
}

/// A point of a survey: a stretch of spectrum, however many pieces it holds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Point {
    /// Where it begins.
    pub from: i64,
    /// Pieces in it, and those of them ever looked at.
    pub pieces: u32,
    /// Pieces ever looked at.
    pub seen: u32,
    /// The best looked at and the busiest of them.
    pub visits: u32,
    /// The most hits any one piece has.
    pub hits: u32,
    /// When any of them was last looked at; `i64::MIN`: never.
    pub last: i64,
    /// The highest level in it, in tenths of a dB.
    pub top: i16,
}

/// The memory of what was looked at, piece by piece.
pub struct Ledger {
    cell: i64,
    cells: BTreeMap<i64, Evidence>,
}
impl Ledger {
    /// In pieces `cell` Hz wide.
    pub fn new(cell: i64) -> Self {
        Self { cell: cell.max(1), cells: BTreeMap::new() }
    }
    /// What is known of the piece that holds `hz`.
    pub fn at(&self, hz: i64) -> Evidence {
        self.cells.get(&hz.div_euclid(self.cell)).copied().unwrap_or_default()
    }
    /// Counts the pieces that lie whole in what was seen. `level` is the highest level between two
    /// frequencies, in tenths of a dB.
    pub fn look(&mut self, l: &Look, level: impl Fn(Range<i64>) -> i16) {
        let whole = |from: i64, to: i64| (from + self.cell - 1).div_euclid(self.cell)..to.div_euclid(self.cell);
        for k in whole(l.centre - l.half, l.centre - l.hole).chain(whole(l.centre + l.hole, l.centre + l.half)) {
            let piece = k * self.cell..(k + 1) * self.cell;
            let hit = l.hits.iter().any(|h| h.start < piece.end && piece.start < h.end);
            let one = Evidence { visits: 1, hits: hit.into(), time: l.time, last: l.at, top: level(piece) };
            let e = self.cells.entry(k).or_default();
            *e = e.merge(one);
        }
    }
    /// How much spectrum was looked at after `since`, Hz.
    pub fn looked(&self, since: i64) -> i64 {
        self.cells.values().filter(|e| e.last > since).count() as i64 * self.cell
    }
    /// Adds what another ledger of the same pieces knows; false, and nothing changes, for other pieces.
    pub fn merge(&mut self, other: &Self) -> bool {
        if other.cell != self.cell {
            return false;
        }
        for (k, e) in &other.cells {
            let mine = self.cells.entry(*k).or_default();
            *mine = mine.merge(*e);
        }
        true
    }
    /// `low..high` in at most `points` stretches, for any zoom. Never finer than the pieces are.
    pub fn survey(&self, low: i64, high: i64, points: usize) -> Vec<Point> {
        let (from, to) = (low.div_euclid(self.cell), (high + self.cell - 1).div_euclid(self.cell));
        if to <= from || points == 0 {
            return Vec::new();
        }
        let per = (to - from + points as i64 - 1) / points as i64;
        let mut out: Vec<Point> = (from..to).step_by(per as usize)
            .map(|k| Point { from: k * self.cell, pieces: (to - k).min(per) as u32, seen: 0, visits: 0, hits: 0, last: i64::MIN, top: NO_LEVEL })
            .collect();
        for (k, e) in self.cells.range(from..to) {
            let p = &mut out[((k - from) / per) as usize];
            p.seen += 1;
            (p.visits, p.hits) = (p.visits.max(e.visits), p.hits.max(e.hits));
            (p.last, p.top) = (p.last.max(e.last), p.top.max(e.top));
        }
        out
    }
}
