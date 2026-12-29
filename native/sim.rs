//! The simulated radio: the samples a receiver would take of the invented stations in
//! sim/stations.json. Every sample is a function of its number alone, so a block of any size, on a
//! server or in a page, is the same air. No clock: whoever reads it keeps the pace.
use std::f64::consts::TAU;

use algoglyph_kernels::dsp::C32;
use serde_json::Value;

use crate::rds_code;
use crate::symbols::{self, Message};

const PILOT: i64 = 19_000;
const FULL_HZ: f64 = 75_000.0; // the full deviation of broadcast FM, of which the next two are parts
const PILOT_LEVEL: f64 = 0.09;
const RDS_LEVEL: f64 = 0.04;
const NOISE_DB: f64 = -50.0;
const DC_DB: f64 = -30.0;
/// The gain at which a station is as loud as its record says.
const UNITY_DB: f64 = 44.0;
/// A phase is worked out this often and is a straight line between.
const GRID_HZ: i64 = 400_000;

fn linear(db: f64) -> f64 {
    10f64.powf(db / 20.0)
}
/// The part of a turn `hz` has made at sample `k`, reduced in whole numbers: exact after an hour as
/// after a second (proofs/Waveglass/Turn.lean).
pub fn turn(hz: i64, k: i64, rate: i64) -> f64 {
    (hz * (k % rate)).rem_euclid(rate) as f64 / rate as f64
}

enum Sound {
    Carrier,
    Angle { deviation: f64, tone: i64, right: Option<i64>, pilot: bool, rds: Vec<f32> },
    Amplitude { depth: f64, tone: i64 },
    /// A row of algoglyph's that is received as points.
    Symbols(Message),
}
enum Keyed {
    /// On for this long of every so long, in seconds.
    Burst(f64, f64),
    /// The edges of a burst in microseconds, on first, and how often it comes, in seconds.
    Runs(Vec<f64>, f64),
}
struct Station {
    hz: i64,
    dbfs: f64,
    sound: Sound,
    /// None: it is on the air all the time.
    keyed: Option<Keyed>,
}

impl Keyed {
    /// The share of sample `k` it is on for: an edge falls inside a sample, as at a real radio. A pulse
    /// of Mode S is 1.2 samples at 2.4 MS/s, and one of whole samples is no pulse a receiver knows.
    fn share(&self, k: i64, rate: i64) -> f32 {
        let per = |s: f64| ((s * rate as f64) as i64).max(1); // what is shorter than a sample is one
        match self {
            Keyed::Burst(on, every) => f32::from(u8::from(k % per(*every) < per(*on))),
            Keyed::Runs(edges, every) => {
                let step = 1e6 / rate as f64;
                let mut from = (k % per(*every)) as f64 * step;
                let (end, mut on) = (from + step, 0.0);
                for (run, edge) in edges.iter().enumerate().skip(edges.partition_point(|e| *e <= from)) {
                    let to = edge.min(end);
                    if run % 2 == 0 { on += to - from; }
                    from = to;
                    if to >= end { break; }
                }
                (on / step) as f32
            }
        }
    }
}

impl Station {
    fn read(r: &Value, protocols: &Value) -> Result<Self, String> {
        let name = r["name"].as_str().unwrap_or("a station");
        let need = |k: &str| r[k].as_f64().ok_or_else(|| format!("{name}: no {k}"));
        let hertz = |k: &str| r[k].as_f64().map(|x| x as i64);
        let tone = || need("tone_hz").and_then(|t| if t >= 1.0 { Ok(t as i64) } else { Err(format!("{name}: tone_hz is no tone")) });
        let kind = r["kind"].as_str().unwrap_or("");
        let sound = match kind {
            "fm" | "nfm" => Sound::Angle {
                deviation: r["deviation_hz"].as_f64().unwrap_or(if kind == "fm" { FULL_HZ } else { 2_500.0 }),
                tone: tone()?,
                right: hertz("right_tone_hz"),
                pilot: r["pilot"] == true,
                rds: if r["rds"].is_null() { Vec::new() } else { rds_code::levels(&r["rds"]).ok_or_else(|| format!("{name}: rds needs pi and ps"))? },
            },
            "am" => Sound::Amplitude { depth: r["depth"].as_f64().unwrap_or(0.5), tone: tone()? },
            row if symbols::table(row).is_some() => {
                let rate = need("symbol_rate")?;
                Sound::Symbols(Message::new(row, rate as u32, need("rolloff")?).ok_or_else(|| format!("{name}: no receiver of {row} takes its symbol_rate or its rolloff"))?)
            }
            _ => Sound::Carrier,
        };
        let keyed = if let Some(b) = r.get("burst") {
            let part = |k: &str| b[k].as_f64().filter(|s| *s > 0.0).ok_or_else(|| format!("{name}: burst needs {k}"));
            Some(Keyed::Burst(part("on_s")?, part("every_s")?))
        } else if let Some(id) = r["protocol"].as_str() {
            let runs = protocols["protocols"].as_array().into_iter().flatten().find(|p| p["id"] == id)
                .and_then(|p| p["example"]["runs"].as_array()).ok_or_else(|| format!("{name}: no example of {id}"))?;
            let edges = runs.iter().filter_map(Value::as_f64).scan(0.0, |at, us| { *at += us; Some(*at) }).collect();
            Some(Keyed::Runs(edges, need("every_s").and_then(|s| if s > 0.0 { Ok(s) } else { Err(format!("{name}: every_s is no time")) })?))
        } else {
            None
        };
        Ok(Self { hz: (need("mhz")? * 1e6).round() as i64, dbfs: need("dbfs")?, sound, keyed })
    }

    /// The phase its sound adds to the carrier at sample `k`, in turns, in closed form: no running
    /// sum, so nothing drifts.
    fn phase(&self, k: i64, rate: i64) -> f64 {
        let Sound::Angle { deviation, tone, right, pilot, rds } = &self.sound else { return 0.0 };
        let at = |hz: i64| TAU * turn(hz, k, rate);
        let mut out = 0.0;
        match right {
            // (L+R)/2 and (L-R)/2 on 38 kHz locked to the pilot, each product as its two tones
            Some(right) if *pilot => for (f, side) in [(*tone, 1.0), (*right, -1.0)] {
                if f == 0 { continue; }
                let (up, down) = (2 * PILOT + f, 2 * PILOT - f);
                out += 0.5 * deviation * at(f).sin() / f as f64;
                out -= side * 0.25 * deviation * (at(up).cos() / up as f64 + at(down).cos() / down as f64);
            },
            _ => out += deviation / *tone as f64 * at(*tone).sin(),
        }
        if *pilot {
            out -= FULL_HZ * PILOT_LEVEL * at(PILOT).cos() / PILOT as f64;
        }
        if !rds.is_empty() {
            // a bit is 16 turns of the pilot; its symbol sin(u) sin(48 u) integrates to zero over it
            let (whole, bit) = (i128::from(PILOT) * i128::from(k), 16 * i128::from(rate));
            let u = TAU * (whole % bit) as f64 / bit as f64;
            let shape = 0.5 * ((47.0 * u).sin() / (47.0 * TAU) - (49.0 * u).sin() / (49.0 * TAU));
            let level = f64::from(rds[((whole / bit) % rds.len() as i128) as usize]);
            out += TAU * FULL_HZ * RDS_LEVEL * level * shape * 16.0 / PILOT as f64;
        }
        out / TAU
    }
    fn envelope(&self, k: i64, rate: i64) -> f64 {
        match self.sound {
            Sound::Amplitude { depth, tone } => 1.0 + depth * (TAU * turn(tone, k, rate)).sin(),
            _ => 1.0,
        }
    }

    /// Adds samples `from`.. of it to `out`, `gain` over the level of its record.
    fn add(&self, from: i64, out: &mut [C32], rate: i64, freq: i64, gain: f64) {
        let off = self.hz - freq;
        let level = gain * linear(self.dbfs);
        if let Sound::Symbols(message) = &self.sound {
            return symbols::add(message, off, level, from, out, rate, |k| self.keyed.as_ref().map_or(1.0, |key| key.share(k, rate)));
        }
        let step = (1..=(rate / GRID_HZ).max(1)).rev().find(|d| rate % d == 0).unwrap_or(1);
        let end = from + out.len() as i64;
        let mut j = from - from % step;
        let (mut phase, mut loud) = (self.phase(j, rate), self.envelope(j, rate));
        while j < end {
            let (next, louder) = (self.phase(j + step, rate), self.envelope(j + step, rate));
            let slope = TAU * (next - phase + (off * step) as f64 / rate as f64) / step as f64;
            let start = TAU * (turn(off, j, rate) + phase);
            let rise = (level * (louder - loud) / step as f64) as f32;
            // eight samples at a time, each eight slopes on from the last
            let turned = |z: (f64, f64), by: (f64, f64)| (z.0 * by.0 - z.1 * by.1, z.0 * by.1 + z.1 * by.0);
            let polar = |a: f64| (a.cos(), a.sin());
            let (mut z, one) = (polar(start), polar(slope));
            let (mut re, mut im) = ([0f32; 8], [0f32; 8]);
            for i in 0..8 {
                (re[i], im[i]) = (z.0 as f32, z.1 as f32);
                z = turned(z, one);
            }
            let two = turned(one, one);
            let four = turned(two, two);
            let (c, s) = turned(four, four);
            let (c, s) = (c as f32, s as f32);
            let loudness = (level * loud) as f32;
            for k in (0..step).step_by(8) {
                let (lo, hi) = ((from - j - k).clamp(0, 8) as usize, (end.min(j + step) - j - k).clamp(0, 8) as usize);
                let base = j + k - from;
                for i in lo..hi {
                    let at = base + i as i64;
                    let share = self.keyed.as_ref().map_or(1.0, |key| key.share(from + at, rate));
                    if share > 0.0 {
                        let (o, a) = (&mut out[at as usize], share * (loudness + rise * (k + i as i64) as f32));
                        o.re += re[i] * a;
                        o.im += im[i] * a;
                    }
                }
                for i in 0..8 { (re[i], im[i]) = (re[i] * c - im[i] * s, re[i] * s + im[i] * c); }
            }
            (phase, loud, j) = (next, louder, j + step);
        }
    }
}

/// The value a standard normal variable is under with probability `p` (Acklam's approximation,
/// within 1.2e-9 of it), for `p` up to a half; the upper half is its mirror.
fn normal(p: f64) -> f64 {
    if p > 0.5 { return -normal(1.0 - p); }
    let poly = |c: &[f64], x: f64| c.iter().fold(0.0, |s, c| s * x + c);
    if p < 0.02425 {
        let q = (-2.0 * p.ln()).sqrt();
        return poly(&[-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], q)
            / poly(&[7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416, 1.0], q);
    }
    let (q, r) = (p - 0.5, (p - 0.5) * (p - 0.5));
    q * poly(&[-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239], r)
        / poly(&[-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1, 1.0], r)
}
/// Four 16-bit draws for the pair of samples `n`: splitmix64 of its number.
fn draws(seed: u64, n: u64) -> u64 {
    let mut z = seed.wrapping_add(n.wrapping_add(1).wrapping_mul(0x9E37_79B9_7F4A_7C15));
    z = (z ^ z >> 30).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ z >> 27).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ z >> 31
}

/// The simulated receiver: tuned to 100 MHz at 8 MS/s and at the gain its stations are recorded for, until told
/// otherwise.
///
/// ```
/// use serde_json::json;
/// use waveglass_dsp::{sim::Sim, C32};
///
/// let air = json!({ "stations": [{ "name": "a carrier", "mhz": 100.5, "dbfs": -20 }] });
/// let mut sim = Sim::new(&air, &json!({}), 1).unwrap();
/// let mut whole = [C32::new(0.0, 0.0); 64];
/// sim.read(&mut whole);
///
/// sim.seek(32); // the same air again, from its middle
/// let mut half = [C32::new(0.0, 0.0); 32];
/// sim.read(&mut half);
/// assert_eq!(half, whole[32..]);
/// ```
pub struct Sim {
    stations: Vec<Station>,
    noise: Vec<f32>, // the receiver's own, by 16-bit draw
    seed: u64,
    rate: i64,
    freq: i64,
    gain: f64,
    at: i64,
}

impl Sim {
    /// The stations of a file like sim/stations.json; `protocols` is the records whose examples the
    /// devices among them send (server/protocols.json).
    pub fn new(stations: &Value, protocols: &Value, seed: u64) -> Result<Self, String> {
        let list = stations["stations"].as_array().ok_or("no list of stations")?;
        let stations = list.iter().map(|r| Station::read(r, protocols)).collect::<Result<_, _>>()?;
        let mut sim = Self { stations, noise: Vec::new(), seed, rate: 8_000_000, freq: 100_000_000, gain: 1.0, at: 0 };
        sim.noise(NOISE_DB);
        Ok(sim)
    }
    /// How strong the receiver's own noise is.
    pub fn noise(&mut self, dbfs: f64) {
        let each = linear(dbfs) / 2f64.sqrt();
        self.noise = (0..1 << 16).map(|i| (each * normal((f64::from(i) + 0.5) / 65_536.0)) as f32).collect();
    }
    /// Listens around `freq` Hz, `rate` samples a second wide. The number of the next sample stays, so the time it
    /// stands for changes with the rate.
    pub fn tune(&mut self, freq: i64, rate: u32) {
        (self.freq, self.rate) = (freq, i64::from(rate.max(1)));
    }
    /// All of the receiver's gain together, in dB.
    pub fn gain(&mut self, db: f64) {
        self.gain = linear(db - UNITY_DB);
    }
    /// The next sample is number `at`.
    pub fn seek(&mut self, at: u64) {
        self.at = at as i64;
    }
    /// The next samples, as an 8-bit converter gives them.
    pub fn read(&mut self, out: &mut [C32]) {
        out.fill(C32::new(linear(DC_DB) as f32, 0.0));
        let half = self.rate / 2;
        for s in self.stations.iter().filter(|s| (s.hz - self.freq).abs() < half) {
            s.add(self.at, out, self.rate, self.freq, self.gain);
        }
        let step = |x: f32| (x * 127.0).round_ties_even().clamp(-127.0, 127.0) * (1.0 / 127.0);
        for (k, z) in (self.at as u64..).zip(out.iter_mut()) {
            let d = draws(self.seed, k / 2) >> (32 * (k % 2));
            z.re = step(z.re + self.noise[(d & 0xFFFF) as usize]);
            z.im = step(z.im + self.noise[(d >> 16 & 0xFFFF) as usize]);
        }
        self.at += out.len() as i64;
    }
}

#[cfg(test)]
mod tests {
    use super::Keyed;

    #[test]
    fn a_sample_holds_the_share_of_it_that_a_pulse_fills() {
        // on to 0.25 µs, from 0.5 to 0.75 and from 3.5 to 6.25, twice a second
        let burst = Keyed::Runs(vec![0.25, 0.5, 0.75, 3.5, 6.25], 0.5);
        let shares = |from: i64| (from..from + 8).map(|k| burst.share(k, 1_000_000)).collect::<Vec<_>>();
        // two pulses inside one sample, silence, and a pulse that begins in one, fills two and ends in another
        let told = [0.5, 0.0, 0.0, 0.5, 1.0, 1.0, 0.25, 0.0];
        assert_eq!(shares(0), told);
        assert_eq!(shares(500_000), told, "it comes again");
        assert_eq!(burst.share(499_999, 1_000_000), 0.0, "and is silent until then");
        // where no edge falls on a sample's own, as much is sent all the same
        for rate in [2_000_000_i64, 2_400_000, 10_000_000] {
            let sent = (0..100).map(|k| f64::from(burst.share(k, rate))).sum::<f64>() * 1e6 / rate as f64;
            assert!((sent - 3.25).abs() < 1e-5, "{rate} S/s: {sent} µs");
        }
    }
}
