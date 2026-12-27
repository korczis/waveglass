//! What each radio can do: the records of `drivers/*.json`, and one's own, `<state>/drivers/*.rhai`.
//!
//! A driver of one's own is a script that ends with a record (server/driver.schema.json). It may stand
//! on another: `compose([base("rtlsdr"), #{ label: "Attic dongle" }])`. It computes data and reaches
//! nothing: no file, no network, no program. It is read when it is asked for, so a change counts from
//! the radio's next start.
use std::path::PathBuf;

use serde_json::{json, Map, Value};

use crate::contract::check;
use crate::registry::{is_id, Radio};

/// The two folders of records. No record is kept in memory: every question reads the files again.
pub struct Drivers {
    shipped: PathBuf,
    own: PathBuf,
    schema: Value,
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

/// The names in a folder of the files that end in `kind`.
fn names(dir: &PathBuf, kind: &str) -> Vec<String> {
    let files = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|f| f.path());
    let mut all: Vec<String> = files.filter(|p| p.extension().is_some_and(|x| x == kind)).filter_map(|p| Some(p.file_stem()?.to_str()?.to_owned())).collect();
    all.sort();
    all
}

fn list<'a>(record: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    record[key].as_array().into_iter().flatten()
}

/// What the schema cannot say of a record: its defaults are among what it offers, and its range is one.
fn sound(r: &Value) -> Result<(), String> {
    if !list(r, "rates").any(|v| *v == r["default_rate"]) {
        return Err("default_rate is none of its rates".into());
    }
    if r["freq"]["min"].as_i64() > r["freq"]["max"].as_i64() {
        return Err("freq.min is above freq.max".into());
    }
    for g in list(r, "gains") {
        let of = |k: &str| g[k].as_i64().unwrap_or_default();
        if of("default") < of("min") || of("default") > of("max") || (of("default") - of("min")) % of("step") != 0 {
            return Err(format!("the default of {} is no step of its range", g["id"]));
        }
    }
    let powered = |s: &&Value| s["powers_antenna"] == true && s["default"] == true;
    match list(r, "switches").find(powered) {
        Some(s) => Err(format!("{} puts a voltage on the antenna, so it is off by default", s["id"])),
        None => Ok(()),
    }
}

/// Whether `own` still says of the hardware what the shipped record `known` says that can do damage,
/// and names no program of its own.
fn honest(own: &Value, known: &Value) -> Result<(), String> {
    if !own["library"].is_null() && own["library"] != known["library"] {
        return Err("a driver of one's own names no program: leave library out".into());
    }
    for s in list(own, "switches") {
        let guarded = list(known, "switches").find(|k| k["powers_antenna"] == true && k["setting"]["key"] == s["setting"]["key"]);
        if guarded.is_some_and(|k| s["powers_antenna"] != true || s["setting"] != k["setting"]) {
            return Err(format!("{} puts a voltage on the antenna: keep powers_antenna and setting as the shipped record has them", s["id"]));
        }
    }
    Ok(())
}

impl Drivers {
    /// `shipped` is the repository's `drivers/`; `own` may not exist.
    pub fn new(shipped: PathBuf, own: PathBuf) -> Self {
        let schema = serde_json::from_str(include_str!("../../server/driver.schema.json")).expect("the schema is JSON");
        Self { shipped, own, schema }
    }

    fn known(&self, id: &str) -> Option<Value> {
        serde_json::from_slice(&std::fs::read(self.shipped.join(format!("{id}.json"))).ok()?).ok()
    }

    /// Every driver's name, the shipped ones first.
    pub fn ids(&self) -> Vec<String> {
        let mut all = names(&self.shipped, "json");
        let own: Vec<_> = names(&self.own, "rhai").into_iter().filter(|id| !all.contains(id)).collect();
        all.extend(own);
        all
    }

    /// The record of a driver, or why there is none.
    pub fn record(&self, id: &str) -> Result<Value, String> {
        if !is_id(id) {
            return Err(format!("{id:?} is no driver's name"));
        }
        if let Some(known) = self.known(id) {
            return Ok(known);
        }
        let source = std::fs::read_to_string(self.own.join(format!("{id}.rhai"))).map_err(|_| format!("no driver {id}: there is {}", self.ids().join(", ")))?;
        self.read(id, &source)
    }

    /// The record a script makes, held to the contract.
    pub fn read(&self, id: &str, source: &str) -> Result<Value, String> {
        if self.known(id).is_some() {
            return Err(format!("{id} is a shipped driver: give yours another name"));
        }
        let mut bases: Map<String, Value> = names(&self.own, "rhai").into_iter()
            .filter_map(|n| Some((n.clone(), std::fs::read_to_string(self.own.join(format!("{n}.rhai"))).ok()?.into()))).collect();
        for n in names(&self.shipped, "json") {
            bases.extend(std::fs::read_to_string(self.shipped.join(format!("{n}.json"))).ok().map(|text| (n, text.into())));
        }
        let mut said = waveglass_rhai::call(&json!({ "op": "record", "source": source, "bases": bases }).to_string());
        let e = &said["error"];
        if !e.is_null() {
            let at = if e["line"].is_u64() { format!("{}:{}", e["line"], e["column"].as_u64().unwrap_or(1)) } else { "1:1".into() };
            return Err(format!("{id}.rhai:{at}: {}", e["message"].as_str().unwrap_or("it does not run")));
        }
        let record = said["ok"].take();
        check(&record, &self.schema, id)?;
        let known = record["match"]["driver"].as_str().and_then(|h| self.known(h)).unwrap_or_default();
        sound(&record).and_then(|()| honest(&record, &known)).map_err(|why| format!("{id}: {why}"))?;
        Ok(record)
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
        ["list"] => Ok(drivers.ids().into_iter().map(|id| match drivers.record(&id) {
            Ok(r) => format!("{id:<16} {:<10} {:<9} {}", drivers.hardware(&id), if r["tested"] == true { "tested" } else { "untested" }, r["label"].as_str().unwrap_or_default()),
            Err(why) => format!("{id:<16} broken: {why}"),
        }).collect::<Vec<_>>().join("\n")),
        ["check"] => {
            let own = names(&drivers.own, "rhai");
            let wrong: Vec<_> = own.iter().filter_map(|id| if drivers.known(id).is_some() { drivers.read(id, "").err() } else { drivers.record(id).err() }).collect();
            if wrong.is_empty() { Ok(format!("{} driver(s) of one's own, each makes a record", own.len())) } else { Err(wrong.join("\n")) }
        }
        ["check", file] => {
            let path = PathBuf::from(file);
            let id = path.file_stem().and_then(|s| s.to_str()).filter(|id| is_id(id)).ok_or_else(|| format!("{file}: a driver is named after its file, in small letters, digits and dashes"))?;
            let source = std::fs::read_to_string(&path).map_err(|e| format!("{file}: {e}"))?;
            serde_json::to_string_pretty(&drivers.read(id, &source)?).map_err(|e| e.to_string())
        }
        _ => Err("waveglass driver list, or waveglass driver check [file]".into()),
    }
}
