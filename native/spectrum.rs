//! The spectrum a frame carries: algoglyph's streaming analyser, its noise floor as a curve, and the
//! rules of the peaks shown. The server runs it, and so does the page for a radio of its own
//! (native/look.rs).
//!
//! ```
//! use algoglyph_kernels::dsp::synth::add_noise;
//! use waveglass_dsp::spectrum::{Analyzer, FLOORS};
//! use waveglass_dsp::C32;
//!
//! let mut iq = vec![C32::default(); 8 * 4096];
//! add_noise(&mut iq, -40.0, 1);
//! let mut a = Analyzer::new(4096, true).unwrap();
//! let seen = a.look(&iq, 100e6, 8e6).unwrap();
//! // a curve, flat in noise that is flat, and one number for whoever reads only one
//! assert_eq!(seen.floors.len(), FLOORS);
//! assert!(seen.floors.iter().all(|f| (f - seen.floor).abs() < 1.0));
//! ```
use algoglyph_kernels::dsp::floor::{noise_quantile_db, stretch, FloorRules, LocalFloor};
use algoglyph_kernels::dsp::spectrum::{bin_centre, PeakRules, SpectrumAnalyzer};
use algoglyph_kernels::dsp::C32;

/// How many levels a frame carries. A longer block is reduced to as many.
pub const BINS: usize = 1024;
/// The points of the noise floor a frame carries, evenly from one edge of the band to the other;
/// between two of them it runs straight.
pub const FLOORS: usize = 33;
/// How many bins wide the noise is that a bin holds behind algoglyph's window, the 4-term Blackman-Harris:
/// the sum of its squares over the square of its sum.
const WINDOW: f64 = 2.0044;
/// A broadcast band shows more than ten stations in 8 MHz.
const RULES: PeakRules = PeakRules { count: 16, min_separation: 8, margin_db: 6.0 };

/// A carrier that stands above the noise.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Peak {
    /// Its place in [`Look::db`].
    pub bin: usize,
    /// The top of the peak, between the bins of the transform; at the band's edge the middle of its bin.
    pub hz: f64,
    /// Its level, dBFS.
    pub db: f32,
    /// How far it stands above the noise floor at its own place, dB.
    pub above: f32,
}
/// One averaged spectrum and what stands out in it.
#[derive(Clone, Debug, PartialEq)]
pub struct Look {
    /// Levels in dBFS over the whole band, lowest frequency first; [`BINS`] of them, or the block's size when that is less.
    pub db: Vec<f32>,
    /// How many blocks went into it.
    pub averages: u32,
    /// The noise floor in one number: the median of `floors`, dBFS.
    pub floor: f32,
    /// The noise floor along the band at [`FLOORS`] places, dBFS: where the levels of `db` stand
    /// half the time when nobody transmits.
    pub floors: Vec<f32>,
    /// The noise at the same places as [`Look::floors`], in one hertz of the band, dBFS: what a receiver of
    /// `w` Hz reads of it lies `10 log10 w` dB higher, whatever the block's size. It is what was measured,
    /// also when somebody decided on floors of their own.
    pub noise: Vec<f32>,
    curve: Vec<f32>,
    /// Strongest first.
    pub peaks: Vec<Peak>,
}
impl Look {
    /// The noise floor at a bin of [`Look::db`], dBFS; at the last one for a bin beyond it.
    pub fn floor_at(&self, bin: usize) -> f32 {
        self.curve[bin.min(self.curve.len() - 1)]
    }
    /// The noise floor under every level of [`Look::db`], dBFS.
    pub fn under(&self) -> &[f32] {
        &self.curve
    }
}

/// The bin of a carrier at the centre, which algoglyph always passes over: for a radio that leaves
/// no spike of its own there. None when nothing stands there or a stronger peak is too near.
fn centre(db: &[f32], floor: f32, peaks: &[Peak]) -> Option<usize> {
    let dc = db.len() / 2;
    let i = (dc - 1..dc + 2).rev().max_by(|a, b| db[*a].total_cmp(&db[*b]))?;
    let stands = db[i] >= floor + RULES.margin_db && db[i] >= db[i - 1].max(db[i + 1]);
    let alone = peaks.iter().all(|p| p.bin.abs_diff(i) >= RULES.min_separation || p.db <= db[i]);
    (stands && alone).then_some(i)
}

/// Spectra of IQ in blocks of `size` samples.
pub struct Analyzer {
    block: SpectrumAnalyzer,
    spike: bool,
    floor: LocalFloor,
    noise: Vec<f32>,
}

impl Analyzer {
    /// `spike`: the radio puts its own carrier at the centre. None for a size it cannot take.
    pub fn new(size: usize, spike: bool) -> Option<Self> {
        let rules = FloorRules { points: FLOORS, ..FloorRules::default() };
        Some(Self { block: SpectrumAnalyzer::new(size, BINS)?, spike, floor: LocalFloor::new(size, rules)?, noise: Vec::new() })
    }
    /// What a frame says of `iq`, sampled at `rate` around `freq`; None under one whole block.
    pub fn look(&mut self, iq: &[C32], freq: f64, rate: f64) -> Option<Look> {
        self.feed(iq);
        self.take(freq, rate)
    }
    /// The whole blocks of `iq` for the next [`Analyzer::take`], and how many there were. Samples after the
    /// last one are left out: the next look is at another moment, and a block across both would smear.
    pub fn feed(&mut self, iq: &[C32]) -> usize {
        self.block.process(&iq[..iq.len() / self.block.size() * self.block.size()])
    }
    /// What was fed since the last take; None when that was no whole block.
    pub fn take(&mut self, freq: f64, rate: f64) -> Option<Look> {
        let size = self.block.size();
        let seen = self.block.take()?;
        seen.refloor(&mut self.floor);
        // algoglyph gives the mean of the noise. A level shown is the highest of `merged` bins, and
        // half of those lie above this, so what stands so far above the floor says the same as ever.
        let merged = size / seen.db().len();
        let lift = noise_quantile_db(seen.averages(), 0.5f64.powf(1.0 / merged as f64)) as f32;
        // one of the transform's bins holds the noise of so many hertz
        let wide = (10.0 * (WINDOW * rate / size as f64).log10()) as f32;
        self.noise = self.floor.points().iter().map(|f| f - wide).collect();
        let floors: Vec<f32> = self.floor.points().iter().map(|f| f + lift).collect();
        self.stand(freq, rate, &floors)
    }
    /// The last look again, its levels held against `floors` instead: for who decides on a floor of their
    /// own. None before the first look, for no floors, and for one that is no number.
    ///
    /// ```
    /// use waveglass_dsp::spectrum::Analyzer;
    /// use waveglass_dsp::C32;
    ///
    /// let mut iq = vec![C32::default(); 65_536];
    /// algoglyph_kernels::dsp::synth::add_noise(&mut iq, -40.0, 1);
    /// for (k, z) in iq.iter_mut().enumerate() {
    ///     let (s, c) = (std::f32::consts::TAU * (k % 32) as f32 / 32.0).sin_cos();
    ///     *z = C32::new(z.re + 0.01 * c, z.im + 0.01 * s);
    /// }
    /// let mut analyzer = Analyzer::new(4096, true).unwrap();
    /// assert_eq!(analyzer.look(&iq, 100e6, 2e6).unwrap().peaks.len(), 1);
    /// // under a floor of -20 dBFS the carrier is nothing
    /// assert!(analyzer.stand(100e6, 2e6, &[-20.0]).unwrap().peaks.is_empty());
    /// ```
    pub fn stand(&mut self, freq: f64, rate: f64, floors: &[f32]) -> Option<Look> {
        if floors.is_empty() || floors.iter().any(|f| !f.is_finite()) {
            return None;
        }
        let seen = self.block.last()?;
        stretch(floors, seen.floor_mut());
        let curve = seen.floor().to_vec();
        let hz = |at: f64| freq + rate * at;
        let mut peaks = Vec::with_capacity(RULES.count + 1);
        seen.peaks(RULES, |p| peaks.push(Peak { bin: p.bin, hz: hz(p.refined.unwrap_or(p.centre)), db: p.db, above: p.db - curve[p.bin] }));
        let db = seen.db().to_vec();
        if let Some(i) = (!self.spike).then(|| centre(&db, curve[db.len() / 2], &peaks)).flatten() {
            peaks.retain(|p| p.bin.abs_diff(i) >= RULES.min_separation);
            let at = peaks.partition_point(|p| p.db > db[i]);
            peaks.insert(at, Peak { bin: i, hz: hz(bin_centre(i, db.len())), db: db[i], above: db[i] - curve[i] });
            peaks.truncate(RULES.count);
        }
        let mut order = floors.to_vec();
        order.sort_unstable_by(f32::total_cmp);
        Some(Look { db, averages: seen.averages(), floor: order[order.len() / 2], floors: floors.to_vec(), noise: self.noise.clone(), curve, peaks })
    }
}
