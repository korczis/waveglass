//! What a radio takes: the record of its driver (server/driver.schema.json) as the defaults, the check
//! of a request and the limits a page builds its controls from. Another radio is another record.
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use waveglass_dsp::receiver::{reach, AUDIO_RATE, COMPOSITE_RATE};
use waveglass_profile::choice::{chooses, Choice, Place};
use waveglass_profile::{Plan, Profile, Registry};

use crate::crystal;

/// The transform sizes a request may ask for, in samples.
pub const FFTS: [usize; 5] = [1024, 2048, 4096, 8192, 16384];
/// Tunings a second: a knob turned by hand; the page puts them together to about 8.
pub const TUNES_PER_SECOND: usize = 20;
/// The request fields older than `gains` and `switches`: a radio with a stage or a switch of that name
/// takes and answers both forms.
pub const FLAT: [&str; 3] = ["lna", "vga", "amp"];
/// The other names a tuning says by itself, here and at the gates before a radio.
pub const PARTS: [&str; 11] = ["freq", "rate", "fft", "listen", "gains", "switches", "settings", "expect", "take", "give", "judged"];
pub use waveglass_profile::choice::Wrong;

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
    /// The settings the radio describes itself (issue #127), each by its `key`; the status says them as they are. No
    /// record has any yet and the schema knows none, so a driver of one's own cannot name one either.
    #[serde(default)]
    pub params: Vec<Value>,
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
    /// It puts a voltage on the antenna. Told of every switch, so that a page and the relay can tell "no" from
    /// a program that does not know the word. A record may leave it out of an amplifier alone.
    #[serde(default)]
    pub powers_antenna: bool,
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
    /// What is received and how, with nothing left open.
    pub plan: Plan,
    /// What was asked for: the profile and the wishes the plan was made from.
    pub choice: Choice,
    /// In the record's order.
    pub gains: Vec<i64>,
    /// Whether each is on, in the record's order.
    pub switches: Vec<bool>,
    /// The correction of the device's crystal, in thousandths of a part per million ([`crate::crystal`]). It is the
    /// device's and no part of a request to a [`Record`]: the engine sets it, and it outlasts every tuning.
    pub ppb: i64,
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
fn place(rate: u32, listen: i64, freq: i64) -> Place<'static> {
    Place { rate, offset: if listen == 0 { 0 } else { listen - freq }, target: "native" }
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
    /// use waveglass_profile::Registry;
    /// use waveglass_radio::tuning::Record;
    ///
    /// let text = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../drivers/hackrf.json"));
    /// let hackrf = Record::read(&serde_json::from_str(text).unwrap()).unwrap();
    /// let profiles = Registry::shipped();
    /// let now = hackrf.defaults(&profiles);
    ///
    /// let new = hackrf.tune(&now, &json!({ "freq": 100e6, "listen": 99_100_000 }), &profiles).unwrap();
    /// assert_eq!((new.freq, new.listen, new.rate), (100_000_000, 99_100_000, now.rate));
    /// assert!(hackrf.tune(&now, &json!({ "gains": { "lna": 3 } }), &profiles).is_err()); // no step of that stage
    /// ```
    pub fn read(record: &Value) -> Result<Self, String> {
        let r = Self::deserialize(record).map_err(|e| format!("the driver's record: {e}"))?;
        if !r.rates.contains(&r.default_rate) || r.rates.iter().any(|rate| *rate == 0 || rate % COMPOSITE_RATE != 0) {
            return Err(format!("the driver's record: rates are multiples of {COMPOSITE_RATE}, default_rate one of them"));
        }
        if r.freq.min > r.freq.max {
            return Err("the driver's record: freq.min is above freq.max".into());
        }
        // "not said" is no "no": the server has asked the file, or marked a stored one, before a radio reads it
        let silent = |s: &&Value| s["setting"].is_object() && s.get("powers_antenna").is_none();
        if let Some(s) = record["switches"].as_array().into_iter().flatten().find(silent) {
            return Err(format!("the driver's record: {} does not say whether it powers the antenna (powers_antenna)", s["id"]));
        }
        // said by itself, such a name would be one radio's setting and another's gain, or a part of the tuning
        let taken = |key: &str| chooses(key) || FLAT.contains(&key) || PARTS.contains(&key);
        if let Some(d) = r.params.iter().find(|d| d["key"].as_str().is_none_or(taken)) {
            return Err(format!("the driver's record: no setting may be called {}, a tuning has a use for that name", d["key"]));
        }
        // by itself such a name would be both, and "off" for the one would be lost in the other
        if let Some(s) = r.switches.iter().find(|s| r.params.iter().any(|d| d["key"] == *s.id)) {
            return Err(format!("the driver's record: {} is a switch and a setting, each needs a name of its own", s.id));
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
    /// What a radio starts with: 98 MHz or the nearest it tunes, the first profile of `all`, listening to nothing.
    pub fn defaults(&self, all: &Registry) -> Tuning {
        let choice = all.first();
        let plan = all.plan(&choice, place(self.default_rate, 0, 0)).expect("the first profile runs as it is");
        Tuning {
            freq: 98_000_000.clamp(self.freq.min, self.freq.max), rate: self.default_rate, fft: 4096, listen: 0, plan, choice,
            gains: self.gains.iter().map(|g| g.default).collect(), switches: self.switches.iter().map(|s| s.default).collect(), ppb: 0,
        }
    }

    /// The tuning a radio's job begins with: the driver's defaults, what the radio itself starts with, then the job's
    /// own. Whatever somebody tuned before is gone, and no switch puts a voltage on the antenna, whoever turned one
    /// on: nobody may be there to turn it off. A start that no longer holds is left out. A job that names its receiver
    /// names it as it is: what the job does not say of it is that receiver's default, not what the radio is saved with
    /// (`setting` in proofs/Waveglass/Jobs.lean).
    pub fn begins(&self, start: &Value, job: &Value, all: &Registry) -> Result<Tuning, Wrong> {
        let plain = self.defaults(all);
        let mut from = self.tune(&plain, start, all).unwrap_or(plain);
        // a setting the radio describes itself, once it takes any, is cleared here as well unless it says `powers: false` (#127)
        for (switch, on) in self.switches.iter().zip(&mut from.switches) {
            *on &= !switch.powers_antenna;
        }
        if ["profile", "mode"].iter().any(|its| job.get(its).is_some()) {
            from.choice.wishes.clear();
        }
        let t = self.tune(&from, job, all)?;
        match self.switches.iter().zip(&t.switches).find(|(switch, on)| switch.powers_antenna && **on) {
            Some((switch, _)) => Err(format!("{}: no job switches this on, it can damage what is connected", switch.label).into()),
            None => Ok(t),
        }
    }

    /// `now` with what `update` asks for, every part of it checked: all of it holds, or none.
    pub fn tune(&self, now: &Tuning, update: &Value, all: &Registry) -> Result<Tuning, Wrong> {
        let update = update.as_object().ok_or("body must be a JSON object")?;
        let mut t = now.clone();
        t.choice = all.choose(&now.choice, update)?;
        for (key, value) in update {
            let about = |why: String| Wrong::from(why).at(key.as_str());
            match key.as_str() {
                its if chooses(its) => {}
                "freq" => {
                    t.freq = whole(key, value).map_err(about)?;
                    if !(self.freq.min..=self.freq.max).contains(&t.freq) {
                        return Err(about(format!("freq must be within {}..{} Hz", self.freq.min, self.freq.max)));
                    }
                }
                "rate" => t.rate = whole(key, value).and_then(|n| one_of(key, n, &self.rates)).map_err(about)?,
                "fft" => t.fft = whole(key, value).and_then(|n| one_of(key, n, &FFTS)).map_err(about)?,
                "listen" => t.listen = whole(key, value).map_err(about)?,
                "gains" | "switches" => for (id, value) in value.as_object().ok_or_else(|| about(format!("{key} must be an object")))? {
                    self.front(&mut t, id, value, Some(key == "gains")).map_err(|why| Wrong::from(why).at(format!("{key}.{id}")))?;
                },
                flat if FLAT.contains(&flat) => self.front(&mut t, flat, value, None).map_err(about)?,
                _ => return Err(about(format!("unknown parameter: {key}"))),
            }
        }
        if t.listen != 0 && !inside(t.listen, t.freq, t.rate) {
            if update.contains_key("listen") {
                return Err(Wrong::from("listen must lie inside the tuned band (centre ± 45% of the span, and 190 kHz from its edge)").at("listen"));
            }
            t.listen = 0; // a retune left the channel behind
        }
        t.plan = all.plan(&t.choice, place(t.rate, t.listen, t.freq))?;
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
    pub fn shown(&self, t: &Tuning, known: &Registry) -> Value {
        let mut all = json!({ "freq": t.freq, "fft": t.fft, "listen": t.listen, "rate": t.rate, "ppm": crystal::told(t.ppb) });
        all.as_object_mut().into_iter().for_each(|a| a.extend(known.told(&t.choice, &t.plan)));
        for (id, value) in self.front_end(t).into_iter().filter(|(id, _)| FLAT.contains(&id.as_str())) {
            all[id] = value;
        }
        all["gains"] = self.stages(t).collect::<Map<_, _>>().into();
        all["switches"] = self.switched(t).collect::<Map<_, _>>().into();
        all
    }
    /// What the switches do, and the settings the radio describes itself, if any: the part of the limits that a tuning is judged by.
    pub fn told(&self) -> Value {
        let mut told = json!({ "switches": self.switches });
        if !self.params.is_empty() {
            told["params"] = json!(self.params);
        }
        told
    }
    /// What a page builds its controls from.
    pub fn limits(&self, all: &Registry) -> Value {
        // the form older pages read: the profiles that have an older name
        let mode = |p: &&Profile| {
            let w = p.parameters.get("width").filter(|_| !p.aliases.is_empty())?;
            Some((p.mode().to_owned(), json!({ "bandwidth": w.default, "min": w.min, "max": w.max, "step": w.step, "label": p.label })))
        };
        let mut limits = json!({ "rates": self.rates, "freq": [self.freq.min, self.freq.max], "dc_spike": self.dc_spike, "gains": self.gains,
            "ffts": FFTS, "audio_rate": AUDIO_RATE, "audio_channels": 2, "iq_rate": COMPOSITE_RATE, "tunes_per_second": TUNES_PER_SECOND, "ppm": crystal::limits(),
            "modes": all.offered().iter().filter_map(mode).collect::<Map<_, _>>(),
            "registry": { "authority": all.authority(), "revision": all.revision() }, "profiles": all.offered() });
        limits.as_object_mut().into_iter().for_each(|l| l.extend(self.told().as_object().cloned().unwrap_or_default()));
        limits
    }
}
