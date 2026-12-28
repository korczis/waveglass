//! A digital signal as its points: what a receiver of symbols gives in place of sound, and the invented
//! station that sends one. The modulations are algoglyph's ([`live::LIVE`]); nothing here reads a message.
use algoglyph_kernels::dsp::modem::linear::{Linear, LinearModulator};
use algoglyph_kernels::dsp::modem::live;
use algoglyph_kernels::dsp::modem::pulse::Pulse;
use algoglyph_kernels::dsp::modem::stream::Status;
use algoglyph_kernels::dsp::modem::variants::{self, Map, Recipe};
use algoglyph_kernels::dsp::{Sample, C32};

/// The most points a frame carries, the newest: enough to see 64 places, and a frame stays small at any
/// symbol rate. src/dsp.js has the same number.
pub const MOST: usize = 256;

/// The newest points of a stream, I and Q in turn. However the stream was cut into blocks, the same stand
/// here (proofs/Waveglass/Symbols.lean).
#[derive(Clone, Debug, Default)]
pub struct Window(Vec<f32>);
impl Window {
    /// Takes the next points: whole ones, I and Q in turn.
    pub fn add(&mut self, points: &[f32]) {
        self.0.extend_from_slice(&points[points.len().saturating_sub(2 * MOST)..]);
        self.0.drain(..self.0.len().saturating_sub(2 * MOST));
    }
    /// The newest [`MOST`], or all there were, oldest first.
    pub fn points(&self) -> &[f32] {
        &self.0
    }
}

/// What a receiver of symbols says of its signal.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Symbols<'a> {
    /// Symbols a second, as the timing loop has them.
    pub rate: f64,
    /// Whether the points lie by the modulation's own places, far closer than chance puts them.
    pub locked: bool,
    /// How far they lie from those places, a share of the signal's level; none while it is not known.
    pub evm: Option<f64>,
    /// How far the carrier lies from the dial, Hz: worth something only while `locked`.
    pub carrier: Option<f64>,
    /// [`Window::points`].
    pub points: &'a [f32],
}
impl<'a> Symbols<'a> {
    /// Algoglyph's reading, whose unknown is NaN.
    pub fn of(s: &Status, points: &'a [f32]) -> Self {
        let known = |v: f64| Some(v).filter(|v| v.is_finite());
        Self { rate: s.rate, locked: s.locked == 1.0, evm: known(s.evm), carrier: known(s.carrier), points }
    }
}

/// The table of a row that is received as points, and how far it turns a symbol; none for any other row.
pub(crate) fn table(row: &str) -> Option<(Map, f64)> {
    live::find(row)?;
    match variants::find(row)?.recipe {
        Recipe::Linear { map, offset: false, turn } => Some((map, turn)),
        Recipe::Steps { m, turn } => Some((Map::Psk(m, 0.0), turn)),
        _ => None,
    }
}

/// Samples a symbol of a [`Message`]: so many that a straight line between two is the signal.
const SPS: u32 = 32;
/// Symbols until it begins again: every table's turn is back at its start by then.
const LONG: usize = 1024;
/// How far a pulse reaches, symbols.
const SPAN: u32 = 8;

/// A message of random symbols that repeats without a seam, so any sample of it can be asked for by its
/// number alone. Its mean power is 1.
#[derive(Clone, Debug)]
pub struct Message {
    iq: Vec<C32>,
    /// Its samples a second.
    rate: i64,
}
impl Message {
    /// `symbols` a second of a row that is received as points; none for another row, or for a rate or a
    /// roll-off its receiver does not take.
    pub fn new(row: &str, symbols: u32, rolloff: f64) -> Option<Self> {
        let (map, turn) = table(row)?;
        let takes = |id: &str, v: f64| live::find(row).is_some_and(|l| l.settings.iter().any(|s| s.id == id && s.choice.takes(v)));
        if !takes("symbol-rate", f64::from(symbols)) || !takes("rolloff", rolloff) {
            return None;
        }
        let constellation = map.points().ok()?;
        let m = constellation.points().len() as u32;
        let spec = Linear { turn, ..Linear::new(constellation, Pulse::RootRaisedCosine { roll: rolloff, span: SPAN }, SPS) };
        let mut seed = 11u32;
        let labels: Vec<u32> = (0..LONG).map(|_| { seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223); (seed >> 16) % m }).collect();
        let (mut tx, mut iq) = (LinearModulator::new(spec).ok()?, Vec::new());
        tx.process(&labels, &mut iq); // the pulses of the end reach over the beginning
        iq.clear();
        tx.process(&labels, &mut iq);
        Some(Self { iq, rate: i64::from(symbols) * i64::from(SPS) })
    }
    /// Sample `k` at `rate` a second. The place is worked out in whole numbers, so nothing drifts.
    pub fn at(&self, k: i64, rate: i64) -> C32 {
        let (long, per) = (self.iq.len(), i128::from(rate));
        let place = (i128::from(k) * i128::from(self.rate)).rem_euclid(long as i128 * per);
        let (i, part) = ((place / per) as usize, (place % per) as f64 / rate as f64);
        self.iq[i].scale(1.0 - part as f32) + self.iq[(i + 1) % long].scale(part as f32)
    }
}

/// How often a [`Station`]'s signal is worked out; between two it is a straight line, and its carrier is not.
const GRID_HZ: i64 = 400_000;

/// Adds samples `from`.. of a message to `out`, `offset` Hz from the centre of a band sampled at `rate`, its
/// mean level `level` of full scale, times the share of a sample that `on` says it is on the air for. Each sample is a
/// function of its number alone.
pub fn add(message: &Message, offset: i64, level: f64, from: i64, out: &mut [C32], rate: i64, on: impl Fn(i64) -> f32) {
    let step = (1..=(rate / GRID_HZ).max(1)).rev().find(|d| rate % d == 0).unwrap_or(1);
    let level = level as f32;
    let (s1, c1) = (std::f64::consts::TAU * (offset as f64 / rate as f64)).sin_cos();
    let end = from + out.len() as i64;
    let mut j = from - from.rem_euclid(step);
    let mut now = message.at(j, rate);
    while j < end {
        let next = message.at(j + step, rate);
        let (mut s, mut c) = (std::f64::consts::TAU * crate::sim::turn(offset, j, rate)).sin_cos();
        for i in 0..step {
            if let Some(o) = usize::try_from(j + i - from).ok().and_then(|at| out.get_mut(at)) {
                let part = i as f32 / step as f32;
                *o += (now.scale(1.0 - part) + next.scale(part)) * C32::new(c as f32, s as f32).scale(level * on(j + i));
            }
            (c, s) = (c * c1 - s * s1, c * s1 + s * c1);
        }
        (now, j) = (next, j + step);
    }
}
