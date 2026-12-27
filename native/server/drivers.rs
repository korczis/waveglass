//! What each radio can do: the records of `drivers/*.json`, and one's own, `<state>/drivers/*.rhai` and `*.json`.
//!
//! A driver of one's own is a script that ends with a record (server/driver.schema.json), or the record
//! itself. What it may say is decided in native/rhai/driver.rs, which the public page asks too. It is read
//! when it is asked for, so a change counts from the radio's next start.
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};
use waveglass_rhai::driver;

use crate::registry::{is_id, Radio};

pub struct Drivers {
    shipped: PathBuf,
    own: PathBuf,
}

/// The shipped records as this program was built with them, for the relay's side, which has no folder beside it.
pub const SHIPPED: [(&str, &str); 3] =
    [("hackrf", include_str!("../../drivers/hackrf.json")), ("rtlsdr", include_str!("../../drivers/rtlsdr.json")), ("sim", include_str!("../../drivers/sim.json"))];

/// The switches among `all` that `powers` the antenna and that this tuning turns on, by their own name or among
/// `switches`. Anything but a plain "off" counts as on.
pub fn powered<'a>(all: &'a Value, update: &Value, powers: impl Fn(&Value) -> bool) -> Vec<&'a Value> {
    let on = |v: Option<&Value>| v.is_some_and(|v| *v != json!(false));
    let asked = |s: &Value| s["id"].as_str().is_some_and(|id| on(update.get(id)) || on(update["switches"].get(id)));
    all.as_array().into_iter().flatten().filter(|s| powers(s) && asked(s)).collect()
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

    fn known(&self, id: &str) -> Option<Value> {
        serde_json::from_slice(&std::fs::read(self.shipped.join(format!("{id}.json"))).ok()?).ok()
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

    /// The record of a driver, or why there is none.
    pub fn record(&self, id: &str) -> Result<Value, String> {
        if !is_id(id) {
            return Err(format!("{id:?} is no driver's name"));
        }
        if let Some(known) = self.known(id) {
            return Ok(known);
        }
        match self.mine().into_iter().find(|(own, ..)| own == id) {
            Some((_, file, source)) => self.read(&file, &source),
            None => Err(format!("no driver {id}: there is {}", self.all().join(", "))),
        }
    }

    /// The record a file makes, held to the contract; else its line and column, and what is wrong there.
    pub fn read(&self, file: &str, source: &str) -> Result<Value, String> {
        driver::read(file, source, &by_id(&texts(&self.shipped, &["json"])), &by_id(&self.mine()))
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
