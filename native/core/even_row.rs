//! Rows of evenly spaced, steady, narrow lines in a spectrum: signal processing, and nothing else. It knows no
//! station, no channel and no dial; what a row means is interference.rs's to say. The page has the same in
//! src/even-row.js, with the reason for each number (test/even-row-cases.json, read by the tests of both); its place
//! is algoglyph (https://github.com/korczis/algoglyph/issues/204). Proof: proofs/Waveglass/EvenRow.lean.

/// Lines a row has at least.
pub const LINES: usize = 5;
const CROWD: usize = 6;
const FAR: i64 = 20;
const CLOSE: i64 = 9;
const CLOSE_LINES: usize = 7;
const FULL: (i64, i64) = (4, 5);
/// Looks before a line counts as steady.
pub const READINGS: u32 = 50;
const OFF_BINS: f64 = 1.25;
const ALWAYS: f64 = 0.95;
const WIDE: f64 = 0.1;
const HELD_BINS: f64 = 1.0;
const CLEAR: i64 = 4;
const LOBE: usize = 5;
const ENTER_DB: f32 = 8.0;
const KEEP_DB: f32 = 6.0;
const APART: usize = 4;
const MOST: usize = 64;
const MEMORY: u32 = 100;

/// How far `x` is from the nearest place of a row that starts at `from`, Hz.
pub fn off(from: i64, d: i64, x: i64) -> i64 {
    let r = (x - from).rem_euclid(d);
    r.min(d - r)
}
fn fits(from: i64, d: i64, tol: i64, xs: &[i64]) -> Vec<i64> {
    xs.iter().copied().filter(|x| off(from, d, *x) <= tol).collect()
}
/// Whether few places between the first line and the last are empty.
fn full(d: i64, tol: i64, xs: &[i64]) -> bool {
    FULL.1 * xs.len() as i64 >= FULL.0 * ((xs[xs.len() - 1] - xs[0] + tol).div_euclid(d) + 1)
}
/// Without the strangers far outside that happen to stand on its places: the end with the wider gap goes first.
fn trim(d: i64, tol: i64, mut row: Vec<i64>) -> Vec<i64> {
    while row.len() >= LINES && !full(d, tol, &row) {
        let last = row.len() - 1;
        row.remove(if row[1] - row[0] > row[last] - row[last - 1] { 0 } else { last });
    }
    row
}
/// Whether lines stand as channels of a raster do, all shifted alike by the radio's own error.
fn on_raster(r: i64, tol: i64, xs: &[i64]) -> bool {
    xs.iter().all(|x| off(xs[0], r, *x) <= tol)
}
/// The lines a row of this spacing needs `among` so many: chance makes longer rows of more lines.
fn needed(d: i64, tol: i64, among: usize) -> usize {
    let crowd = LINES - 1 + among.div_ceil(CROWD);
    if d >= FAR * tol { LINES.max(crowd) } else { CLOSE_LINES.max(crowd + 1) }
}
/// Whether `xs`, lowest first, are a row: enough lines for one `among` so many, few places empty, and no raster.
pub fn is_row(d: i64, tol: i64, rasters: &[i64], xs: &[i64], among: usize) -> bool {
    if xs.len() < needed(d, tol, among) {
        return false;
    }
    full(d, tol, xs) && !rasters.iter().any(|r| on_raster(*r, tol, xs))
}
/// The straight line through a row's places: its start and its spacing.
fn through(from: i64, d: i64, xs: &[i64]) -> (i64, i64) {
    let n = xs.len() as f64;
    let k: Vec<f64> = xs.iter().map(|x| ((x - from) as f64 / d as f64).round()).collect();
    let (mk, mx) = (k.iter().sum::<f64>() / n, xs.iter().map(|x| *x as f64).sum::<f64>() / n);
    let slope = k.iter().zip(xs).map(|(k, x)| (k - mk) * (*x as f64 - mx)).sum::<f64>() / k.iter().map(|k| (k - mk).powi(2)).sum::<f64>();
    ((mx - slope * mk).round() as i64, slope.round() as i64)
}
/// The fullest row among `xs` (lowest first): its spacing and its lines; of two as full, the wider spacing. It is
/// searched from its two ends: with few places empty, enough of the lines between them stand on it.
pub fn find(xs: &[i64], tol: i64, rasters: &[i64]) -> Option<(i64, Vec<i64>)> {
    let mut best: Option<(i64, Vec<i64>)> = None;
    for (i, a) in xs.iter().enumerate() {
        for (j, b) in xs.iter().enumerate().skip(i + 1) {
            // so many lines, so many places
            let least = needed(i64::MAX, tol, xs.len()).max(best.as_ref().map_or(0, |(_, at)| at.len()));
            for m in least as i64 - 1..=(FULL.1 * (j - i + 1) as i64 / FULL.0 - 1).min((b - a) / (CLOSE * tol)) {
                let d = ((b - a) as f64 / m as f64).round() as i64;
                let must = least.max((FULL.0 * (m + 1) + FULL.1 - 1) as usize / FULL.1 as usize);
                let Some(spare) = (j - i + 1).checked_sub(must) else { continue };
                // strangers there may be `spare`; both ends may be off: the line through all is not
                if xs[i + 1..j].iter().filter(|x| off(*a, d, **x) > 2 * tol).take(spare + 1).count() > spare {
                    continue;
                }
                let most = best.as_ref().map_or(0, |(_, at)| at.len());
                let (mut d, mut at) = (d, trim(d, 2 * tol, fits(*a, d, 2 * tol, xs)));
                for _ in 0..2 {
                    if at.len() >= LINES { // the second time without the strangers of the first
                        let row = through(at[0], d, &at);
                        (d, at) = (row.1, trim(row.1, tol, fits(row.0, row.1, tol, xs)));
                    }
                }
                let better = best.as_ref().is_none_or(|(was, _)| (at.len(), d) > (most, *was));
                if better && is_row(d, tol, rasters, &at, xs.len()) {
                    best = Some((d, at));
                }
            }
        }
    }
    best
}

/// One look at the spectrum around `freq`.
#[derive(Clone, Copy)]
pub struct Spectrum<'a> {
    /// The middle of what is received, Hz.
    pub freq: i64,
    /// How much of the band is received, Hz.
    pub rate: i64,
    /// Bins of the transform; `db` shows the most of several.
    pub fft: usize,
    /// The levels of the display, dBFS, lowest frequency first.
    pub db: &'a [f32],
    /// The floor under each level of `db`: the noise does not stand equally high all along a band.
    pub floor: &'a [f32],
}
impl Spectrum<'_> {
    fn low(&self) -> f64 {
        (self.freq - self.rate / 2) as f64
    }
    /// Whether a bin is the highest of those beside it, the first of as high ones.
    fn tops(&self, b: usize) -> bool {
        let (before, after) = (&self.db[b.saturating_sub(APART)..b], &self.db[b + 1..(b + APART + 1).min(self.db.len())]);
        before.iter().all(|d| *d < self.db[b]) && after.iter().all(|d| *d <= self.db[b])
    }
}
/// The bins of a display of `bins` a bare line may fill: one more than its lobe, since it may stand between two.
pub fn bare_bins(bins: usize, fft: usize) -> usize {
    1 + (LOBE * bins).div_ceil(fft)
}
struct Track {
    bin: f64,
    n: u32,
    present: f64,
    wide: f64,
    scatter: f64,
}
impl Track {
    fn follow(&mut self, s: &Spectrum) {
        let c = (self.bin + 0.5).floor() as usize;
        let mut top = c.saturating_sub(2);
        for i in top..=(c + 2).min(s.db.len() - 1) {
            if s.db[i] > s.db[top] {
                top = i;
            }
        }
        let up = s.db[top] - s.floor[top];
        self.n += 1;
        let share = 1.0 / f64::from(self.n.min(MEMORY));
        self.present += (f64::from(u8::from(up >= KEEP_DB)) - self.present) * share;
        if up < KEEP_DB {
            return;
        }
        let edge = s.db[top] - (0.6 * up).clamp(6.0, 20.0);
        let wide = 1 + s.db[..top].iter().rev().take_while(|d| **d >= edge).count() + s.db[top + 1..].iter().take_while(|d| **d >= edge).count();
        self.wide += (f64::from(u8::from(wide > bare_bins(s.db.len(), s.fft))) - self.wide) * share;
        let d = top as f64 - self.bin;
        self.bin += d * share;
        self.scatter += (d * d - self.scatter) * share;
    }
}
/// A row of steady lines.
#[derive(Clone, Debug, PartialEq)]
pub struct Found {
    /// How far apart its lines stand, Hz.
    pub spacing: i64,
    /// The lines themselves, Hz, lowest first.
    pub at: Vec<i64>,
    /// The rasters too fine for this display to tell on which it may stand; whether channels are there is not known here.
    pub fine: Vec<i64>,
}
/// The lines of one tuning, look by look; a new tuning needs a new one.
#[derive(Default)]
pub struct Lines {
    tracks: Vec<Track>,
    looks: u32,
}
impl Lines {
    /// Takes one look. It finds the lines in the levels itself: a frame's list of peaks has the sixteen strongest only.
    pub fn look(&mut self, s: &Spectrum) {
        for (b, db) in s.db.iter().enumerate() {
            // the radio's own spike is in the middle
            if db - s.floor[b] < ENTER_DB || b.abs_diff(s.db.len() / 2) <= 1 || !s.tops(b) {
                continue;
            }
            let bin = b as f64;
            if !self.tracks.iter().any(|t| (t.bin - bin).abs() <= 3.0) {
                self.tracks.push(Track { bin, n: 0, present: 0.0, wide: 0.0, scatter: 0.0 });
            }
        }
        self.tracks.iter_mut().for_each(|t| t.follow(s));
        self.tracks.retain(|t| t.n < READINGS || t.present >= 0.5); // it came and went: no line
        self.looks += 1;
    }
    /// Whether it has looked long enough for a line to count as steady.
    pub fn settled(&self) -> bool {
        self.looks >= READINGS
    }
    /// Every row of the steady lines; `any_width`: of wide ones too, `skip`: a line to leave out.
    pub fn rows(&self, s: &Spectrum, rasters: &[i64], any_width: bool, skip: impl Fn(i64) -> bool) -> Vec<Found> {
        let bin = s.rate as f64 / s.db.len() as f64;
        let tol = (OFF_BINS * bin).round() as i64;
        let (clear, fine): (Vec<i64>, Vec<i64>) = rasters.iter().filter(|r| **r > 0).partition(|r| **r >= CLEAR * tol);
        let hz = |t: &Track| (s.low() + (t.bin + 0.5) * bin).round() as i64;
        let steady = |t: &&Track| t.n >= READINGS && t.present >= ALWAYS && t.scatter <= HELD_BINS * HELD_BINS && (any_width || t.wide <= WIDE) && !skip(hz(t));
        let mut lasting: Vec<&Track> = self.tracks.iter().filter(steady).collect();
        lasting.sort_by_key(|t| std::cmp::Reverse(t.n));
        let mut xs: Vec<i64> = lasting.into_iter().take(MOST).map(hz).collect();
        xs.sort_unstable();
        let mut rows = vec![];
        while let Some((spacing, at)) = find(&xs, tol, &clear) {
            xs.retain(|x| !at.contains(x));
            let fine = fine.iter().copied().filter(|r| on_raster(*r, tol, &at)).collect();
            rows.push(Found { spacing, at, fine });
        }
        rows
    }
}
