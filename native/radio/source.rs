//! Where samples come from: a device SoapySDR opens, or the simulated air. The engine knows only this.
use std::time::{Duration, Instant};

use serde_json::Value;
use waveglass_dsp::sim::Sim;
use waveglass_dsp::C32;

use crate::tuning::{Record, Tuning};

/// What one read gave.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Got {
    Samples(usize),
    /// Nothing in the time a read waits.
    Nothing,
    /// The device lost samples, or says that something went wrong (SoapySDR's code).
    Lost(i32),
}

/// An open receiver. Setting it may fail; a read says what came.
pub trait Source {
    fn rate(&mut self, rate: u32, bandwidth: f64) -> Result<(), String>;
    fn freq(&mut self, hz: i64) -> Result<(), String>;
    /// Switches the tuner's own gain control off.
    fn manual(&mut self) -> Result<(), String>;
    fn gain(&mut self, element: &str, db: i64) -> Result<(), String>;
    fn setting(&mut self, key: &str, value: &str) -> Result<(), String>;
    fn start(&mut self) -> Result<(), String>;
    fn stop(&mut self) -> Result<(), String>;
    fn read(&mut self, into: &mut [C32]) -> Got;
    /// The next of the samples it has already, without waiting for more: Nothing where it has none.
    fn held(&mut self, _into: &mut [C32]) -> Got {
        Got::Nothing
    }
    /// How many samples come at once when the device fills buffers: so many may be on their way unseen.
    fn buffer(&self) -> usize {
        0
    }
}

/// Sets what `new` changes of `was`; None is a device just opened, so everything.
pub fn configure(dev: &mut dyn Source, record: &Record, new: &Tuning, was: Option<&Tuning>) -> Result<(), String> {
    if was.map(|w| w.rate) != Some(new.rate) {
        dev.rate(new.rate, f64::from(new.rate) * record.usable_bandwidth)?;
    }
    if was.map(|w| w.freq) != Some(new.freq) {
        dev.freq(new.freq)?;
    }
    if record.agc && was.is_none() {
        dev.manual()?;
    }
    for (i, g) in record.gains.iter().enumerate().filter(|(i, _)| was.map(|w| w.gains[*i]) != Some(new.gains[*i])) {
        dev.gain(&g.element, new.gains[i])?;
    }
    for (i, s) in record.switches.iter().enumerate().filter(|(i, _)| was.map(|w| w.switches[*i]) != Some(new.switches[*i])) {
        let on = new.switches[i];
        if let Some(a) = &s.gain {
            dev.gain(&a.element, if on { a.on } else { a.off })?;
        }
        if let Some(k) = &s.setting {
            dev.setting(&k.key, if on { &k.on } else { &k.off })?;
        }
    }
    Ok(())
}

/// The simulated air as a device: samples come at the sample rate, never faster.
pub struct Air {
    sim: Sim,
    rate: u32,
    freq: i64,
    gains: Vec<(String, i64)>,
    since: Option<(Instant, u64)>,
}
/// Further behind than this, the clock starts again: it does not race to catch up.
const BEHIND: Duration = Duration::from_secs(1);

impl Air {
    /// The stations of a file like sim/stations.json, the devices of one like server/protocols.json.
    pub fn new(stations: &Value, protocols: &Value) -> Result<Self, String> {
        Ok(Self { sim: Sim::new(stations, protocols, 1)?, rate: 8_000_000, freq: 98_000_000, gains: Vec::new(), since: None })
    }
    /// waveglass's own air.
    pub fn shipped() -> Result<Self, String> {
        let read = |text| serde_json::from_str::<Value>(text).map_err(|e| e.to_string());
        Self::new(&read(include_str!("../../sim/stations.json"))?, &read(include_str!("../../server/protocols.json"))?)
    }
}
impl Source for Air {
    fn rate(&mut self, rate: u32, _bandwidth: f64) -> Result<(), String> {
        (self.rate, self.since) = (rate, None);
        self.sim.tune(self.freq, rate);
        Ok(())
    }
    fn freq(&mut self, hz: i64) -> Result<(), String> {
        self.freq = hz;
        self.sim.tune(hz, self.rate);
        Ok(())
    }
    fn manual(&mut self) -> Result<(), String> {
        Ok(())
    }
    fn gain(&mut self, element: &str, db: i64) -> Result<(), String> {
        self.gains.retain(|(e, _)| e != element);
        self.gains.push((element.to_owned(), db));
        self.sim.gain(self.gains.iter().map(|g| g.1).sum::<i64>() as f64);
        Ok(())
    }
    fn setting(&mut self, _key: &str, _value: &str) -> Result<(), String> {
        Ok(())
    }
    fn start(&mut self) -> Result<(), String> {
        self.since = None;
        Ok(())
    }
    fn stop(&mut self) -> Result<(), String> {
        Ok(())
    }
    fn read(&mut self, into: &mut [C32]) -> Got {
        let now = Instant::now();
        let after = |n: u64| Duration::from_secs_f64(n as f64 / f64::from(self.rate));
        let (began, sent) = self.since.filter(|(at, n)| now < *at + after(*n) + BEHIND).unwrap_or((now, 0));
        let sent = sent + into.len() as u64;
        std::thread::sleep((began + after(sent)).saturating_duration_since(now));
        self.since = Some((began, sent));
        self.sim.read(into);
        Got::Samples(into.len())
    }
}
