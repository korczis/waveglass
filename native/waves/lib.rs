//! What a modulation looks like, computed. A `Wave` is a kind and its numbers; `draw` answers with
//! the samples at baseband, the points a receiver decides by, the trace that carries the message, the
//! spectrum, and two measures of it: the occupied bandwidth (99 % of the power, as Recommendation
//! ITU-R SM.328 has it) and the crest, how far the envelope's peak stands over its mean.
//!
//! The modulators are algoglyph's (ADR 0002): `made` says which of them a kind is and with what numbers,
//! gives it a message, and computes no modulation itself.
//!
//! Time runs in symbols and frequency in symbol rates, or in what stands for them: the highest audio
//! frequency of an analogue kind, the chip rate, the bandwidth of a chirp, the spacing of carriers.
//! The message comes from a seeded generator, so the same wave is the same drawing everywhere.
pub mod abi;
mod spectrum;

use algoglyph_kernels::dsp::modem::analog::{Amplitude, AmplitudeModulator, Angle, AngleModulator, Sidebands};
use algoglyph_kernels::dsp::modem::dvb;
use algoglyph_kernels::dsp::modem::navigation::Subcarrier;
use algoglyph_kernels::dsp::modem::radar::chirp;
use algoglyph_kernels::dsp::modem::subcarrier::{Afsk, AfskModulator, Outer};
use algoglyph_kernels::dsp::modem::cpm::{Cpm, CpmModulator, FrequencyPulse};
use algoglyph_kernels::dsp::modem::keying::{PulseKind, Pulsed};
use algoglyph_kernels::dsp::modem::linear::{Linear, LinearModulator};
use algoglyph_kernels::dsp::modem::map::Constellation;
use algoglyph_kernels::dsp::modem::ofdm::{Ofdm, OfdmModem};
use algoglyph_kernels::dsp::modem::pulse::Pulse;
use algoglyph_kernels::dsp::modem::spread::{chirps, gps_ca, hop, spread};
use algoglyph_kernels::dsp::resample::Resampler;
use algoglyph_kernels::dsp::C32;
use std::f64::consts::PI;

/// The ways a wave is made. The names are what a record of knowledge/ writes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind { Keyed, Position, Phase, Turning, Quadrature, Frequency, Am, Ssb, Fm, Pm, Carriers, Chirp, Spread, Hopping, Dsb, Isb, Vsb, Offset, Rings, Pam, Pwm, Precoded, Subcarrier, Afsk, Sweep }

/// A page asks for a kind by its place here (abi.rs), so a new one goes to the end.
pub const KINDS: [(&str, Kind); 25] = [
    ("keyed", Kind::Keyed), ("position", Kind::Position), ("phase", Kind::Phase), ("turning", Kind::Turning),
    ("quadrature", Kind::Quadrature), ("frequency", Kind::Frequency), ("am", Kind::Am), ("ssb", Kind::Ssb),
    ("fm", Kind::Fm), ("pm", Kind::Pm), ("carriers", Kind::Carriers), ("chirp", Kind::Chirp),
    ("spread", Kind::Spread), ("hopping", Kind::Hopping), ("dsb", Kind::Dsb), ("isb", Kind::Isb), ("vsb", Kind::Vsb),
    ("offset", Kind::Offset), ("rings", Kind::Rings), ("pam", Kind::Pam), ("pwm", Kind::Pwm), ("precoded", Kind::Precoded),
    ("subcarrier", Kind::Subcarrier), ("afsk", Kind::Afsk), ("sweep", Kind::Sweep),
];

/// What of the wave carries the message, and so is drawn over time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Carries { Envelope, Phase, Frequency, InPhase }

impl Kind {
    pub fn carries(self) -> Carries {
        match self {
            Kind::Keyed | Kind::Position | Kind::Pwm | Kind::Am | Kind::Dsb | Kind::Ssb | Kind::Isb | Kind::Vsb | Kind::Carriers | Kind::Precoded => Carries::Envelope,
            Kind::Phase | Kind::Turning | Kind::Offset | Kind::Pm => Carries::Phase,
            Kind::Frequency | Kind::Fm | Kind::Chirp | Kind::Hopping | Kind::Afsk | Kind::Sweep => Carries::Frequency,
            Kind::Quadrature | Kind::Rings | Kind::Pam | Kind::Spread | Kind::Subcarrier => Carries::InPhase,
        }
    }
}

/// `states`: levels, points, tones, carriers, channels, the symbols of a chirp or the half periods of a subcarrier in a chip; where the kind has only
/// powers of two, or only even numbers of carriers, the next one is drawn. `index`: the modulation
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

/// The short ramp of a keyed carrier: a transmitter that switched at once would be heard far away.
fn ramp(per: usize) -> Vec<f32> {
    let n = per / 4;
    let taps: Vec<f64> = (0..=n).map(|i| 1.0 - (2.0 * PI * (i + 1) as f64 / (n + 2) as f64).cos()).collect();
    let sum: f64 = taps.iter().sum();
    taps.iter().map(|k| (k / sum) as f32).collect()
}

/// Values of 0 to 1, a pulse each, switched with a ramp of `per` samples.
fn switched(kind: PulseKind, values: &[f64], ramped: usize) -> Vec<f32> {
    let taps = ramp(ramped);
    let mut pulses = Vec::new();
    Pulsed { kind, frame: PER as u32 }.modulate(values, &mut pulses).expect(FIXED);
    pulses.extend(std::iter::repeat_n(0.0, taps.len() / 2)); // what the ramp holds back
    let mut out = Vec::new();
    Resampler::with_taps(&taps, 1, 1).process(&pulses, &mut out);
    out.split_off(taps.len() / 2)
}

/// The fraction nearest to `x` with neither part over 64, which is how a modulation index is given.
fn fraction(x: f64) -> (u32, u32) {
    let off = |&(p, q): &(u32, u32)| (f64::from(p) / f64::from(q) - x).abs();
    let of = |q: u32| ((x * f64::from(q)).round().clamp(1.0, 64.0) as u32, q);
    (1..=64).map(of).min_by(|a, b| off(a).total_cmp(&off(b))).expect("64 fractions")
}

/// Speech and music as three tones: it never leaves -1 to 1 and its highest frequency is 1.
const AUDIO: [(f64, f64); 3] = [(0.21, 0.4), (0.55, 0.35), (1.0, 0.25)];
fn audio(t: f64) -> f64 { AUDIO.iter().map(|(f, a)| a * (2.0 * PI * f * t).cos()).sum() }

const TOTAL: usize = 8192;
/// Samples to a symbol, where nothing asks for more.
const PER: usize = 16;
/// Symbols a shaped pulse reaches over.
const SPAN: u32 = 16;
/// `bounded` leaves no number that a modulator refuses (tests/waves.rs, `any_numbers_draw`).
const FIXED: &str = "the numbers are bounded";

struct Made { per: usize, rate: f64, shown: usize, z: Vec<C32> }

/// Random symbols of 0 to `m` - 1 as `send` makes them, with a pulse that reaches over `span`: the first
/// stands in the middle of its `per` samples, and what was sent before it has begun.
fn symbols(r: &mut Seeded, m: usize, per: usize, span: u32, mut send: impl FnMut(&[u32], &mut Vec<C32>)) -> Made {
    let span = span as usize;
    let labels: Vec<u32> = (0..TOTAL / per + 2 * span).map(|_| r.below(m) as u32).collect();
    let mut z = Vec::new();
    send(&labels, &mut z);
    z.drain(..(3 * span - 1) * per / 2);
    z.truncate(TOTAL);
    Made { per, rate: per as f64, shown: 24, z }
}

/// Random points of a constellation that turns by `turn` a symbol, through a raised cosine.
fn linear(r: &mut Seeded, constellation: Constellation, turn: f64, roll: f64, offset: bool) -> Made {
    let m = constellation.points().len();
    let spec = Linear { turn, offset, ..Linear::new(constellation, Pulse::RaisedCosine { roll, span: SPAN }, PER as u32) };
    let mut tx = LinearModulator::new(spec).expect(FIXED);
    symbols(r, m, PER, SPAN, |l, z| tx.process(l, z))
}

fn made(w: &Wave) -> Made {
    let mut r = Seeded(7);
    let real = |v: Vec<f32>| v.into_iter().map(|a| C32::new(a, 0.0)).collect();
    // an analogue message: 32 samples to a period of its highest frequency
    const RATE: f64 = 32.0;
    let analogue = |scale: f64, late: usize, send: &mut dyn FnMut(&[f32], &mut Vec<C32>)| {
        let message: Vec<f32> = (0..TOTAL + late).map(|i| (scale * audio(i as f64 / RATE)) as f32).collect();
        let mut z = Vec::new();
        send(&message, &mut z);
        z.drain(..late);
        Made { per: RATE as usize, rate: RATE, shown: 10, z }
    };
    let m = w.states;
    match w.kind {
        Kind::Phase | Kind::Offset => linear(&mut r, Constellation::psk(m as u32, if m == 4 { PI / 4.0 } else { 0.0 }).expect(FIXED), 0.0, w.roll, w.kind == Kind::Offset), // four points stand in the quadrants
        Kind::Turning => linear(&mut r, Constellation::psk(m as u32, 0.0).expect(FIXED), PI / m as f64, w.roll, false),
        Kind::Quadrature => linear(&mut r, Constellation::qam(m as u32).expect(FIXED), 0.0, w.roll, false),
        Kind::Rings => {
            // the first of the tables of DVB-S2 and S2X with so many points
            let (points, code) = dvb::every().find(|(points, _)| *points as usize == m).expect(FIXED);
            linear(&mut r, dvb::apsk(points, code).expect(FIXED), 0.0, w.roll, false)
        }
        Kind::Frequency => {
            let (p, q) = fraction(w.index);
            let band = (m - 1) as f64 * f64::from(p) / f64::from(q) + 2.0;
            let per = (band.ceil() as usize).next_power_of_two().max(PER);
            let (pulse, span) = if w.bt > 0.0 { (FrequencyPulse::Gaussian { bt: w.bt, span: 4 }, 4) } else if w.roll > 0.0 { (FrequencyPulse::RaisedCosine { roll: w.roll, span: SPAN }, SPAN) } else { (FrequencyPulse::Rect, 1) };
            let mut tx = CpmModulator::new(Cpm { m: m as u32, p, q, pulse, sps: per as u32 }).expect(FIXED);
            symbols(&mut r, m, per, span, |l, z| tx.process(l, z))
        }
        Kind::Keyed => {
            let depth = w.index.min(1.0); // 1 keys the carrier off, less leaves some of it
            let levels: Vec<f64> = (0..TOTAL / PER).map(|_| 1.0 - depth * (1.0 - r.below(m) as f64 / (m - 1) as f64)).collect();
            Made { per: PER, rate: PER as f64, shown: 24, z: real(switched(PulseKind::Amplitude, &levels, PER)) }
        }
        Kind::Pam => {
            let levels: Vec<f64> = (0..TOTAL / PER).map(|_| r.below(m) as f64 / (m - 1) as f64).collect();
            Made { per: PER, rate: PER as f64, shown: 24, z: real(switched(PulseKind::Amplitude, &levels, PER).iter().map(|v| 2.0 * v - 1.0).collect()) }
        }
        Kind::Pwm => {
            let widths: Vec<f64> = (0..TOTAL / PER).map(|_| r.next()).collect();
            Made { per: PER, rate: PER as f64, shown: 24, z: real(switched(PulseKind::Width { least: 0.1, most: 0.9 }, &widths, PER / 2)) }
        }
        Kind::Position => {
            let halves: Vec<f64> = (0..TOTAL / PER).map(|_| r.below(2) as f64).collect();
            Made { per: PER, rate: PER as f64, shown: 16, z: real(switched(PulseKind::Position { width: 0.5 }, &halves, PER / 2)) }
        }
        Kind::Spread => {
            let mut chips = Vec::new();
            spread(&[C32::new(1.0, 0.0)], &gps_ca(1).expect(FIXED), &mut chips); // one bit under the code of a satellite
            let halves: Vec<f64> = chips[..TOTAL / PER].iter().map(|c| f64::from(c.re + 1.0) / 2.0).collect();
            Made { per: PER, rate: PER as f64, shown: 32, z: real(switched(PulseKind::Amplitude, &halves, PER).iter().map(|v| 2.0 * v - 1.0).collect()) }
        }
        Kind::Subcarrier => {
            let per = PER * m / 2; // sixteen samples to a period of the subcarrier
            let mut x = Vec::new();
            assert!(Subcarrier::Boc { ratio: m as u32 / 2 }.modulate(&gps_ca(1).expect(FIXED)[..TOTAL / per], per, &mut x), "{FIXED}");
            Made { per, rate: per as f64, shown: 16, z: real(x) }
        }
        Kind::Am | Kind::Dsb => {
            let carrier = if w.kind == Kind::Am { 1.0 } else { 0.0 };
            let mut tx = AmplitudeModulator::new(Amplitude { sidebands: Sidebands::Both, carrier, edge: 0.0, rate: RATE }).expect(FIXED);
            analogue(if w.kind == Kind::Am { w.index } else { 1.0 }, 0, &mut |x, z| tx.process(x, &[], z))
        }
        Kind::Ssb | Kind::Isb | Kind::Vsb => {
            let (sidebands, carrier, edge) = match w.kind {
                Kind::Ssb => (Sidebands::Upper, 0.0, AUDIO[0].0),
                Kind::Isb => (Sidebands::Independent, 0.0, AUDIO[0].0 / 2.0),
                _ => (Sidebands::Upper, 1.0, 0.5), // both sidebands near the carrier, one farther out
            };
            let mut tx = AmplitudeModulator::new(Amplitude { sidebands, carrier, edge, rate: RATE }).expect(FIXED);
            analogue(1.0, 2 * tx.delay(), &mut |x, z| {
                let other: Vec<f32> = (0..x.len()).map(|i| audio(i as f64 / RATE / 2.0) as f32).collect(); // an octave lower, below the carrier
                tx.process(x, &other, z);
            })
        }
        Kind::Fm | Kind::Pm => {
            let deviation = w.index.max(1e-9); // none at all is a bare carrier
            let mut tx = AngleModulator::new(if w.kind == Kind::Fm { Angle::Frequency { deviation, rate: RATE } } else { Angle::Phase { deviation } }).expect(FIXED);
            analogue(1.0, 0, &mut |x, z| tx.process(x, z))
        }
        Kind::Carriers | Kind::Precoded => {
            let size = (2 * m).next_power_of_two().max(64);
            let table = Constellation::qam(4).expect(FIXED);
            let points: Vec<C32> = (0..(TOTAL / size).max(4) * m).map(|_| table.point(r.below(4) as u32)).collect();
            let mut z = Vec::new();
            OfdmModem::new(Ofdm { size, carriers: m, prefix: 0, spread: w.kind == Kind::Precoded }).expect(FIXED).modulate(&points, &mut z).expect(FIXED);
            Made { per: size, rate: size as f64, shown: 2, z }
        }
        Kind::Chirp => {
            const GRAIN: usize = 4; // samples to a chip; a symbol has as many chips as there are symbols
            let per = GRAIN * m;
            let labels: Vec<u32> = (0..(TOTAL / per).max(4)).map(|_| r.below(m) as u32).collect();
            let mut z = Vec::new();
            chirps(m.ilog2(), GRAIN, &labels, &mut z).expect(FIXED);
            Made { per, rate: GRAIN as f64, shown: 4, z }
        }
        Kind::Afsk => {
            const PER_BIT: usize = 40; // 48 000 samples a second at 1200 bits
            let rate = 1200.0 * PER_BIT as f64;
            let mut tx = AfskModulator::new(Afsk::bell_202(PER_BIT as u32, Outer::Angle(Angle::Frequency { deviation: 3000.0, rate }))).expect(FIXED);
            let late = tx.delay();
            let labels: Vec<u32> = (0..(TOTAL + late).div_ceil(PER_BIT)).map(|_| r.below(2) as u32).collect();
            let mut z = Vec::new();
            tx.process(&labels, &mut z);
            z.drain(..late);
            z.truncate(TOTAL);
            Made { per: PER_BIT, rate: PER_BIT as f64, shown: 8, z }
        }
        Kind::Sweep => {
            let per = 1024;
            Made { per, rate: 2.0, shown: 4, z: chirp(per, 0.5).repeat(TOTAL / per) }
        }
        Kind::Hopping => {
            let (per, rate) = (256, 2.0 * m as f64);
            let channels: Vec<f64> = (0..TOTAL / per).map(|_| (r.below(m) as f64 - (m - 1) as f64 / 2.0) / rate).collect();
            let mut z = vec![C32::new(1.0, 0.0); TOTAL];
            hop(&mut z, &channels, per, 0, false);
            Made { per, rate, shown: 16, z }
        }
    }
}

/// The numbers a wave can be drawn with, whatever it was asked with.
fn bounded(w: &Wave) -> Wave {
    let number = |v: f64, low: f64, high: f64| if v.is_nan() { low } else { v.clamp(low, high) };
    let two = |least: usize, most: usize| w.states.clamp(least, most).next_power_of_two();
    let states = match w.kind {
        Kind::Phase | Kind::Turning | Kind::Frequency => two(2, 64),
        Kind::Offset => 4,
        Kind::Rings => two(16, 256),
        Kind::Subcarrier => w.states.clamp(2, 32).next_multiple_of(2),
        Kind::Precoded => w.states.clamp(2, 512).next_multiple_of(2), // its precoding costs the square of them
        Kind::Quadrature => match two(4, 256) { 8 => 16, m => m },
        Kind::Chirp => two(32, 4096),
        Kind::Carriers => w.states.clamp(2, 4096).next_multiple_of(2),
        _ => w.states.clamp(2, 256),
    };
    let most = if w.kind == Kind::Frequency { (250.0 / (states - 1) as f64).min(10.0) } else { 10.0 }; // tones no farther out than 256 samples a symbol hold
    let bt = number(w.bt, 0.0, 4.0);
    Wave { kind: w.kind, states, index: number(w.index, 0.0, most), bt: if bt > 0.0 { bt.max(0.1) } else { 0.0 }, roll: number(w.roll, 0.0, 1.0), snr: if w.snr.is_nan() { f64::INFINITY } else { w.snr } }
}

pub fn draw(w: &Wave) -> Drawn {
    let w = bounded(w);
    let Made { per, rate, shown, z } = made(&w);
    let mut z: Vec<(f64, f64)> = z.iter().map(|z| (f64::from(z.re), f64::from(z.im))).collect();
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
    let late = if w.kind == Kind::Offset { per / 2 } else { 0 }; // its quadrature part is read half a symbol later
    let line = spectrum::power(&z);
    let top = line.iter().copied().fold(0.0, f64::max);
    Drawn {
        rate, trace, step, edges, crest,
        occupied: edges.1 - edges.0,
        points: (per / 2..z.len() - late).step_by(per).map(|i| (z[i].0, z[i + late].1)).collect(),
        spectrum: line.iter().map(|p| (10.0 * (p / top + 1e-12).log10()).max(-100.0)).collect(),
        iq: z,
    }
}
