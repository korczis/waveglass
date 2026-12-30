//! What each radio can do: the records of `drivers/*.json`, and one's own, `<state>/drivers/*.rhai` and `*.json`.
//!
//! A driver of one's own is a script that ends with a record (server/driver.schema.json), or the record
//! itself. What it may say is decided in native/rhai/driver.rs, which the public page asks too. It is read
//! when it is asked for, so a change counts from the radio's next start.
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};
use waveglass_rhai::driver;

use crate::registry::{is_id, Radio};
use waveglass_profile::choice::chooses;

/// The two folders of records. No record is kept in memory: every question reads the files again.
pub struct Drivers {
    shipped: PathBuf,
    own: PathBuf,
}

/// The shipped records as this program was built with them, for the relay's side, which has no folder beside it.
pub const SHIPPED: [(&str, &str); 3] =
    [("hackrf", include_str!("../../drivers/hackrf.json")), ("rtlsdr", include_str!("../../drivers/rtlsdr.json")), ("sim", include_str!("../../drivers/sim.json"))];

/// What a tuning may hold, beside the choice of a receiver, that is no switch of the radio's own; anything else is
/// looked at before it goes on. `lna` and `vga` can be switches: a driver of one's own names them.
const NO_SWITCH: [&str; 9] = ["ppm", "expect", "freq", "rate", "fft", "listen", "gains", "take", "give"];

/// The short names by which a radio takes one of its own gains or switches, and nothing else (`FLAT` of
/// native/radio/tuning.rs, which this layer does not reach: tests/drivers.rs holds the two alike).
pub const SHORT: [&str; 3] = ["lna", "vga", "amp"];

/// Whether a name that a tuning says by itself is the tuning's own. It is that at every radio, also at one that has a
/// switch of that name: such a switch is meant among `switches` alone. No radio of this program describes a setting so
/// (`Record::read` in native/radio/tuning.rs).
pub fn own_word(name: &str) -> bool {
    chooses(name) || NO_SWITCH.contains(&name) || ["switches", "settings"].contains(&name)
}

/// Whether a tuning may name a switch. Most name none, and then the radio need not be asked what it has.
pub fn may_switch(update: &Value) -> bool {
    update.as_object().is_none_or(|u| u.keys().any(|k| !chooses(k) && !NO_SWITCH.contains(&k.as_str())))
}

/// What the shipped record of a driver says of a switch: whether it powers the antenna, or nothing where it has none.
fn shipped(driver: &Value, id: &Value) -> Option<bool> {
    let record: Value = SHIPPED.iter().find(|(name, _)| driver == name).and_then(|(_, text)| serde_json::from_str(text).ok())?;
    let all = record["switches"].as_array()?;
    all.iter().find(|s| s["id"] == *id).map(|s| s["powers_antenna"] == true)
}
/// Whether a switch powers the antenna, by its driver's word and by the shipped record's (`powers` in
/// proofs/Waveglass/Drivers.lean). A shipped "yes" stands, whatever a program that runs says of it. One older than the
/// word does not say it: then the shipped record does, and with none nobody can tell, which is taken for a voltage.
fn powers(driver: &Value, switch: &Value) -> bool {
    let known = shipped(driver, &switch["id"]);
    known == Some(true) || switch["powers_antenna"].as_bool().unwrap_or(known.is_none())
}

/// The word of a tuning that says on what it was judged (`judged_on`), for the radio to hold against itself.
pub const JUDGED: &str = "judged";
/// What a judgement rests on, as one hash: the driver, and what its switches and settings are said to do.
pub fn judged_on(said: &Value) -> String {
    let limits = &said["limits"];
    crate::http::digest(&json!([said["driver"]["id"], limits["switches"], limits["params"]]).to_string())
}
/// Whether what a tuning does depends on which radio takes it: it turns a switch on, names a setting, or says by itself a
/// name that is one radio's switch and another's setting, whose "off" may be the dangerous side. Only then does it rest on
/// what the radio said. A number, or "off", for a short name does not: no radio describes a setting so (`Record::read` in
/// native/radio/tuning.rs), and "off" must reach a program too old for that word. Such a program takes no other name by itself.
pub fn rests(update: &Value) -> bool {
    let on = |v: &Value| *v != json!(false);
    update["switches"].as_object().is_some_and(|all| all.values().any(on)) || update["settings"].as_object().is_some_and(|all| !all.is_empty())
        || update.as_object().into_iter().flatten().any(|(k, v)| !own_word(k) && !(SHORT.contains(&k.as_str()) && (v.is_number() || !on(v))))
}
/// Refuses a tuning that was judged on something else than what this radio, `said`, says of itself: it was meant for
/// the one that stood at this address before.
pub fn still(judged: &Value, said: &Value) -> Result<(), String> {
    if *judged == json!(judged_on(said)) { Ok(()) } else { Err("another radio answers here than the one this tuning was judged for: read its state again".into()) }
}

/// What a tuning says of the switch or setting `id`: by itself, unless that is a word of the tuning's own, and among `part`.
fn said_of<'a>(update: &'a Value, part: &str, id: &str) -> impl Iterator<Item = &'a Value> {
    [update.get(id).filter(|_| !own_word(id)), update[part].get(id)].into_iter().flatten()
}

/// What a tuning turns on that puts a voltage on the antenna.
#[derive(Debug)]
pub struct Powering<'a> {
    /// Where a tuning says it: `switches`, or `settings` for what a radio describes itself.
    pub part: &'static str,
    /// Its name there.
    pub id: &'a str,
    /// What a listener reads beside it.
    pub label: &'a str,
}

/// What this tuning says that may put a voltage on the antenna, by `said`, the status of the radio that runs: its
/// driver's file may have changed since it started. A switch, when it is turned on: anything but a plain "off" is on. A
/// setting, at any value, "off" too. Each counts by its own name, unless that is a word of the tuning's own, or among
/// `switches` or `settings`. One that the radio does not have is refused there. A
/// setting that a radio describes itself (`limits.params`) powers the antenna unless it plainly says `powers: false`.
pub fn powering<'a>(said: &'a Value, update: &Value) -> Result<Vec<Powering<'a>>, String> {
    let all = said["limits"]["switches"].as_array().ok_or("this radio does not say what its switches do, so none is changed from here")?;
    let on = |v: &Value| *v != json!(false);
    if let Some((id, _)) = update["switches"].as_object().into_iter().flatten().find(|(id, v)| on(v) && !all.iter().any(|s| s["id"] == **id)) {
        return Err(format!("this radio has no switch {id}"));
    }
    let described = said["limits"]["params"].as_array().map_or(&[][..], Vec::as_slice);
    if let Some((id, _)) = update["settings"].as_object().into_iter().flatten().find(|(id, _)| !described.iter().any(|d| d["key"] == **id)) {
        return Err(format!("this radio has no setting {id}"));
    }
    let driver = &said["driver"]["id"];
    // a switch counts when it goes on. "Off" may be the dangerous side of a setting (one that holds a voltage back), so
    // any value of it counts
    let asked = |part: &str, id: &str| said_of(update, part, id).any(|v| part == "settings" || on(v));
    let switches = all.iter().filter(|s| powers(driver, s)).map(|s| ("switches", &s["id"], &s["label"], "this switch"));
    // no shipped record describes a setting, so it is the running program's word that counts, unless the record knows the
    // name as a switch that powers the antenna. Whoever put a driver of their own on this machine is trusted with that
    // word: their program opens the device
    let settings = described.iter().filter(|d| d["powers"] != json!(false) || shipped(driver, &d["key"]) == Some(true)).map(|d| ("settings", &d["key"], &d["name"], "this setting"));
    Ok(switches.chain(settings).filter_map(|(part, id, label, unnamed)| Some(Powering { part, id: id.as_str()?, label: label.as_str().unwrap_or(unnamed) }))
        .filter(|p| asked(p.part, p.id)).collect())
}

/// What stands before a radio, and whether who sends may put a voltage on its antenna (`Gate` in
/// proofs/Waveglass/Drivers.lean, whose cases tests/drivers.rs holds this to).
#[derive(Clone, Copy, Debug)]
pub enum Gate {
    /// A server of many radios: the admin key, or none.
    Many {
        /// Whether who sends has that key.
        admin: bool,
    },
    /// The program of one radio.
    Bridge {
        /// Whether it was started with `--antenna-power`.
        allowed: bool,
    },
    /// The way from the internet: a key to it is made to be passed on in a link, so none opens it.
    Relay,
}
/// Why a tuning does not go on.
#[derive(Debug, PartialEq, Eq)]
pub enum Held {
    /// It does what may put a voltage on the antenna: the label of that.
    Powers(String),
    /// Nobody can tell what it does, and why.
    Unknown(String),
    /// It says something by itself that is no part of a tuning and that the radio does not describe.
    Stray(String),
}
impl Held {
    /// The answer to who sent it: `status` and `why`, of its label, are for what may power the antenna.
    pub fn answer(self, status: u16, why: impl FnOnce(&str) -> String) -> (u16, String) {
        match self {
            Self::Powers(label) => (status, why(&label)),
            Self::Unknown(why) => (403, why),
            Self::Stray(name) => (400, format!("unknown parameter: {name}")), // as the radio itself says it
        }
    }
}
impl Gate {
    /// Whether nothing is held here.
    pub fn open(self) -> bool {
        match self {
            Self::Many { admin } => admin,
            Self::Bridge { allowed } => allowed,
            Self::Relay => false,
        }
    }
    /// Whether the radio has to say first what its switches and settings do: most tunings name none.
    pub fn asks(self, update: &Value) -> bool {
        !self.open() && may_switch(update)
    }
    /// The tuning as it may go on to a radio that says `said` of itself. A switch may always go off, and "off" said beside
    /// "on" is what counts. Of a setting that may power the antenna only what it stands at may be sent (a page sends all it
    /// shows), and the same holds for a switch that is on; it is taken out, so nobody turns it on again behind who turned it off.
    pub fn judge(self, said: &Value, update: &Value) -> Result<Value, Held> {
        let mut out = update.clone();
        if !self.asks(update) {
            return Ok(out);
        }
        let its = powering(said, update).map_err(Held::Unknown)?;
        let named = |list: &str, key: &str, id: &str| said["limits"][list].as_array().is_some_and(|all| all.iter().any(|x| x[key] == *id));
        if let Some(id) = update.as_object().into_iter().flat_map(Map::keys).find(|k| {
            !(own_word(k) || SHORT.contains(&k.as_str()) || named("switches", "id", k) || named("params", "key", k))
        }) {
            return Err(Held::Stray(id.clone()));
        }
        for Powering { part, id, label } in its {
            let is = &said["params"][part][id];
            // 5.0 is the number 5, however either side writes it
            let number = |v: &Value| v.as_f64();
            let stands = |sent: &Value| !is.is_null() && (sent == is || (number(is).is_some() && number(sent) == number(is)) || (part == "switches" && *is == true));
            let off = part == "switches" && said_of(update, part, id).any(|v| *v == json!(false));
            if !off && !said_of(update, part, id).all(stands) {
                return Err(Held::Powers(label.to_owned()));
            }
            if let Some(its) = out.as_object_mut().filter(|_| !own_word(id)) {
                // of a switch called so as well, "off" is not lost with what the setting stands at. No record of this program
                // names both alike, but another program's may
                let off = its.remove(id) == Some(json!(false)) && named("switches", "id", id);
                if off && its.get("switches").is_none_or(Value::is_object) {
                    its.entry("switches").or_insert_with(|| json!({}))[id] = json!(false);
                }
            }
            if let Some(its) = out.get_mut(part).and_then(Value::as_object_mut) {
                its.remove(id);
                if off { // said beside "on", so the tuning has `switches`
                    its.insert(id.to_owned(), json!(false));
                }
            }
        }
        Ok(out)
    }
}

/// The texts of a folder's files that end in one of `kinds`, by their names: of two alike the first kind stands.
fn texts(dir: &Path, kinds: &[&str]) -> Vec<(String, String, String)> {
    let files: Vec<PathBuf> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|f| f.path()).collect();
    let mut all: Vec<(String, String, String)> = Vec::new();
    for kind in kinds {
        for path in files.iter().filter(|p| p.extension().is_some_and(|x| x == *kind)) {
            let Some(id) = path.file_stem().and_then(|s| s.to_str()) else { continue };
            if !all.iter().any(|(known, ..)| known == id) {
                all.extend(std::fs::read_to_string(path).ok().map(|text| (id.to_owned(), format!("{id}.{kind}"), text)));
            }
        }
    }
    all.sort();
    all
}
fn by_id(texts: &[(String, String, String)]) -> Map<String, Value> {
    texts.iter().map(|(id, _, text)| (id.clone(), text.clone().into())).collect()
}

impl Drivers {
    /// `shipped` is the repository's `drivers/`; `own` may not exist.
    pub fn new(shipped: PathBuf, own: PathBuf) -> Self {
        Self { shipped, own }
    }

    /// A shipped record as its file is now. Which switches power the antenna is this program's to say, not the file's: an
    /// import, a job and the radio itself go by that mark.
    fn known(&self, id: &str) -> Option<Value> {
        let mut record: Value = serde_json::from_slice(&std::fs::read(self.shipped.join(format!("{id}.json"))).ok()?).ok()?;
        let driver = record["match"]["driver"].clone();
        for s in record["switches"].as_array_mut().into_iter().flatten().filter(|s| shipped(&driver, &s["id"]) == Some(true)) {
            s["powers_antenna"] = json!(true);
        }
        Some(record)
    }
    fn mine(&self) -> Vec<(String, String, String)> {
        texts(&self.own, &["rhai", "json"])
    }

    /// Every record's name, the shipped ones first.
    pub fn all(&self) -> Vec<String> {
        let mut all: Vec<String> = texts(&self.shipped, &["json"]).into_iter().map(|(id, ..)| id).collect();
        let own: Vec<_> = self.mine().into_iter().map(|(id, ..)| id).filter(|id| !all.contains(id)).collect();
        all.extend(own);
        all
    }
    /// The names of those a radio of this server may have: a device that only a browser reaches is none.
    pub fn ids(&self) -> Vec<String> {
        self.all().into_iter().filter(|id| self.record(id).map_or(true, |r| r["match"].is_object())).collect()
    }

    /// Whether a radio of this server may have that driver. One of one's own that is broken it may: the radio says
    /// what is wrong, and starts once the file is mended.
    pub fn drives(&self, id: &str) -> Result<(), String> {
        let ids = self.ids();
        if ids.iter().any(|known| known == id) {
            return Ok(());
        }
        Err(match self.record(id) {
            Ok(_) => format!("the driver {id} is for a device that is no radio of a server; for a radio there is {}", ids.join(", ")),
            Err(_) if is_id(id) => format!("no driver {id}: there is {}", ids.join(", ")),
            Err(why) => why,
        })
    }

    /// The record of a driver, or why there is none.
    pub fn record(&self, id: &str) -> Result<Value, String> {
        if !is_id(id) {
            return Err(format!("{id:?} is no driver's name"));
        }
        if let Some(known) = self.known(id) {
            return Ok(known);
        }
        match self.mine().into_iter().find(|(own, ..)| own == id) {
            Some((_, file, source)) => self.held(&file, &source, driver::stored),
            None => Err(format!("no driver {id}: there is {}", self.all().join(", "))),
        }
    }

    /// The record a file makes, held to the contract; else its line and column, and what is wrong there. It asks more than
    /// a stored file needs to run ([`driver::stored`]).
    pub fn read(&self, file: &str, source: &str) -> Result<Value, String> {
        self.held(file, source, driver::read)
    }
    fn held(&self, file: &str, source: &str, by: impl Fn(&str, &str, &Map<String, Value>, &Map<String, Value>) -> Result<Value, driver::No>) -> Result<Value, String> {
        by(file, source, &by_id(&texts(&self.shipped, &["json"])), &by_id(&self.mine()))
            .map_err(|no| format!("{file}:{}:{}: {}", no.line, no.column, no.message))
    }

    /// SoapySDR's name of the hardware a driver opens: two drivers may be for one device.
    pub fn hardware(&self, id: &str) -> String {
        self.record(id).ok().and_then(|r| Some(r["match"]["driver"].as_str()?.to_owned())).unwrap_or_else(|| id.to_owned())
    }

    /// The driver for a device just found: the shipped one, else the first of one's own.
    pub fn of(&self, hardware: &str) -> Option<String> {
        self.ids().into_iter().find(|id| self.hardware(id) == hardware && self.record(id).is_ok())
    }

    /// SoapySDR's arguments that open a radio's device.
    pub fn arguments(record: &Value, radio: &Radio) -> String {
        let fixed = record["match"].as_object().into_iter().flatten().map(|(k, v)| format!("{k}={}", v.as_str().unwrap_or_default()));
        fixed.chain(radio.device.iter().map(|(k, v)| format!("{k}={v}"))).collect::<Vec<_>>().join(",")
    }
}

/// `waveglass driver ...`: what it prints, or what is wrong with the drivers of one's own, a line each.
pub fn command(drivers: &Drivers, args: &[&str]) -> Result<String, String> {
    match args {
        ["list"] => Ok(drivers.all().into_iter().map(|id| match drivers.record(&id) {
            Ok(r) => format!("{id:<16} {:<10} {:<9} {}", drivers.hardware(&id), if r["tested"] == true { "tested" } else { "untested" }, r["label"].as_str().unwrap_or_default()),
            Err(why) => format!("{id:<16} broken: {why}"),
        }).collect::<Vec<_>>().join("\n")),
        ["check"] => {
            let own = drivers.mine();
            let wrong: Vec<_> = own.iter().filter_map(|(_, file, source)| drivers.read(file, source).err()).collect();
            if wrong.is_empty() { Ok(format!("{} driver(s) of one's own, each makes a record", own.len())) } else { Err(wrong.join("\n")) }
        }
        ["check", file] => {
            let path = PathBuf::from(file);
            let name = path.file_name().and_then(|s| s.to_str()).unwrap_or_default();
            let source = std::fs::read_to_string(&path).map_err(|e| format!("{file}: {e}"))?;
            serde_json::to_string_pretty(&drivers.read(name, &source)?).map_err(|e| e.to_string())
        }
        _ => Err("waveglass driver list, or waveglass driver check [file]".into()),
    }
}
