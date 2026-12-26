//! The spectrum of samples, and how wide a wave is by it.
use std::f64::consts::PI;

/// The bins of a spectrum.
pub const BINS: usize = 1024;

/// A discrete Fourier transform in place, radix 2; the length is a power of two.
pub fn transform(z: &mut [(f64, f64)]) {
    let n = z.len();
    let bits = n.trailing_zeros();
    for i in 0..n {
        let j = i.reverse_bits() >> (usize::BITS - bits);
        if i < j { z.swap(i, j); }
    }
    let mut len = 2;
    while len <= n {
        let half = len / 2;
        for k in 0..half {
            let (sin, cos) = (-2.0 * PI * k as f64 / len as f64).sin_cos();
            for i in (k..n).step_by(len) {
                let (a, b) = (z[i], z[i + half]);
                let t = (b.0 * cos - b.1 * sin, b.0 * sin + b.1 * cos);
                z[i + half] = (a.0 - t.0, a.1 - t.1);
                z[i] = (a.0 + t.0, a.1 + t.1);
            }
        }
        len *= 2;
    }
}

fn blackman_harris(i: usize) -> f64 {
    let x = 2.0 * PI * i as f64 / (BINS - 1) as f64;
    0.35875 - 0.48829 * x.cos() + 0.14128 * (2.0 * x).cos() - 0.01168 * (3.0 * x).cos()
}

/// The power in every bin from the lowest frequency up, over blocks that half overlap (Welch's way).
pub fn power(z: &[(f64, f64)]) -> Vec<f64> {
    let window: Vec<f64> = (0..BINS).map(blackman_harris).collect();
    let mut out = vec![0.0; BINS];
    for start in (0..=z.len() - BINS).step_by(BINS / 2) {
        let mut block: Vec<(f64, f64)> = window.iter().zip(&z[start..]).map(|(w, z)| (w * z.0, w * z.1)).collect();
        transform(&mut block);
        for (k, b) in block.iter().enumerate() {
            out[(k + BINS / 2) % BINS] += b.0 * b.0 + b.1 * b.1;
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
