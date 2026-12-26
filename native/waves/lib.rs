//! What a modulation looks like, computed. A `Wave` is a kind and its numbers; `draw` answers with
//! the samples at baseband, the points a receiver decides by, the trace that carries the message, the
//! spectrum, and two measures of it: the occupied bandwidth (99 % of the power, as Recommendation
//! ITU-R SM.328 has it) and the crest, how far the envelope's peak stands over its mean.
//!
//! Time runs in symbols and frequency in symbol rates, or in what stands for them: the highest audio
//! frequency of an analogue kind, the chip rate, the bandwidth of a chirp, the spacing of carriers.
//! The message comes from a seeded generator, so the same wave is the same drawing everywhere.
pub mod abi;
mod spectrum;

use std::f64::consts::PI;

/// The ways a wave is made. The names are what a record of knowledge/ writes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind { Keyed, Position, Phase, Turning, Quadrature, Frequency, Am, Ssb, Fm, Pm, Carriers, Chirp, Spread, Hopping }

pub const KINDS: [(&str, Kind); 14] = [
    ("keyed", Kind::Keyed), ("position", Kind::Position), ("phase", Kind::Phase), ("turning", Kind::Turning),
    ("quadrature", Kind::Quadrature), ("frequency", Kind::Frequency), ("am", Kind::Am), ("ssb", Kind::Ssb),
    ("fm", Kind::Fm), ("pm", Kind::Pm), ("carriers", Kind::Carriers), ("chirp", Kind::Chirp),
    ("spread", Kind::Spread), ("hopping", Kind::Hopping),
];

/// What of the wave carries the message, and so is drawn over time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Carries { Envelope, Phase, Frequency, InPhase }

impl Kind {
    pub fn carries(self) -> Carries {
        match self {
            Kind::Keyed | Kind::Position | Kind::Am | Kind::Ssb | Kind::Carriers => Carries::Envelope,
            Kind::Phase | Kind::Turning | Kind::Pm => Carries::Phase,
            Kind::Frequency | Kind::Fm | Kind::Chirp | Kind::Hopping => Carries::Frequency,
            Kind::Quadrature | Kind::Spread => Carries::InPhase,
        }
    }
}

/// `states`: levels, points, tones, carriers, channels or the symbols of a chirp. `index`: the modulation
/// index, or the depth of an amplitude modulation. `bt`: the Gaussian filter of a frequency pulse, 0 for
/// none. `roll`: the roll-off of a raised cosine, 0 for none. `snr`: decibels, infinite for a clean wave.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Wave { pub kind: Kind, pub states: usize, pub index: f64, pub bt: f64, pub roll: f64, pub snr: f64 }

pub struct Drawn {
    /// samples to a unit of time, which is also the width of the spectrum in units of frequency
    pub rate: f64,
    pub iq: Vec<(f64, f64)>,
    /// the middle of every symbol
    pub points: Vec<(f64, f64)>,
    pub trace: Vec<f64>,
    /// how many samples stand between two values of the trace
    pub step: usize,
    /// decibels under the strongest line, from the lowest frequency up
    pub spectrum: Vec<f64>,
    /// from where to where the 99 % of the power lie
    pub edges: (f64, f64),
    pub occupied: f64,
    pub crest: f64,
}

/// A seeded generator (mulberry32): the message, and the noise.
struct Seeded(u32);
impl Seeded {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b_79f5);
        let mut t = (self.0 ^ (self.0 >> 15)).wrapping_mul(self.0 | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }
    fn below(&mut self, n: usize) -> usize { (self.next() * n as f64) as usize }
    fn gauss(&mut self) -> f64 { (-2.0 * (self.next() + 1e-12).ln()).sqrt() * (2.0 * PI * self.next()).cos() }
}

/// The raised cosine at `t` symbols from its middle: 1 there, and 0 in the middle of every other symbol.
fn raised_cosine(t: f64, roll: f64) -> f64 {
    let sinc = if t.abs() < 1e-9 { 1.0 } else { (PI * t).sin() / (PI * t) };
    let edge = 1.0 - (2.0 * roll * t).powi(2);
    if edge.abs() < 1e-9 { sinc * PI / 4.0 } else { sinc * (PI * roll * t).cos() / edge }
}

/// Values at the middle of symbols as a curve through them. The message goes round, so it has no ends.
fn shaped(values: &[f64], per: usize, roll: f64) -> Vec<f64> {
    const REACH: i64 = 8;
    let n = values.len() as i64;
    let pulse: Vec<f64> = (0..=2 * REACH * per as i64).map(|i| raised_cosine(i as f64 / per as f64 - REACH as f64, roll)).collect();
    (0..values.len() * per).map(|i| {
        let (symbol, into) = ((i / per) as i64, (i % per) as i64 - (per / 2) as i64);
        (-REACH + 1..REACH).map(|k| values[(symbol + k).rem_euclid(n) as usize] * pulse[(into + (REACH - k) * per as i64) as usize]).sum()
    }).collect()
}

/// Each value held for a symbol, then smoothed by `kernel`, whose sum is one.
fn held(values: &[f64], per: usize, kernel: &[f64]) -> Vec<f64> {
    let (n, half) = ((values.len() * per) as i64, (kernel.len() / 2) as i64);
    (0..n).map(|i| kernel.iter().enumerate().map(|(j, k)| k * values[((i + j as i64 - half).rem_euclid(n)) as usize / per]).sum()).collect()
}

fn unit_sum(kernel: Vec<f64>) -> Vec<f64> {
    let sum: f64 = kernel.iter().sum();
    kernel.into_iter().map(|k| k / sum).collect()
}

/// A Gaussian filter whose bandwidth is `bt` symbol rates.
fn gaussian(bt: f64, per: usize) -> Vec<f64> {
    let half = (per as f64 / bt).ceil() as i64;
    unit_sum((-half..=half).map(|i| (-2.0 * (PI * bt * i as f64 / per as f64).powi(2) / 2f64.ln()).exp()).collect())
}

/// The short ramp of a keyed carrier: a transmitter that switched at once would be heard far away.
fn ramp(per: usize) -> Vec<f64> {
    let n = (per / 4) as i64;
    unit_sum((0..=n).map(|i| 1.0 - (2.0 * PI * (i + 1) as f64 / (n + 2) as f64).cos()).collect())
}

/// A wave of one amplitude, from how far it turns with every sample: each step is a rotation, and a
/// rotation keeps the length (proofs/Waveglass/Waves.lean, `turning_keeps_the_envelope`).
fn turned(turns: impl Iterator<Item = f64>) -> Vec<(f64, f64)> {
    let mut at = 0.0f64;
    turns.map(|t| { let z = (at.cos(), at.sin()); at = (at + 2.0 * PI * t) % (2.0 * PI); z }).collect()
}

/// Speech and music as three tones: it never leaves -1 to 1 and its highest frequency is 1.
const AUDIO: [(f64, f64); 3] = [(0.21, 0.4), (0.55, 0.35), (1.0, 0.25)];
fn audio(t: f64) -> f64 { AUDIO.iter().map(|(f, a)| a * (2.0 * PI * f * t).cos()).sum() }

/// Where a chirp stands in its band after `t` of its symbol, having begun at `start`: it runs up through the
/// band once, and what leaves it at the top comes in at the bottom (`a_chirp_stays_in_its_band`).
fn chirp(start: f64, t: f64) -> f64 { (start + t).rem_euclid(1.0) - 0.5 }

const TOTAL: usize = 8192;

struct Made { per: usize, rate: f64, shown: usize, z: Vec<(f64, f64)> }

fn made(w: &Wave) -> Made {
    let mut r = Seeded(7);
    let per = 16;
    let symbols = TOTAL / per;
    let of = |shown: usize, z: Vec<(f64, f64)>| Made { per, rate: per as f64, shown, z };
    let flat = |v: Vec<f64>| v.into_iter().map(|a| (a, 0.0)).collect();
    let level = |r: &mut Seeded| r.below(w.states) as f64 / (w.states - 1) as f64; // 0 to 1
    let depth = w.index.min(1.0); // 1 keys the carrier off, less leaves some of it
    let both = |points: Vec<(f64, f64)>| -> Vec<(f64, f64)> {
        let (i, q): (Vec<f64>, Vec<f64>) = points.into_iter().unzip();
        shaped(&i, per, w.roll).into_iter().zip(shaped(&q, per, w.roll)).collect()
    };
    let analogue = |z: &dyn Fn(f64) -> (f64, f64)| -> Made { Made { per: 32, rate: 32.0, shown: 10, z: (0..TOTAL).map(|i| z(i as f64 / 32.0)).collect() } };
    match w.kind {
        Kind::Keyed => of(24, flat(held(&(0..symbols).map(|_| 1.0 - depth * (1.0 - level(&mut r))).collect::<Vec<_>>(), per, &ramp(per)))),
        Kind::Position => {
            let halves: Vec<f64> = (0..symbols).flat_map(|_| if r.below(2) == 0 { [1.0, 0.0] } else { [0.0, 1.0] }).collect();
            of(16, flat(held(&halves, per / 2, &ramp(per / 2))))
        }
        Kind::Phase => {
            let first = if w.states == 4 { 0.125 } else { 0.0 }; // four points stand in the quadrants
            of(24, both((0..symbols).map(|_| { let a = 2.0 * PI * (first + r.below(w.states) as f64 / w.states as f64); (a.cos(), a.sin()) }).collect()))
        }
        Kind::Turning => {
            let mut a = 0.0f64;
            of(24, both((0..symbols).map(|_| { a += PI * (2 * r.below(w.states) + 1) as f64 / w.states as f64; (a.cos(), a.sin()) }).collect()))
        }
        Kind::Quadrature => {
            let side = (w.states as f64).sqrt().round().max(2.0) as usize;
            let mut one = || (2 * r.below(side) + 1) as f64 / side as f64 - 1.0;
            of(24, both((0..symbols).map(|_| (one(), one())).collect()))
        }
        Kind::Frequency => {
            let tones: Vec<f64> = (0..symbols).map(|_| (2.0 * level(&mut r) - 1.0) * (w.states - 1) as f64).collect();
            let f = if w.bt > 0.0 { held(&tones, per, &gaussian(w.bt, per)) } else if w.roll > 0.0 { shaped(&tones, per, w.roll) } else { held(&tones, per, &[1.0]) };
            of(24, turned(f.into_iter().map(|f| f * w.index / 2.0 / per as f64)))
        }
        Kind::Am => analogue(&|t| (1.0 + w.index * audio(t), 0.0)),
        Kind::Ssb => analogue(&|t| AUDIO.iter().fold((0.0, 0.0), |z, (f, a)| { let p = 2.0 * PI * f * t; (z.0 + a * p.cos(), z.1 + a * p.sin()) })),
        Kind::Fm => Made { per: 32, rate: 32.0, shown: 10, z: turned((0..TOTAL).map(|i| w.index * audio(i as f64 / 32.0) / 32.0)) },
        Kind::Pm => analogue(&|t| { let p = w.index * audio(t); (p.cos(), p.sin()) }),
        Kind::Carriers => {
            let per = (2 * w.states).next_power_of_two().max(64);
            let symbols = (TOTAL / per).max(4);
            let mut z = Vec::new();
            for _ in 0..symbols {
                let mut one = vec![(0.0, 0.0); per];
                for k in 0..w.states {
                    let sign = |b: usize| if b == 0 { -1.0 } else { 1.0 };
                    one[(k + per - w.states / 2) % per] = (sign(r.below(2)), sign(r.below(2)));
                }
                spectrum::transform(&mut one);
                z.extend(one);
            }
            Made { per, rate: per as f64, shown: 2, z }
        }
        Kind::Chirp => {
            let chips = w.states.next_power_of_two();
            let per = 4 * chips; // four samples to a chip, and as many chips to a symbol as symbols
            let starts: Vec<f64> = (0..(TOTAL / per).max(4)).map(|_| r.below(chips) as f64 / chips as f64).collect();
            Made { per, rate: 4.0, shown: 4, z: turned((0..starts.len() * per).map(|i| chirp(starts[i / per], (i % per) as f64 / per as f64) / 4.0)) }
        }
        Kind::Spread => of(32, flat(held(&(0..symbols).map(|_| 2.0 * r.below(2) as f64 - 1.0).collect::<Vec<_>>(), per, &ramp(per)))),
        Kind::Hopping => {
            let (per, rate) = (256, 2.0 * w.states as f64);
            let channels: Vec<f64> = (0..TOTAL / per).map(|_| r.below(w.states) as f64 - (w.states - 1) as f64 / 2.0).collect();
            Made { per, rate, shown: 16, z: turned((0..TOTAL).map(|i| channels[i / per] / rate)) }
        }
    }
}

/// The numbers a wave can be drawn with, whatever it was asked with.
fn bounded(w: &Wave) -> Wave {
    let number = |v: f64, low: f64, high: f64| if v.is_nan() { low } else { v.clamp(low, high) };
    let most = match w.kind { Kind::Carriers => 8192, Kind::Chirp => 4096, _ => 256 };
    Wave { kind: w.kind, states: w.states.clamp(2, most), index: number(w.index, 0.0, 10.0), bt: number(w.bt, 0.0, 4.0), roll: number(w.roll, 0.0, 1.0), snr: if w.snr.is_nan() { f64::INFINITY } else { w.snr } }
}

pub fn draw(w: &Wave) -> Drawn {
    let w = bounded(w);
    let Made { per, rate, shown, mut z } = made(&w);
    let power: Vec<f64> = z.iter().map(|z| z.0 * z.0 + z.1 * z.1).collect();
    let mean = power.iter().sum::<f64>() / power.len() as f64;
    let crest = 10.0 * (power.iter().copied().fold(0.0, f64::max) / mean).log10();
    let clean = spectrum::power(&z);
    let (low, high) = spectrum::occupied(&clean);
    let edges = (low * rate, high * rate);
    let mut noise = Seeded(11);
    let sigma = (mean / 2.0).sqrt() * 10f64.powf(-w.snr / 20.0);
    let scale = mean.sqrt().recip(); // every wave is drawn with a mean power of one
    for s in &mut z {
        *s = ((s.0 + sigma * noise.gauss()) * scale, (s.1 + sigma * noise.gauss()) * scale);
    }
    let long = (shown * per).min(z.len() - 1);
    let step = long.div_ceil(1024);
    let trace = (0..long).step_by(step).map(|i| match w.kind.carries() {
        Carries::Envelope => z[i].0.hypot(z[i].1),
        Carries::Phase => z[i].1.atan2(z[i].0).to_degrees(),
        Carries::InPhase => z[i].0,
        Carries::Frequency => { let (a, b) = (z[i], z[i + 1]); (b.1 * a.0 - b.0 * a.1).atan2(b.0 * a.0 + b.1 * a.1) / (2.0 * PI) * rate }
    }).collect();
    let line = spectrum::power(&z);
    let top = line.iter().copied().fold(0.0, f64::max);
    Drawn {
        rate, trace, step, edges, crest,
        occupied: edges.1 - edges.0,
        points: z.iter().skip(per / 2).step_by(per).copied().collect(),
        spectrum: line.iter().map(|p| (10.0 * (p / top + 1e-12).log10()).max(-100.0)).collect(),
        iq: z,
    }
}
