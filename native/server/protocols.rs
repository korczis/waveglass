//! The device protocols of this server: the shipped records and one's own, read when a radio starts and never
//! built in. One protocol is one folder, and where it stands says what it is (ADR 0030):
//!
//!   <state>/protocols/<category>/<id>/protocol.rhai    how the device sends, and what its bits say
//!   <state>/protocols/<category>/<id>/panel.rhai       what the page draws of it; left out, the category's
//!   <state>/protocols/<category>/<id>/{README.md, tests/, proof.lean}    for its author; the server reads none of it
//!   <state>/protocols/kinds.json                       what else a field may mean, beside server/kinds.json
//!
//! A script computes data and reaches nothing. A folder that does not hold is left out with its reason, and the
//! others are read: one's own mistake stops no radio. A shipped protocol is not replaced, because two servers would
//! then read one device two ways under one name.
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};
use waveglass_rhai::{call, contract::check};

use crate::registry::is_id;

/// Where a worker finds one's own.
pub const DIR_ENV: &str = "WAVEGLASS_PROTOCOLS";
/// The longest script read, in bytes.
const SCRIPT_MAX: u64 = 1 << 17;
const SCRIPT: &str = "protocol.rhai";
const PANEL: &str = "panel.rhai";
/// What else a folder may hold; the server reads none of it.
const BESIDE: [&str; 3] = ["README.md", "proof.lean", "tests"];

/// The device protocols a server reads: those it ships and those in the folder of its owner.
pub struct Protocols {
    root: PathBuf,
    own: PathBuf,
}
/// What is installed.
#[derive(Default)]
pub struct Installed {
    /// The records, as the decoder takes them.
    pub records: Vec<Value>,
    /// What each kind of reading is: its unit and its name.
    pub kinds: Value,
    /// Each folder left out, and why, a line each.
    pub left_out: Vec<String>,
}

/// The names in a folder that begin with no dot, in their order.
fn names(dir: &Path) -> Vec<String> {
    let mut all: Vec<String> = std::fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|f| f.file_name().into_string().ok()).filter(|n| !n.starts_with('.')).collect();
    all.sort();
    all
}
fn text(path: &Path) -> Result<String, String> {
    let said = |e: std::io::Error| format!("{}: {e}", path.display());
    if std::fs::metadata(path).map_err(said)?.len() > SCRIPT_MAX {
        return Err(format!("{}: longer than {SCRIPT_MAX} bytes", path.display()));
    }
    std::fs::read_to_string(path).map_err(said)
}
fn file(path: &Path) -> Result<Value, String> {
    serde_json::from_slice(&std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?).map_err(|e| format!("{}: {e}", path.display()))
}
/// A label as the name of a folder: "Nexus-TH" is nexus-th.
fn slug(label: &str) -> String {
    let words = label.split(|c: char| !c.is_ascii_alphanumeric()).filter(|w| !w.is_empty());
    words.map(str::to_ascii_lowercase).collect::<Vec<_>>().join("-")
}
/// What a script makes, or its line and what is wrong there.
fn made(name: &str, source: &str, bases: &Value) -> Result<Value, String> {
    let mut said = call(&json!({ "op": "record", "source": source, "bases": bases }).to_string());
    let e = &said["error"];
    if e.is_null() {
        return Ok(said["ok"].take());
    }
    Err(format!("{name}:{}:{}: {}", e["line"].as_u64().unwrap_or(1), e["column"].as_u64().unwrap_or(1), e["message"].as_str().unwrap_or("it does not run")))
}

/// What a check of every folder needs, read once.
struct Rules {
    bases: Value,
    schema: Value,
    kinds: Value,
}

impl Protocols {
    /// `root` is the installation; `own` may not exist.
    pub fn new(root: PathBuf, own: PathBuf) -> Self {
        Self { root, own }
    }
    /// The folder of one's own.
    pub fn dir(&self) -> &Path {
        &self.own
    }

    /// Whether there is a folder of one's own: a radio started by hand may be told of none.
    fn some(&self) -> bool {
        !self.own.as_os_str().is_empty()
    }
    fn rules(&self) -> Result<Rules, String> {
        let base = self.root.join("protocols/base");
        let mut bases = Map::new();
        for level in names(&base) {
            for id in names(&base.join(&level)).iter().filter_map(|n| n.strip_suffix(".rhai")) {
                bases.insert(format!("{level}/{id}"), text(&base.join(&level).join(format!("{id}.rhai")))?.into());
            }
        }
        let mut kinds = file(&self.root.join("server/kinds.json"))?["kinds"].take();
        let mine = self.own.join("kinds.json");
        if self.some() && mine.exists() {
            let more = file(&mine)?;
            let all = kinds.as_object_mut().ok_or("server/kinds.json names no kinds")?;
            for (name, kind) in more["kinds"].as_object().ok_or_else(|| format!("{}: it has the kinds under \"kinds\"", mine.display()))? {
                let sound = matches!(kind["type"].as_str(), Some("integer" | "number" | "boolean")) && kind["label"].is_string() && kind["order"].is_number();
                if all.contains_key(name) || !sound {
                    return Err(format!("{}: {name} is a shipped kind, or lacks its label, its order or a type of integer, number or boolean", mine.display()));
                }
                all.insert(name.clone(), kind.clone());
            }
        }
        Ok(Rules { bases: bases.into(), schema: file(&self.root.join("server/protocol.schema.json"))?, kinds })
    }

    /// The record of one folder, held to every rule a shipped one is.
    fn folder(&self, dir: &Path, rules: &Rules) -> Result<Value, String> {
        let part = |p: Option<&Path>| p.and_then(Path::file_name).and_then(|n| n.to_str()).unwrap_or_default().to_owned();
        let (id, category) = (part(Some(dir)), part(dir.parent()));
        if !is_id(&id) {
            return Err(format!("{id:?} is no protocol's name: small letters, digits and dashes"));
        }
        if let Some(other) = names(dir).into_iter().find(|n| ![SCRIPT, PANEL].contains(&n.as_str()) && !BESIDE.contains(&n.as_str())) {
            return Err(format!("{other} has no place here: a protocol is {SCRIPT} and {PANEL}, with {} beside them", BESIDE.join(", ")));
        }
        let mut record = made(SCRIPT, &text(&dir.join(SCRIPT))?, &rules.bases)?;
        let panel = dir.join(PANEL);
        if panel.exists() {
            if !record["panel"].is_null() {
                return Err(format!("its panel stands twice: in {SCRIPT} and in {PANEL}"));
            }
            record["panel"] = made(PANEL, &text(&panel)?, &rules.bases)?;
        }
        check(&record, &rules.schema, "the protocol")?;
        let said = |k: &str| record[k].as_str().unwrap_or_default();
        if said("category") != category {
            return Err(format!("its category is {}, so it stands in {0}/{id}/ and not in {category}/", said("category")));
        }
        if slug(said("label")) != id {
            return Err(format!("the protocol {:?} stands in a folder named {}", said("label"), slug(said("label"))));
        }
        if record["radio"]["kind"] != "ook" {
            return Err("a protocol of one's own is keyed on and off: the others have receivers of their own".into());
        }
        if record["panel"].is_null() {
            let level = &rules.bases[format!("panel/{category}")];
            let usual = level.as_str().map(|source| made(&format!("panel/{category}"), source, &rules.bases)).transpose()?.unwrap_or_default();
            let fits = call(&json!({ "op": "usual", "panel": usual, "fields": record["fields"], "kinds": rules.kinds }).to_string())["ok"].take();
            if fits.is_null() {
                record.as_object_mut().map(|r| r.remove("panel"));
            } else {
                record["panel"] = fits;
            }
        }
        let mut told = call(&json!({ "op": "admit", "id": id, "record": record, "kinds": rules.kinds }).to_string())["ok"].take();
        let wrong: Vec<&str> = told["wrong"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
        if !wrong.is_empty() {
            return Err(wrong.join("; "));
        }
        let mut whole = told["record"].take();
        let sent = call(&json!({ "op": "encode", "record": whole, "values": whole["example"]["values"] }).to_string());
        whole["example"]["runs"] = sent["ok"]["runs"].clone(); // as the build gives the shipped ones theirs
        whole["origin"] = json!("own");
        Ok(whole)
    }

    /// Every protocol there is, the shipped ones first. Without the shipped ones there is no reader of devices.
    pub fn read(&self) -> Result<Installed, String> {
        let shipped = file(&self.root.join("server/protocols.json"))?["protocols"].take();
        let mut all = Installed { records: shipped.as_array().cloned().unwrap_or_default(), ..Default::default() };
        let rules = match self.rules() {
            Ok(rules) => rules,
            Err(why) => {
                // a list of kinds that does not hold leaves out what is one's own, and nothing else
                all.kinds = file(&self.root.join("server/kinds.json"))?["kinds"].take();
                all.left_out.push(why);
                return Ok(all);
            }
        };
        let categories = if self.some() { names(&self.own) } else { Vec::new() };
        for category in categories.into_iter().filter(|c| self.own.join(c).is_dir()) {
            for id in names(&self.own.join(&category)) {
                let at = format!("{category}/{id}");
                match self.folder(&self.own.join(&at), &rules).and_then(|r| fits(&all.records, r)) {
                    Ok(record) => all.records.push(record),
                    Err(why) => all.left_out.push(format!("{at}: {why}")),
                }
            }
        }
        all.kinds = rules.kinds;
        Ok(all)
    }

    /// What /api/protocols answers.
    pub fn shown(&self) -> Result<Value, String> {
        let all = self.read()?;
        Ok(json!({ "about": "The device protocols this server reads: the shipped ones, and one's own with the origin \"own\".",
            "protocols": all.records, "kinds": all.kinds, "left_out": all.left_out }))
    }
}

/// `record` beside those installed: a name of its own, and an example that no other record reads as its own device.
fn fits(installed: &[Value], record: Value) -> Result<Value, String> {
    if installed.iter().any(|r| r["id"] == record["id"]) {
        return Err("there is a protocol of this name already".into());
    }
    // a shipped record cannot name one it does not know: whom the new one calls its rival calls it one too
    let mut all = installed.to_vec();
    for r in all.iter_mut().filter(|r| record["rivals"].as_array().is_some_and(|x| x.contains(&r["id"]))) {
        let mut rivals = r["rivals"].as_array().cloned().unwrap_or_default();
        rivals.push(record["id"].clone());
        r["rivals"] = rivals.into();
    }
    all.push(record);
    let said = call(&json!({ "op": "collides", "records": all }).to_string())["ok"].take();
    let wrong: Vec<String> = said.as_array().into_iter().flatten().map(|c| format!("{}: {}", c[0].as_str().unwrap_or_default(), c[1].as_str().unwrap_or_default())).collect();
    if !wrong.is_empty() {
        return Err(format!("{}: name it in rivals, or tell the two apart", wrong.join("; ")));
    }
    all.pop().ok_or_else(String::new)
}

/// `waveglass protocol ...`: what it prints, or what is wrong with the protocols of one's own, a line each.
pub fn command(protocols: &Protocols, args: &[&str]) -> Result<String, String> {
    match args {
        ["list"] => {
            let all = protocols.read()?;
            let line = |r: &Value| format!("{:<24} {:<9} {:<8} {}", r["id"].as_str().unwrap_or_default(), r["category"].as_str().unwrap_or_default(), r["origin"].as_str().unwrap_or("shipped"), r["label"].as_str().unwrap_or_default());
            Ok(all.records.iter().map(line).chain(all.left_out.iter().map(|why| format!("left out: {why}"))).collect::<Vec<_>>().join("\n"))
        }
        ["check"] => {
            let all = protocols.read()?;
            let own = all.records.iter().filter(|r| r["origin"] == "own").count();
            if all.left_out.is_empty() { Ok(format!("{own} protocol(s) of one's own, each is read")) } else { Err(all.left_out.join("\n")) }
        }
        ["check", dir] => {
            let dir = std::fs::canonicalize(dir).map_err(|e| format!("{dir}: {e}"))?;
            let record = protocols.folder(&dir, &protocols.rules()?)?;
            let others: Vec<Value> = protocols.read()?.records.into_iter().filter(|r| !(r["origin"] == "own" && r["id"] == record["id"])).collect();
            serde_json::to_string_pretty(&fits(&others, record)?).map_err(|e| e.to_string())
        }
        _ => Err("waveglass protocol list, or waveglass protocol check [folder]".into()),
    }
}
