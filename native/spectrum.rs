//! The spectrum a frame carries: algoglyph's streaming analyser, and the rules of the peaks shown.
use algoglyph_kernels::dsp::spectrum::{bin_centre, PeakRules, SpectrumAnalyzer};
use algoglyph_kernels::dsp::C32;

/// How many levels a frame carries. A longer block is reduced to as many.
pub const BINS: usize = 1024;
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
}
/// One averaged spectrum and what stands out in it.
#[derive(Clone, Debug, PartialEq)]
pub struct Look {
    /// Levels in dBFS over the whole band, lowest frequency first; [`BINS`] of them, or the block's size when that is less.
    pub db: Vec<f32>,
    /// How many blocks went into it.
    pub averages: u32,
    /// The noise floor: the median of `db`, dBFS.
    pub floor: f32,
    /// Strongest first.
    pub peaks: Vec<Peak>,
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
}

impl Analyzer {
    /// `spike`: the radio puts its own carrier at the centre. None for a size it cannot take.
    pub fn new(size: usize, spike: bool) -> Option<Self> {
        Some(Self { block: SpectrumAnalyzer::new(size, BINS)?, spike })
    }
    /// What a frame says of `iq`, sampled at `rate` around `freq`; None under one whole block.
    /// Samples after the last one are left out: the next look is at another moment, and a block
    /// across both would smear.
    pub fn look(&mut self, iq: &[C32], freq: f64, rate: f64) -> Option<Look> {
        self.block.process(&iq[..iq.len() / self.block.size() * self.block.size()]);
        let seen = self.block.take()?;
        let hz = |at: f64| freq + rate * at;
        let mut peaks = Vec::with_capacity(RULES.count + 1);
        seen.peaks(RULES, |p| peaks.push(Peak { bin: p.bin, hz: hz(p.refined.unwrap_or(p.centre)), db: p.db }));
        let (db, floor) = (seen.db().to_vec(), seen.floor_db());
        if let Some(i) = (!self.spike).then(|| centre(&db, floor, &peaks)).flatten() {
            peaks.retain(|p| p.bin.abs_diff(i) >= RULES.min_separation);
            peaks.insert(peaks.partition_point(|p| p.db > db[i]), Peak { bin: i, hz: hz(bin_centre(i, BINS)), db: db[i] });
            peaks.truncate(RULES.count);
        }
        Some(Look { db, averages: seen.averages(), floor, peaks })
    }
}
