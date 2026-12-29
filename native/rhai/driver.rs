//! A driver of one's own: the record a script or a JSON file makes, held to the one contract of every
//! driver (server/driver.schema.json). The server reads its folder with it, and the public page, as wasm, a
//! file its reader opens, so both refuse the same things with the same words and the same place.
//!
//! A script may stand on another record: `compose([base("rtlsdr"), #{ label: "Attic dongle" }])`. It
//! computes data and reaches nothing: no file, no network, no program.
use serde_json::{json, Map, Value};

use crate::contract::check;
use crate::{evaluated, profile::MAX_SOURCE};

/// What is wrong, and where in the file.
#[derive(Debug, PartialEq)]
pub struct No {
    /// What is wrong, in words for a reader.
    pub message: String,
    /// The line of the source it stands on, from 1.
    pub line: usize,
    /// The place in that line, from 1.
    pub column: usize,
}

/// The schema of a record.
pub fn schema() -> Value {
    serde_json::from_str(include_str!("../../server/driver.schema.json")).expect("the schema is JSON")
}
fn list<'a>(record: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    record[key].as_array().into_iter().flatten()
}
fn powers(s: &Value) -> bool {
    s["powers_antenna"] == true
}

/// The place of the first switch that sets something of the device and does not say whether that powers the antenna, or
/// nothing where each says it. One that sets a gain is an amplifier and may leave it out.
fn silent(r: &Value) -> Option<usize> {
    list(r, "switches").position(|s| s["setting"].is_object() && s.get("powers_antenna").is_none())
}
/// The record of a file that is stored already. One that its switch keeps silent about counts as powering the antenna, and
/// so is off at the start, until the file says otherwise: a server whose drivers are older than that demand runs on.
pub fn stored(file: &str, source: &str, shipped: &Map<String, Value>, own: &Map<String, Value>) -> Result<Value, No> {
    made(file, source, shipped, own, true)
}

/// What the schema cannot say of a record: its defaults are among what it offers, and its range is one. The error is a path and a reason.
fn sound(r: &Value) -> Result<(), (String, String)> {
    if r["freq"]["min"].as_i64() > r["freq"]["max"].as_i64() {
        return Err((".freq.min".into(), "freq.min is above freq.max".into()));
    }
    if r["kind"] != "device" && !list(r, "rates").any(|v| *v == r["default_rate"]) {
        return Err((".default_rate".into(), "default_rate is none of its rates".into()));
    }
    for (i, g) in list(r, "gains").enumerate() {
        let of = |k: &str| g[k].as_i64().unwrap_or_default();
        if of("default") < of("min") || of("default") > of("max") || (of("default") - of("min")) % of("step") != 0 {
            return Err((format!(".gains[{i}].default"), format!("the default of {} is no step of its range", g["id"])));
        }
    }
    match list(r, "switches").enumerate().find(|(_, s)| powers(s) && s["default"] == true) {
        Some((i, s)) => Err((format!(".switches[{i}].default"), format!("{} puts a voltage on the antenna, so it is off by default", s["id"]))),
        None => Ok(()),
    }
}

/// Whether `own` still says of the hardware what the records it stands on say that can do damage, and names
/// no program of its own. `known` is the shipped record of the same hardware, `guarded` every switch known
/// to put a voltage on an antenna: by its setting, which a server hands to the hardware, and by its id, which
/// the page sends to a server elsewhere, whatever its own record makes of it.
fn honest(own: &Value, known: &Value, guarded: &[Value]) -> Result<(), (String, String)> {
    if !own["library"].is_null() && own["library"] != known["library"] {
        return Err((".library".into(), "a driver of one's own names no program: leave library out".into()));
    }
    for (i, s) in list(own, "switches").enumerate() {
        if !powers(s) && guarded.iter().any(|k| k["id"] == s["id"]) {
            return Err((format!(".switches[{i}].id"), format!("{} puts a voltage on the antenna: keep powers_antenna and setting as the record it stands on has them", s["id"])));
        }
        let mut same = guarded.iter().filter(|k| k["setting"]["key"].is_string() && k["setting"]["key"] == s["setting"]["key"]).peekable();
        if same.peek().is_some() && (!powers(s) || !same.any(|k| s["setting"] == k["setting"])) {
            return Err((format!(".switches[{i}].setting"), format!("{} puts a voltage on the antenna: keep powers_antenna and setting as the record it stands on has them", s["id"])));
        }
    }
    Ok(())
}

/// The keys a source writes, each with its line and column: `key: …`, `"key": …`, `.key = …`, `["key"] = …`.
/// Comments and the other strings are skipped.
fn keys(source: &str) -> Vec<(String, usize, usize)> {
    let c: Vec<char> = source.chars().collect();
    let mut out = Vec::new();
    let (mut i, mut line, mut start) = (0, 1, 0);
    // what follows a name makes it a key
    let is_key = |mut j: usize, quoted: bool| {
        let blank = |j: &mut usize| while c.get(*j).is_some_and(|x| x.is_whitespace()) { *j += 1 };
        blank(&mut j);
        if quoted && c.get(j) == Some(&']') {
            j += 1;
            blank(&mut j);
        }
        let next = c.get(j + 1);
        match c.get(j) { Some(':') => next != Some(&':'), Some('=') => next != Some(&'=') && next != Some(&'>'), _ => false }
    };
    while i < c.len() {
        let at = i;
        let (row, column) = (line, i - start + 1);
        match c[i] {
            '\n' => { line += 1; i += 1; start = i; }
            '/' if c.get(i + 1) == Some(&'/') => while i < c.len() && c[i] != '\n' { i += 1 },
            '"' => {
                i += 1;
                while i < c.len() && c[i] != '"' {
                    if c[i] == '\\' { i += 1 }
                    if c.get(i) == Some(&'\n') { line += 1; start = i + 1 }
                    i += 1;
                }
                i += 1;
                if is_key(i, true) { out.push((c[at + 1..i - 1].iter().collect(), row, column)) }
            }
            x if x.is_alphabetic() || x == '_' => {
                while i < c.len() && (c[i].is_alphanumeric() || c[i] == '_') { i += 1 }
                if is_key(i, false) { out.push((c[at..i].iter().collect(), row, column)) }
            }
            _ => i += 1,
        }
    }
    out
}

/// Where `path` (`.gains[1].max`) is written, as near as the source shows it: a part that stands in no key,
/// because it comes from a base or is computed, leaves the place of the part before it.
fn place(source: &str, path: &str) -> (usize, usize) {
    let all = keys(source);
    let (mut from, mut skip, mut at) = (0, 0, (1, 1));
    for part in path.split(['.', '[']).filter(|p| !p.is_empty()) {
        if let Some(n) = part.strip_suffix(']').and_then(|n| n.parse().ok()) {
            skip = n;
            continue;
        }
        if let Some((i, (_, line, column))) = all.iter().enumerate().skip(from).filter(|(_, (k, ..))| k == part).nth(skip) {
            (from, at) = (i + 1, (*line, *column));
        }
        skip = 0;
    }
    at
}

/// The path in what `check` says of a record: `.gains[0].step`, with the field it does not know.
fn path_of(why: &str) -> String {
    let path = why.split([' ', ':']).next().unwrap_or_default();
    match why.split_once(" has no field \"") { Some((_, k)) => format!("{path}.{}", k.trim_end_matches('"')), None => path.into() }
}

/// The record in `file` (`attic.rhai`, `attic.json`). `shipped` and `own` are the texts of the other records
/// by their names: what a script may stand on.
pub fn read(file: &str, source: &str, shipped: &Map<String, Value>, own: &Map<String, Value>) -> Result<Value, No> {
    made(file, source, shipped, own, false)
}
fn made(file: &str, source: &str, shipped: &Map<String, Value>, own: &Map<String, Value>, stored: bool) -> Result<Value, No> {
    let no = |message: String, (line, column): (usize, usize)| No { message, line, column };
    let (id, kind) = file.rsplit_once('.').unwrap_or((file, ""));
    if !matches!(kind, "rhai" | "json") {
        return Err(no(format!("{file}: a driver is a .rhai or a .json file"), (1, 1)));
    }
    if id.is_empty() || id.len() > 32 || id.starts_with('-') || id.ends_with('-') || !id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') {
        return Err(no(format!("{file}: a driver is named after its file, in small letters, digits and dashes"), (1, 1)));
    }
    if shipped.contains_key(id) {
        return Err(no(format!("{id} is a shipped driver: give yours another name"), (1, 1)));
    }
    if source.len() > MAX_SOURCE {
        return Err(no(format!("{} bytes, more than {MAX_SOURCE}", source.len()), (1, 1)));
    }
    let (mut record, mut stood) = if kind == "json" {
        (serde_json::from_str(source).map_err(|e| {
            let said = e.to_string(); // which says the place once more
            no(said.split(" at line ").next().unwrap_or_default().into(), (e.line().max(1), e.column().max(1)))
        })?, Vec::new())
    } else {
        let mut bases = own.clone();
        bases.extend(shipped.clone());
        let (mut said, stood) = evaluated(source, bases.into());
        let e = &said["error"];
        if !e.is_null() {
            let at = |k: &str| e[k].as_u64().unwrap_or(1).max(1) as usize;
            return Err(no(e["message"].as_str().unwrap_or("it does not run").into(), (at("line"), at("column"))));
        }
        (said["ok"].take(), stood)
    };
    let found = |path: &str, why: String| no(why, place(source, path));
    let rule = schema();
    while let Some(i) = silent(&record) {
        let s = &mut record["switches"][i];
        if !stored {
            return Err(found(&format!(".switches[{i}].id"), format!("{id}: {} sets something of the device: say powers_antenna, true when it puts a voltage on the antenna and false when it does not", s["id"])));
        }
        (s["powers_antenna"], s["default"]) = (json!(true), json!(false));
    }
    // the form of its kind first: it names what is missing
    let form = &rule["oneOf"][usize::from(record["kind"] == "device")];
    for part in [&json!({ "required": rule["required"] }), form, &rule] {
        check(&record, part, "").map_err(|why| found(&path_of(&why), format!("{id}{why}")))?;
    }
    let ships: Vec<(&String, Value)> = shipped.iter().filter_map(|(k, v)| Some((k, serde_json::from_str(v.as_str()?).ok()?))).collect();
    let known = ships.iter().find(|(k, _)| record["match"]["driver"] == k.as_str()).map(|(_, r)| r.clone()).unwrap_or_default();
    stood.extend(ships.into_iter().map(|(_, r)| r));
    let guarded: Vec<Value> = stood.iter().flat_map(|r| list(r, "switches")).filter(|s| powers(s)).cloned().collect();
    sound(&record).and_then(|()| honest(&record, &known, &guarded)).map_err(|(path, why)| found(&path, format!("{id}: {why}")))?;
    Ok(record)
}

/// `driver` of the protocol host: `{ ok: record }` or `{ error: { message, line, column } }`.
pub(crate) fn answer(q: &Value) -> Value {
    let none = Map::new();
    let of = |k: &str| q[k].as_object().unwrap_or(&none);
    match read(q["file"].as_str().unwrap_or_default(), q["source"].as_str().unwrap_or_default(), of("shipped"), of("own")) {
        Ok(record) => json!({ "ok": record }),
        Err(No { message, line, column }) => json!({ "error": { "message": message, "line": line, "column": column } }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_found_where_it_is_written() {
        let source = "// label: 1\nlet s = \"a \\\" label: \";\n#{ label: 1,\n  gains: [#{ min: 0 }, #{ \"min\": 1, m: a::b }] }\nr.gains[0].step = 7; r[\"default\" ] = 2; if a == b {}\nx => 1";
        assert_eq!(keys(source).into_iter().map(|(k, l, c)| format!("{k} {l}:{c}")).collect::<Vec<_>>(),
            ["s 2:5", "label 3:4", "gains 4:3", "min 4:14", "min 4:27", "m 4:37", "step 5:12", "default 5:24"]);
        for (path, at) in [(".label", (3, 4)), (".gains[1].min", (4, 27)), (".gains[0].min", (4, 14)), (".gains[7]", (4, 3)), (".freq.max", (1, 1)), ("", (1, 1))] {
            assert_eq!(place(source, path), at, "{path}");
        }
        assert_eq!((keys("\"a\nb"), keys("\"a\nb\"\nc: 1")), (vec![], vec![("c".into(), 3, 1)]));
        assert_eq!((path_of(".a[1].b must be 1"), path_of(".a has no field \"b\""), path_of(" must have x")), (".a[1].b".into(), ".a.b".into(), "".into()));
    }
}
