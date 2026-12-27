//! Rows of evenly spaced, steady, narrow lines in a spectrum: signal processing, and nothing else. It knows no
//! station, no channel and no dial; what a row means is interference.rs's to say. The page has the same in
//! src/even-row.js, with the reason for each number (test/even-row-cases.json, read by the tests of both); its place
//! is algoglyph (https://github.com/korczis/algoglyph/issues/204). Proof: proofs/Waveglass/EvenRow.lean.

pub const LINES: usize = 5;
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
const MOST: usize = 24;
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
/// Whether `xs`, lowest first, are a row: enough lines, few places empty, and no raster.
pub fn is_row(d: i64, tol: i64, rasters: &[i64], xs: &[i64]) -> bool {
    if xs.len() < if d >= FAR * tol { LINES } else { CLOSE_LINES } {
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
/// The fullest row among `xs` (lowest first): its spacing and its lines; of two as full, the wider spacing.
pub fn find(xs: &[i64], tol: i64, rasters: &[i64]) -> Option<(i64, Vec<i64>)> {
    let mut best: Option<(i64, Vec<i64>)> = None;
    for (i, a) in xs.iter().enumerate() {
        for (j, b) in xs.iter().enumerate().skip(i + 1) {
            for m in 1..=(b - a) / (CLOSE * tol) {
                // a close row is searched from its two ends only, with enough lines between them
                if b - a < FAR * tol * m && FULL.0 * (m + 1) > FULL.1 * (j - i + 1) as i64 {
                    break;
                }
                let d = ((b - a) as f64 / m as f64).round() as i64;
                let most = best.as_ref().map_or(0, |(_, at)| at.len());
                // both ends may be off: the line through all is not
                if xs.iter().filter(|x| off(*a, d, **x) <= 2 * tol).count() < LINES.max(most) {
                    continue;
                }
                let (mut d, mut at) = (d, trim(d, 2 * tol, fits(*a, d, 2 * tol, xs)));
                for _ in 0..2 {
                    if at.len() >= LINES { // the second time without the strangers of the first
                        let row = through(at[0], d, &at);
                        (d, at) = (row.1, trim(row.1, tol, fits(row.0, row.1, tol, xs)));
                    }
                }
                let better = best.as_ref().is_none_or(|(was, _)| (at.len(), d) > (most, *was));
                if better && is_row(d, tol, rasters, &at) {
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
    pub freq: i64,
    pub rate: i64,
    /// Bins of the transform; `db` shows the most of several.
    pub fft: usize,
    pub db: &'a [f32],
    pub floor: f32,
}
impl Spectrum<'_> {
    fn low(&self) -> f64 {
        (self.freq - self.rate / 2) as f64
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
        let up = s.db[top] - s.floor;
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
    pub spacing: i64,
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
    /// Takes one look; `peaks` are its peaks, Hz and dBFS.
    pub fn look(&mut self, s: &Spectrum, peaks: impl IntoIterator<Item = (f64, f32)>) {
        for (hz, db) in peaks {
            let b = (hz - s.low()) * s.db.len() as f64 / s.rate as f64 - 0.5;
            if db - s.floor >= ENTER_DB && !self.tracks.iter().any(|t| (t.bin - b).abs() <= 3.0) {
                self.tracks.push(Track { bin: b, n: 0, present: 0.0, wide: 0.0, scatter: 0.0 });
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
