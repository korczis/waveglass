//! What a radio takes: the record of its driver (server/driver.schema.json) as the defaults, the check
//! of a request and the limits a page builds its controls from. Another radio is another record.
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use waveglass_dsp::receiver::{reach, AUDIO_RATE, COMPOSITE_RATE};
use waveglass_profile::choice::{chooses, Choice, Place};
use waveglass_profile::{Plan, Profile, Registry};

pub const FFTS: [usize; 5] = [1024, 2048, 4096, 8192, 16384];
/// Tunings a second: a knob turned by hand; the page puts them together to about 8.
pub const TUNES_PER_SECOND: usize = 20;
/// The request fields older than `gains` and `switches`: a radio with a stage or a switch of that name
/// takes and answers both forms.
const FLAT: [&str; 3] = ["lna", "vga", "amp"];
pub use waveglass_profile::choice::Wrong;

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
    /// It puts a voltage on the antenna. Told of every switch, so that a page and the relay can tell "no" from
    /// a program that does not know the word.
    #[serde(default)]
    pub powers_antenna: bool,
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
    /// What is received and how, with nothing left open.
    pub plan: Plan,
    pub choice: Choice,
    /// In the record's order.
    pub gains: Vec<i64>,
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
fn place(rate: u32, listen: i64, freq: i64) -> Place<'static> {
    Place { rate, offset: if listen == 0 { 0 } else { listen - freq }, target: "native" }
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
    pub fn defaults(&self, all: &Registry) -> Tuning {
        let choice = all.first();
        let plan = all.plan(&choice, place(self.default_rate, 0, 0)).expect("the first profile runs as it is");
        Tuning {
            freq: 98_000_000.clamp(self.freq.min, self.freq.max), rate: self.default_rate, fft: 4096, listen: 0, plan, choice,
            gains: self.gains.iter().map(|g| g.default).collect(), switches: self.switches.iter().map(|s| s.default).collect(),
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
        let mut all = json!({ "freq": t.freq, "fft": t.fft, "listen": t.listen, "rate": t.rate });
        all.as_object_mut().into_iter().for_each(|a| a.extend(known.told(&t.choice, &t.plan)));
        for (id, value) in self.front_end(t).into_iter().filter(|(id, _)| FLAT.contains(&id.as_str())) {
            all[id] = value;
        }
        all["gains"] = self.stages(t).collect::<Map<_, _>>().into();
        all["switches"] = self.switched(t).collect::<Map<_, _>>().into();
        all
    }
    /// What a page builds its controls from.
    pub fn limits(&self, all: &Registry) -> Value {
        // the form older pages read: the profiles that have an older name
        let mode = |p: &&Profile| {
            let w = p.parameters.get("width").filter(|_| !p.aliases.is_empty())?;
            Some((p.mode().to_owned(), json!({ "bandwidth": w.default, "min": w.min, "max": w.max, "step": w.step, "label": p.label })))
        };
        json!({ "rates": self.rates, "freq": [self.freq.min, self.freq.max], "dc_spike": self.dc_spike, "gains": self.gains, "switches": self.switches,
            "ffts": FFTS, "audio_rate": AUDIO_RATE, "audio_channels": 2, "iq_rate": COMPOSITE_RATE, "tunes_per_second": TUNES_PER_SECOND,
            "modes": all.offered().iter().filter_map(mode).collect::<Map<_, _>>(),
            "registry": { "authority": all.authority(), "revision": all.revision() }, "profiles": all.offered() })
    }
}
