//! What a radio takes: the record of its driver (server/driver.schema.json) as the defaults, the check
//! of a request and the limits a page builds its controls from. Another radio is another record.
use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use waveglass_dsp::receiver::{reach, Mode, AUDIO_RATE, COMPOSITE_RATE, FIRST, MODES};

pub const FFTS: [usize; 5] = [1024, 2048, 4096, 8192, 16384];
/// Tunings a second: a knob turned by hand; the page puts them together to about 8.
pub const TUNES_PER_SECOND: usize = 20;
/// The request fields older than `gains` and `switches`: a radio with a stage or a switch of that name
/// takes and answers both forms.
const FLAT: [&str; 3] = ["lna", "vga", "amp"];
/// The request fields older than `settings`: the broadcast mode's, whichever mode is on.
const WFM: [(&str, &str); 3] = [("deemph", "deemphasis"), ("blend", "blend"), ("stereo", "stereo")];
/// Where a radio here starts otherwise than algoglyph's list: broadcast FM is heard in stereo.
const OURS: [(&str, &str, f64); 1] = [(FIRST, "stereo", 1.0)];

#[derive(Clone, Debug, Deserialize)]
pub struct Record {
    pub label: String,
    pub tested: bool,
    #[serde(rename = "match")]
    pub matches: Map<String, Value>,
    pub rates: Vec<u32>,
    pub default_rate: u32,
    pub freq: Span,
    pub usable_bandwidth: f64,
    pub dc_spike: bool,
    pub agc: bool,
    pub gains: Vec<Gain>,
    pub switches: Vec<Switch>,
    pub library: Option<Library>,
}
#[derive(Clone, Debug, Deserialize)]
pub struct Span {
    pub min: i64,
    pub max: i64,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Gain {
    pub id: String,
    pub label: String,
    pub min: i64,
    pub max: i64,
    pub step: i64,
    pub default: i64,
    #[serde(skip_serializing)]
    pub element: String,
}
impl Gain {
    /// Whether the stage has this step (proofs/Waveglass/Tuning.lean).
    pub fn takes(&self, db: i64) -> bool {
        (self.min..=self.max).contains(&db) && (db - self.min) % self.step.max(1) == 0
    }
}
/// A switch is an amplifier SoapySDR sets as a gain, or a setting of the device.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Switch {
    pub id: String,
    pub label: String,
    pub default: bool,
    #[serde(skip_serializing)]
    pub gain: Option<Amplifier>,
    #[serde(skip_serializing)]
    pub setting: Option<Setting>,
}
#[derive(Clone, Debug, Deserialize)]
pub struct Amplifier {
    pub element: String,
    pub on: i64,
    pub off: i64,
}
#[derive(Clone, Debug, Deserialize)]
pub struct Setting {
    pub key: String,
    pub on: String,
    pub off: String,
}
/// The vendor's library: `command` prints `<name> version: <version>`.
#[derive(Clone, Debug, Deserialize)]
pub struct Library {
    pub name: String,
    pub command: Vec<String>,
}

/// Everything a request can set.
#[derive(Clone, Debug, PartialEq)]
pub struct Tuning {
    pub freq: i64,
    pub rate: u32,
    pub fft: usize,
    /// The channel listened to, Hz; 0 for none.
    pub listen: i64,
    pub mode: &'static Mode,
    /// What each mode was told, by the mode and the setting; what is not here is at its default.
    pub told: BTreeMap<(&'static str, &'static str), f64>,
    /// In the record's order.
    pub gains: Vec<i64>,
    pub switches: Vec<bool>,
}

impl Tuning {
    /// What a setting of `mode` is now, whether the mode is on or not.
    fn of(&self, mode: &'static Mode, id: &str) -> f64 {
        let s = mode.settings.iter().find(|s| s.id == id);
        s.map_or(0.0, |s| self.told.get(&(mode.id, s.id)).copied().unwrap_or(s.default))
    }
    /// The settings of the mode that is on.
    pub fn settings(&self) -> impl Iterator<Item = (&'static str, f64)> + '_ {
        self.mode.settings.iter().map(|s| (s.id, self.of(self.mode, s.id)))
    }
    pub fn width(&self) -> u32 {
        self.of(self.mode, "width") as u32
    }
    fn tell(&mut self, mode: &'static Mode, id: &str, value: f64) -> Result<(), String> {
        let (s, value) = mode.takes(id, value)?;
        self.told.insert((mode.id, s.id), value);
        Ok(())
    }
}

fn whole(key: &str, value: &Value) -> Result<i64, String> {
    let n = value.as_f64().or_else(|| value.as_str()?.trim().parse().ok()).filter(|n| n.is_finite());
    n.map(|n| n.round() as i64).ok_or_else(|| format!("{key} must be a number"))
}
fn on(key: &str, value: &Value) -> Result<bool, String> {
    value.as_bool().ok_or_else(|| format!("{key} must be true or false"))
}
/// `n` when it is one of `all`.
fn one_of<T: Copy + TryFrom<i64> + PartialEq + std::fmt::Display>(key: &str, n: i64, all: &[T]) -> Result<T, String> {
    let listed = || all.iter().map(T::to_string).collect::<Vec<_>>().join(", ");
    T::try_from(n).ok().filter(|n| all.contains(n)).ok_or_else(|| format!("{key} must be one of {}", listed()))
}
/// Whether a channel at `listen` can be received from a band around `freq` (proofs/Waveglass/Tuning.lean).
pub fn inside(listen: i64, freq: i64, rate: u32) -> bool {
    (listen - freq).abs() <= reach(rate)
}

impl Record {
    pub fn read(record: &Value) -> Result<Self, String> {
        let r = Self::deserialize(record).map_err(|e| format!("the driver's record: {e}"))?;
        if !r.rates.contains(&r.default_rate) || r.rates.iter().any(|rate| *rate == 0 || rate % COMPOSITE_RATE != 0) {
            return Err(format!("the driver's record: rates are multiples of {COMPOSITE_RATE}, default_rate one of them"));
        }
        match r.gains.iter().find(|g| !g.takes(g.default)) {
            Some(g) => Err(format!("the driver's record: the default of {} is no step of its range", g.id)),
            None => Ok(r),
        }
    }
    /// SoapySDR's name of the hardware.
    pub fn driver(&self) -> &str {
        self.matches.get("driver").and_then(Value::as_str).unwrap_or_default()
    }
    pub fn defaults(&self) -> Tuning {
        Tuning {
            freq: 98_000_000.clamp(self.freq.min, self.freq.max), rate: self.default_rate, fft: 4096, listen: 0, mode: &MODES[0],
            told: OURS.iter().map(|(mode, id, value)| ((*mode, *id), *value)).collect(),
            gains: self.gains.iter().map(|g| g.default).collect(), switches: self.switches.iter().map(|s| s.default).collect(),
        }
    }

    /// `now` with what `update` asks for, every part of it checked: all of it holds, or none.
    pub fn tune(&self, now: &Tuning, update: &Value) -> Result<Tuning, String> {
        let update = update.as_object().ok_or("body must be a JSON object")?;
        let (mut t, mut told) = (now.clone(), Vec::new());
        for (key, value) in update {
            match key.as_str() {
                "mode" => t.mode = Mode::of(value.as_str().unwrap_or_default())?,
                "blend" | "stereo" => t.tell(&MODES[0], key, f64::from(u8::from(on(key, value)?)))?,
                "freq" => {
                    t.freq = whole(key, value)?;
                    if !(self.freq.min..=self.freq.max).contains(&t.freq) {
                        return Err(format!("freq must be within {}..{} Hz", self.freq.min, self.freq.max));
                    }
                }
                "rate" => t.rate = one_of(key, whole(key, value)?, &self.rates)?,
                "fft" => t.fft = one_of(key, whole(key, value)?, &FFTS)?,
                "deemph" => t.tell(&MODES[0], "deemphasis", whole(key, value)? as f64).map_err(|_| "deemph must be 50 (Europe) or 75 (Americas) microseconds")?,
                "listen" => t.listen = whole(key, value)?,
                "width" => told.push(("width", whole(key, value)? as f64)),
                "settings" => for (id, value) in value.as_object().ok_or("settings must be an object")? {
                    let number = value.as_f64().or_else(|| value.as_bool().map(|on| f64::from(u8::from(on))));
                    told.push((id, number.ok_or_else(|| format!("{id} must be a number"))?));
                },
                "gains" | "switches" => for (id, value) in value.as_object().ok_or_else(|| format!("{key} must be an object"))? {
                    self.front(&mut t, id, value, Some(key == "gains"))?;
                },
                flat if FLAT.contains(&flat) => self.front(&mut t, flat, value, None)?,
                _ => return Err(format!("unknown parameter: {key}")),
            }
        }
        // a mode that comes on starts from its own width, and keeps the rest of what it was told
        if t.mode.id != now.mode.id {
            t.told.remove(&(t.mode.id, "width"));
        }
        for (id, value) in told {
            t.tell(t.mode, id, value)?;
        }
        if t.listen != 0 && !inside(t.listen, t.freq, t.rate) {
            if update.contains_key("listen") {
                return Err("listen must lie inside the tuned band (centre ± 45% of the span, and 190 kHz from its edge)".into());
            }
            t.listen = 0; // a retune left the channel behind
        }
        Ok(t)
    }
    /// One stage or switch; `stage` says which of the two was asked for, None: either.
    fn front(&self, t: &mut Tuning, id: &str, value: &Value, stage: Option<bool>) -> Result<(), String> {
        if let Some(i) = self.gains.iter().position(|g| g.id == id).filter(|_| stage != Some(false)) {
            let (g, db) = (&self.gains[i], whole(id, value)?);
            if !g.takes(db) {
                return Err(format!("{id} must be {}..{} in steps of {} dB", g.min, g.max, g.step));
            }
            t.gains[i] = db;
            return Ok(());
        }
        if let Some(i) = self.switches.iter().position(|s| s.id == id).filter(|_| stage != Some(true)) {
            t.switches[i] = on(id, value)?;
            return Ok(());
        }
        let (form, have): (_, Vec<&str>) = match stage {
            Some(true) => ("gains", self.gains.iter().map(|g| &*g.id).collect()),
            Some(false) => ("switches", self.switches.iter().map(|s| &*s.id).collect()),
            None => return Err(format!("unknown parameter: {id}")),
        };
        Err(format!("this radio's {form} are {}, not {id}", if have.is_empty() { "none".into() } else { have.join(", ") }))
    }

    /// The gains and switches by name, in one object as a frame has them.
    pub fn front_end(&self, t: &Tuning) -> Map<String, Value> {
        self.stages(t).chain(self.switched(t)).collect()
    }
    fn stages<'a>(&'a self, t: &'a Tuning) -> impl Iterator<Item = (String, Value)> + 'a {
        self.gains.iter().zip(&t.gains).map(|(g, db)| (g.id.clone(), json!(db)))
    }
    fn switched<'a>(&'a self, t: &'a Tuning) -> impl Iterator<Item = (String, Value)> + 'a {
        self.switches.iter().zip(&t.switches).map(|(s, on)| (s.id.clone(), json!(on)))
    }
    /// The tuning as the API answers it.
    pub fn shown(&self, t: &Tuning) -> Value {
        let mut all = json!({ "freq": t.freq, "fft": t.fft, "listen": t.listen, "mode": t.mode.id, "width": t.width(), "rate": t.rate,
            "settings": t.settings().map(|(id, value)| (id.to_owned(), json!(value))).collect::<Map<_, _>>() });
        for (flat, id) in WFM {
            let value = t.of(&MODES[0], id);
            all[flat] = if flat == "deemph" { json!(value as u32) } else { json!(value != 0.0) };
        }
        for (id, value) in self.front_end(t).into_iter().filter(|(id, _)| FLAT.contains(&id.as_str())) {
            all[id] = value;
        }
        all["gains"] = self.stages(t).collect::<Map<_, _>>().into();
        all["switches"] = self.switched(t).collect::<Map<_, _>>().into();
        all
    }
    /// What a page builds its controls from.
    pub fn limits(&self) -> Value {
        json!({ "rates": self.rates, "freq": [self.freq.min, self.freq.max], "dc_spike": self.dc_spike, "gains": self.gains, "switches": self.switches,
            "ffts": FFTS, "audio_rate": AUDIO_RATE, "audio_channels": 2, "iq_rate": COMPOSITE_RATE, "tunes_per_second": TUNES_PER_SECOND,
            "modes": modes() })
    }
}

/// Every mode by its id: its channel filter, its name and its settings, as a radio here starts with them.
pub fn modes() -> Map<String, Value> {
    MODES.iter().map(|m| {
        let mut settings = m.shown();
        for s in settings.as_array_mut().into_iter().flatten() {
            if let Some((.., value)) = OURS.iter().find(|(mode, id, _)| *mode == m.id && s["id"] == *id) {
                s["default"] = json!(value);
            }
        }
        (m.id.to_owned(), json!({ "bandwidth": m.width, "min": m.min, "max": m.max, "step": m.step, "label": m.label, "settings": settings }))
    }).collect()
}
/// The same as the page's script src/modes.js.
pub fn modes_script() -> String {
    let all: String = modes().iter().map(|(id, m)| format!("  {}: {m},\n", json!(id))).collect();
    format!("// The modes of the receiver and what each may be told. Written by native/radio/examples/modes.rs from\n// algoglyph's list, never by hand.\nglobalThis.WaveglassModes = {{\n{all}}};\n")
}
