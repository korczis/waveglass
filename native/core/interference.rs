//! Which lines of the spectrum look like interference, and why: src/interference.js for the server, with the
//! same numbers and the same answers (test/interference-cases.json, read by the tests of both). A rule of the
//! receiver, what a list may call a station, and not signal processing: measuring the lines and finding the row is
//! even_row.rs. The reasons for each number stand in src/interference.js.
use crate::even_row::{bare_bins, Found, Lines, Spectrum};

const SHOWS: usize = 2;
const RASTERS: [i64; 3] = [12_500, 25_000, 100_000];
const EVERY: u32 = 5;

/// The channels of a band (server/bands.json): from the lowest to the highest, `step` apart, Hz.
#[derive(Clone, Copy)]
pub struct Band {
    /// How far apart its channels stand, Hz.
    pub step: i64,
    /// The lowest of them, Hz.
    pub from: i64,
    /// The highest, Hz.
    pub to: i64,
}
/// The channel rasters of a view: of the bands in it, of the receiver (`step`) and the usual ones.
pub fn rasters(bands: &[Band], freq: i64, rate: i64, step: i64) -> Vec<i64> {
    let here = bands.iter().filter(|b| b.from <= freq + rate / 2 && b.to >= freq - rate / 2);
    let mut all = vec![];
    for r in std::iter::once(step).chain(here.map(|b| b.step)).chain(RASTERS) {
        if !all.contains(&r) {
            all.push(r);
        }
    }
    all
}
/// Whether a row may be channels the display is too coarse to show. In a band only the band's own raster counts; where
/// no band is known, nor what is sent there, the usual ones do.
fn maybe_channels(bands: &[Band], row: &Found) -> bool {
    let own: Vec<i64> = bands.iter().filter(|b| row.at.iter().any(|x| (b.from..=b.to).contains(x))).map(|b| b.step).collect();
    let count = if own.is_empty() { &RASTERS[..] } else { &own };
    row.fine.iter().any(|r| count.contains(r))
}
/// One spectrum and what is received there.
#[derive(Clone, Copy)]
pub struct Sight<'a> {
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
    /// The bands there are.
    pub bands: &'a [Band],
    /// The receiver's own step, Hz.
    pub step: i64,
    /// How wide a signal is on the air, Hz.
    pub occupied: i64,
}
/// A row of lines that looks like interference, or may.
#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    /// How far apart its lines stand, Hz.
    pub spacing: i64,
    /// The display is too coarse to tell a bare line from a modulated one, or its places from a channel raster.
    pub coarse: bool,
    /// The lines themselves, Hz, lowest first.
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
            format!("{n} steady lines {apart:.1} kHz apart; bins of {bin:.1} kHz are too coarse to tell them from channels: cannot tell")
        } else {
            format!("{n} steady lines {apart:.1} kHz apart, none wider than a bare line in bins of {bin:.1} kHz: looks like interference")
        }
    }
}

/// What is known of the lines of one tuning.
#[derive(Default)]
pub struct Interference {
    place: (i64, i64, usize, usize, i64, i64),
    lines: Lines,
    looks: u32,
    found: Vec<Row>,
}
impl Interference {
    /// Takes one look; `named` says that a known station is there.
    pub fn see(&mut self, s: &Sight, named: impl Fn(i64) -> bool) {
        let place = (s.freq, s.rate, s.fft, s.db.len(), s.step, s.occupied);
        if place != self.place {
            *self = Self { place, ..Self::default() };
        }
        let look = Spectrum { freq: s.freq, rate: s.rate, fft: s.fft, db: s.db, floor: s.floor };
        self.lines.look(&look);
        self.looks += 1;
        if self.looks % EVERY == 0 {
            let bin = s.rate as f64 / s.db.len() as f64;
            let coarse = (s.occupied as f64) < (bare_bins(s.db.len(), s.fft) + SHOWS) as f64 * bin;
            let rows = self.lines.rows(&look, &rasters(s.bands, s.freq, s.rate, s.step), coarse, named);
            self.found = rows.into_iter().map(|r| Row { spacing: r.spacing, coarse: coarse || maybe_channels(s.bands, &r), at: r.at, bin }).collect();
        }
    }
    /// Every row, or None while it has not looked long enough to say.
    pub fn rows(&self) -> Option<&[Row]> {
        self.lines.settled().then_some(&self.found)
    }
    /// The row a line at `hz` is one of, if any stands within `reach`.
    pub fn at(&self, hz: i64, reach: i64) -> Option<&Row> {
        let near = |r: &Row| r.at.iter().map(|x| (x - hz).abs()).min().unwrap_or(i64::MAX);
        self.found.iter().filter(|r| near(r) <= reach).min_by_key(|r| near(r))
    }
}
