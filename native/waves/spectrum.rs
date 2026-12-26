//! The spectrum of samples, and how wide a wave is by it.
use algoglyph_kernels::dsp::fft::Fft;
use algoglyph_kernels::dsp::window::blackman_harris_at;
use std::f64::consts::TAU;

/// The bins of a spectrum.
pub const BINS: usize = 1024;

/// The power in every bin from the lowest frequency up, over blocks that half overlap (Welch's way).
pub fn power(z: &[(f64, f64)]) -> Vec<f64> {
    let window: Vec<f64> = (0..BINS).map(|i| blackman_harris_at(TAU * i as f64 / (BINS - 1) as f64)).collect();
    let plan = Fft::new(BINS).expect("a power of two");
    let mut out = vec![0.0; BINS];
    for start in (0..=z.len() - BINS).step_by(BINS / 2) {
        let (mut re, mut im): (Vec<f64>, Vec<f64>) = window.iter().zip(&z[start..]).map(|(w, z)| (w * z.0, w * z.1)).unzip();
        plan.forward(&mut re, &mut im);
        for (k, (re, im)) in re.iter().zip(&im).enumerate() {
            out[(k + BINS / 2) % BINS] += re * re + im * im;
        }
    }
    out
}

/// Where the 99 % of the power lie: from and to, as parts of the spectrum from its middle, half a per
/// cent left out on each side.
pub fn occupied(power: &[f64]) -> (f64, f64) {
    let half = power.iter().sum::<f64>() * 0.005;
    let outside = |bins: &mut dyn Iterator<Item = &f64>| { let mut sum = 0.0; bins.take_while(|p| { sum += **p; sum < half }).count() };
    let part = |bins: usize| 0.5 - bins as f64 / power.len() as f64;
    (-part(outside(&mut power.iter())), part(outside(&mut power.iter().rev())))
}
