//! What a radio takes: the record of its driver (server/driver.schema.json) as the defaults, the check
//! of a request and the limits a page builds its controls from. Another radio is another record.
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use waveglass_dsp::receiver::{reach, Mode, AUDIO_RATE, COMPOSITE_RATE, MODES};

/// The transform sizes a request may ask for, in samples.
const FFTS: [usize; 5] = [1024, 2048, 4096, 8192, 16384];
/// Tunings a second: a knob turned by hand; the page puts them together to about 8.
pub const TUNES_PER_SECOND: usize = 20;
/// The request fields older than `gains` and `switches`: a radio with a stage or a switch of that name
/// takes and answers both forms.
const FLAT: [&str; 3] = ["lna", "vga", "amp"];

/// What a radio can do, as its driver's file says. The fields are server/driver.schema.json's.
#[derive(Clone, Debug, Deserialize)]
pub struct Record {
    /// The hardware's name for people.
    pub label: String,
    /// Whether waveglass has run on this hardware; false is a record nobody has proven.
    pub tested: bool,
    /// `match` in the file: SoapySDR's arguments that open the device, `driver` among them.
    #[serde(rename = "match")]
    pub matches: Map<String, Value>,
    /// The sample rates offered, samples a second: each a multiple of [`COMPOSITE_RATE`].
    pub rates: Vec<u32>,
    /// The one it starts with, one of `rates`.
    pub default_rate: u32,
    /// What the centre may be tuned to.
    pub freq: Span,
    /// The width of the filter before the converter, as a share of the sample rate, 0.1 to 1.
    pub usable_bandwidth: f64,
    /// Whether the hardware leaves a carrier of its own at the centre, which is then no peak.
    pub dc_spike: bool,
    /// Whether the tuner has a gain control of its own, which is switched off when the device opens.
    pub agc: bool,
    /// The gain stages, antenna first. [`Tuning::gains`] has the same order.
    pub gains: Vec<Gain>,
    /// What is only on or off. [`Tuning::switches`] has the same order.
    pub switches: Vec<Switch>,
    /// The vendor's library whose version the station card shows; None when there is none to ask.
    pub library: Option<Library>,
}
/// A range of frequencies, both ends in it.
#[derive(Clone, Debug, Deserialize)]
pub struct Span {
    /// The lowest, Hz.
    pub min: i64,
    /// The highest, Hz.
    pub max: i64,
}
/// One gain stage.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Gain {
    /// What a request and a frame name it by.
    pub id: String,
    /// What a listener reads beside the control.
    pub label: String,
    /// The least it takes, dB.
    pub min: i64,
    /// The most, dB.
    pub max: i64,
    /// Values stand this far apart, dB, counted from `min`.
    pub step: i64,
    /// What it starts with, dB: one of its steps.
    pub default: i64,
    /// SoapySDR's name of the stage; not shown to a page.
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
    /// What a request and a frame name it by.
    pub id: String,
    /// What a listener reads beside it.
    pub label: String,
    /// Whether it is on at the start.
    pub default: bool,
    /// Set when it is an amplifier. A record has either this or `setting`.
    #[serde(skip_serializing)]
    pub gain: Option<Amplifier>,
    /// Set when it is a setting of the device.
    #[serde(skip_serializing)]
    pub setting: Option<Setting>,
}
/// An amplifier that is switched by the gain of its stage.
#[derive(Clone, Debug, Deserialize)]
pub struct Amplifier {
    /// SoapySDR's name of the stage.
    pub element: String,
    /// Its gain when switched on, dB.
    pub on: i64,
    /// Its gain when switched off, dB.
    pub off: i64,
}
/// A setting of the device that has two values.
#[derive(Clone, Debug, Deserialize)]
pub struct Setting {
    /// The driver's name of the setting.
    pub key: String,
    /// The value that switches it on, as the driver spells it.
    pub on: String,
    /// The value that switches it off.
    pub off: String,
}
/// The vendor's library: `command` prints `<name> version: <version>`.
#[derive(Clone, Debug, Deserialize)]
pub struct Library {
    /// The word its line of output begins with.
    pub name: String,
    /// The program and its arguments. It is run at each request for the station card.
    pub command: Vec<String>,
}

/// Everything a request can set.
#[derive(Clone, Debug, PartialEq)]
pub struct Tuning {
    /// The centre of the band, Hz.
    pub freq: i64,
    /// Samples a second, and so the width of the band in Hz.
    pub rate: u32,
    /// Samples in one transform: more of them tell nearer carriers apart, and average less.
    pub fft: usize,
    /// The channel listened to, Hz; 0 for none.
    pub listen: i64,
    /// The de-emphasis of WFM, microseconds: 50 or 75.
    pub deemph: u32,
    /// How the channel is demodulated.
    pub mode: &'static Mode,
    /// WFM: whether a weak station's treble is cut.
    pub blend: bool,
    /// WFM: whether stereo is decoded.
    pub stereo: bool,
    /// The channel filter's whole width, Hz, on the mode's step.
    pub width: u32,
    /// In the record's order.
    pub gains: Vec<i64>,
    /// Whether each is on, in the record's order.
    pub switches: Vec<bool>,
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
    /// Reads a driver's file. An error when a field is missing or of another type, a rate is no multiple of
    /// [`COMPOSITE_RATE`], or a default is not among what is offered. It does not hold the record to its schema:
    /// whoever takes a record from outside does that first.
    ///
    /// ```
    /// use serde_json::json;
    /// use waveglass_radio::tuning::Record;
    ///
    /// let text = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../drivers/hackrf.json"));
    /// let hackrf = Record::read(&serde_json::from_str(text).unwrap()).unwrap();
    /// let now = hackrf.defaults();
    ///
    /// let new = hackrf.tune(&now, &json!({ "freq": 100e6, "listen": 99_100_000 })).unwrap();
    /// assert_eq!((new.freq, new.listen, new.rate), (100_000_000, 99_100_000, now.rate));
    /// assert!(hackrf.tune(&now, &json!({ "gains": { "lna": 3 } })).is_err()); // no step of that stage
    /// ```
    pub fn read(record: &Value) -> Result<Self, String> {
        let r = Self::deserialize(record).map_err(|e| format!("the driver's record: {e}"))?;
        if !r.rates.contains(&r.default_rate) || r.rates.iter().any(|rate| *rate == 0 || rate % COMPOSITE_RATE != 0) {
            return Err(format!("the driver's record: rates are multiples of {COMPOSITE_RATE}, default_rate one of them"));
        }
        if r.freq.min > r.freq.max {
            return Err("the driver's record: freq.min is above freq.max".into());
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
    /// What a radio starts with: 98 MHz or the nearest it tunes, listening to nothing.
    pub fn defaults(&self) -> Tuning {
        let mode = &MODES[0];
        Tuning {
            freq: 98_000_000.clamp(self.freq.min, self.freq.max), rate: self.default_rate, fft: 4096, listen: 0, deemph: 50, mode,
            blend: true, stereo: true, width: mode.width,
            gains: self.gains.iter().map(|g| g.default).collect(), switches: self.switches.iter().map(|s| s.default).collect(),
        }
    }

    /// `now` with what `update` asks for, every part of it checked: all of it holds, or none.
    pub fn tune(&self, now: &Tuning, update: &Value) -> Result<Tuning, String> {
        let update = update.as_object().ok_or("body must be a JSON object")?;
        let (mut t, mut width) = (now.clone(), None);
        for (key, value) in update {
            match key.as_str() {
                "mode" => t.mode = Mode::of(value.as_str().unwrap_or_default())?,
                "blend" => t.blend = on(key, value)?,
                "stereo" => t.stereo = on(key, value)?,
                "freq" => {
                    t.freq = whole(key, value)?;
                    if !(self.freq.min..=self.freq.max).contains(&t.freq) {
                        return Err(format!("freq must be within {}..{} Hz", self.freq.min, self.freq.max));
                    }
                }
                "rate" => t.rate = one_of(key, whole(key, value)?, &self.rates)?,
                "fft" => t.fft = one_of(key, whole(key, value)?, &FFTS)?,
                "deemph" => t.deemph = one_of(key, whole(key, value)?, &[50, 75]).map_err(|_| "deemph must be 50 (Europe) or 75 (Americas) microseconds")?,
                "listen" => t.listen = whole(key, value)?,
                "width" => width = Some(u32::try_from(whole(key, value)?).unwrap_or(0)),
                "gains" | "switches" => for (id, value) in value.as_object().ok_or_else(|| format!("{key} must be an object"))? {
                    self.front(&mut t, id, value, Some(key == "gains"))?;
                },
                flat if FLAT.contains(&flat) => self.front(&mut t, flat, value, None)?,
                _ => return Err(format!("unknown parameter: {key}")),
            }
        }
        // another mode's width means nothing here: start from the new mode's own
        t.width = t.mode.width(width.unwrap_or(if t.mode.id == now.mode.id { now.width } else { t.mode.width }))?;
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
        let mut all = json!({ "freq": t.freq, "fft": t.fft, "listen": t.listen, "deemph": t.deemph, "mode": t.mode.id, "blend": t.blend,
            "stereo": t.stereo, "width": t.width, "rate": t.rate });
        for (id, value) in self.front_end(t).into_iter().filter(|(id, _)| FLAT.contains(&id.as_str())) {
            all[id] = value;
        }
        all["gains"] = self.stages(t).collect::<Map<_, _>>().into();
        all["switches"] = self.switched(t).collect::<Map<_, _>>().into();
        all
    }
    /// What a page builds its controls from.
    pub fn limits(&self) -> Value {
        let mode = |m: &Mode| (m.id.to_owned(), json!({ "bandwidth": m.width, "min": m.min, "max": m.max, "step": m.step, "label": m.label }));
        json!({ "rates": self.rates, "freq": [self.freq.min, self.freq.max], "dc_spike": self.dc_spike, "gains": self.gains, "switches": self.switches,
            "ffts": FFTS, "audio_rate": AUDIO_RATE, "audio_channels": 2, "iq_rate": COMPOSITE_RATE, "tunes_per_second": TUNES_PER_SECOND,
            "modes": MODES.iter().map(mode).collect::<Map<_, _>>() })
    }
}
