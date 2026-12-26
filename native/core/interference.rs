//! Which lines of the spectrum look like interference, and why: src/interference.js for the server, with the
//! same numbers and the same answers (test/interference-cases.json, read by the tests of both). A switching
//! supply puts a row of lines on the air: evenly spaced, always there, and nothing on any of them. All of that is
//! asked for together; the reasons for each number stand in that file, the proof in proofs/Waveglass/Interference.lean.

pub const LINES: usize = 5;
/// Looks before anything is said of a line.
pub const READINGS: u32 = 50;
/// How far from its place in the row a line may be, in bins of the display.
pub const OFF_BINS: f64 = 1.25;
const ALWAYS: f64 = 0.95;
const WIDE: f64 = 0.1;
const HELD_BINS: f64 = 1.0;
const FAR: i64 = 20;
const FULL: (i64, i64) = (4, 5);
const CLEAR: i64 = 4;
const LOBE: usize = 5;
const SHOWS: usize = 2;
const RASTERS: [i64; 3] = [12_500, 25_000, 100_000];
const ENTER_DB: f32 = 8.0;
const KEEP_DB: f32 = 6.0;
const EVERY: u32 = 5;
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
/// Whether `xs`, lowest first, are a row: enough lines, few places empty, and no raster.
pub fn is_row(d: i64, tol: i64, rasters: &[i64], xs: &[i64]) -> bool {
    if xs.len() < LINES {
        return false;
    }
    let on_raster = |r: &i64| xs.iter().all(|x| off(xs[0], *r, *x) <= tol);
    full(d, tol, xs) && !rasters.iter().any(on_raster)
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
        for b in &xs[i + 1..] {
            for m in 1..=(b - a) / (FAR * tol) {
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

/// One spectrum and what is received there.
#[derive(Clone, Copy)]
pub struct Sight<'a> {
    pub freq: i64,
    pub rate: i64,
    /// Bins of the transform; `db` shows the most of several.
    pub fft: usize,
    pub db: &'a [f32],
    pub floor: f32,
    /// The dial's step, and how wide a signal is on the air, Hz.
    pub step: i64,
    pub occupied: i64,
}
impl Sight<'_> {
    /// The bins of the display a bare line may fill: one more than its lobe, since it may stand between two.
    fn bare(&self) -> usize {
        1 + (LOBE * self.db.len()).div_ceil(self.fft)
    }
}
#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub spacing: i64,
    /// The display is too coarse to tell a bare line from a modulated one.
    pub coarse: bool,
    pub at: Vec<i64>,
    /// Width of a bin of the display, Hz.
    pub bin: f64,
}
impl Row {
    /// The evidence in words, as src/interference.js has it.
    pub fn why(&self) -> String {
        let khz = |hz: f64| (hz / 100.0).round() / 10.0;
        let (n, apart, bin) = (self.at.len(), khz(self.spacing as f64), khz(self.bin));
        if self.coarse {
            format!("{n} steady lines {apart:.1} kHz apart; bins of {bin:.1} kHz are too coarse to show modulation: cannot tell")
        } else {
            format!("{n} steady lines {apart:.1} kHz apart, none wider than a bare line in bins of {bin:.1} kHz: looks like interference")
        }
    }
}
struct Track {
    bin: f64,
    n: u32,
    present: f64,
    wide: f64,
    scatter: f64,
}
impl Track {
    fn follow(&mut self, s: &Sight) {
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
        self.wide += (f64::from(u8::from(wide > s.bare())) - self.wide) * share;
        let d = top as f64 - self.bin;
        self.bin += d * share;
        self.scatter += (d * d - self.scatter) * share;
    }
}

/// What is known of the lines of one tuning.
#[derive(Default)]
pub struct Interference {
    place: (i64, i64, usize, usize, i64, i64),
    tracks: Vec<Track>,
    looks: u32,
    found: Vec<Row>,
}
impl Interference {
    /// Takes one look; `peaks` are its peaks, Hz and dBFS, and `named` says that a known station is there.
    pub fn see(&mut self, s: &Sight, peaks: impl IntoIterator<Item = (f64, f32)>, named: impl Fn(i64) -> bool) {
        let place = (s.freq, s.rate, s.fft, s.db.len(), s.step, s.occupied);
        if place != self.place {
            *self = Self { place, ..Self::default() };
        }
        let low = (s.freq - s.rate / 2) as f64;
        for (hz, db) in peaks {
            let b = (hz - low) * s.db.len() as f64 / s.rate as f64 - 0.5;
            if db - s.floor >= ENTER_DB && !self.tracks.iter().any(|t| (t.bin - b).abs() <= 3.0) {
                self.tracks.push(Track { bin: b, n: 0, present: 0.0, wide: 0.0, scatter: 0.0 });
            }
        }
        self.tracks.iter_mut().for_each(|t| t.follow(s));
        self.tracks.retain(|t| t.n < READINGS || t.present >= 0.5); // it came and went: no line
        self.looks += 1;
        if self.looks % EVERY == 0 {
            self.search(s, low, named);
        }
    }
    fn search(&mut self, s: &Sight, low: f64, named: impl Fn(i64) -> bool) {
        let bin = s.rate as f64 / s.db.len() as f64;
        let tol = (OFF_BINS * bin).round() as i64;
        let rasters: Vec<i64> = [s.step].into_iter().chain(RASTERS).filter(|r| *r >= CLEAR * tol).collect();
        let coarse = (s.occupied as f64) < (s.bare() + SHOWS) as f64 * bin;
        let hz = |t: &Track| (low + (t.bin + 0.5) * bin).round() as i64;
        let bare = |t: &&Track| t.n >= READINGS && t.present >= ALWAYS && t.scatter <= HELD_BINS * HELD_BINS && (coarse || t.wide <= WIDE) && !named(hz(t));
        let mut lasting: Vec<&Track> = self.tracks.iter().filter(bare).collect();
        lasting.sort_by_key(|t| std::cmp::Reverse(t.n));
        let mut xs: Vec<i64> = lasting.into_iter().take(MOST).map(hz).collect();
        xs.sort_unstable();
        self.found.clear();
        while let Some((spacing, at)) = find(&xs, tol, &rasters) {
            xs.retain(|x| !at.contains(x));
            self.found.push(Row { spacing, coarse, at, bin });
        }
    }
    /// Every row, or None while it has not looked long enough to say.
    pub fn rows(&self) -> Option<&[Row]> {
        (self.looks >= READINGS).then_some(&self.found)
    }
    /// The row a line at `hz` is one of, if any stands within `reach`.
    pub fn at(&self, hz: i64, reach: i64) -> Option<&Row> {
        let near = |r: &Row| r.at.iter().map(|x| (x - hz).abs()).min().unwrap_or(i64::MAX);
        self.found.iter().filter(|r| near(r) <= reach).min_by_key(|r| near(r))
    }
}
