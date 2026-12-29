//! The packages of receive profiles (ADR 0026): their scripts evaluated, and the registry they make.
//! A package may stand on a shipped profile by its id: `compose([base("waveglass.profile.analog.fm.voice"), ...])`.
use std::collections::BTreeMap;

use serde_json::{json, Map, Value};
use waveglass_profile::{Package, Refusal, Registry, Request};

use crate::{eval_on, rules::Rules};

/// Longer than any profile; a script is text somebody sends.
pub const MAX_SOURCE: usize = 1 << 16;

/// What a script says, or the refusal of it with its line and column.
pub fn evaluate(file: &str, source: &str, bases: Value) -> Result<Value, Refusal> {
    let no = |value: Value, message: String| Err(Refusal::new("script", file, "", value, message, "Correct the script at that place."));
    if source.len() > MAX_SOURCE {
        return no(source.len().into(), format!("{} bytes, more than {MAX_SOURCE}", source.len()));
    }
    let mut said = eval_on(source, bases);
    match said["ok"].take() {
        Value::Null => {
            let e = &said["error"];
            let message = e["message"].as_str().unwrap_or("it says nothing");
            let line = e["line"].as_u64().unwrap_or(1);
            no(json!({ "line": line, "column": e["column"].as_u64().unwrap_or(1) }), format!("{file}:{line}: {message}"))
        }
        record => {
            // a rule that will not do is refused here, where the interpreter is, and not on the air
            let texts = record["rules"].as_object().into_iter().flatten().map(|(name, text)| (name.as_str(), text.as_str().unwrap_or_default()));
            let wrong = Rules::new(texts).err().and_then(|all| all.into_iter().next());
            wrong.map_or(Ok(record.clone()), |(name, why)| Err(Refusal::new("bad_rule", file, &format!("rules.{name}"), record["rules"][&name].clone(), why, "Try the expression with the values it is given.")))
        }
    }
}
/// The shipped records as levels to stand on: by id, without the names that are theirs alone.
fn bases(shipped: &Map<String, Value>) -> Value {
    let level = |r: &Value| {
        let mut r = r.clone();
        r.as_object_mut()?.remove("aliases");
        r["presentation"].as_object_mut()?.remove("quick");
        Some((r["id"].as_str()?.to_owned(), Value::from(r.to_string())))
    };
    shipped.values().filter_map(level).collect::<Map<_, _>>().into()
}
/// The registry of the shipped records and one's own scripts, each by its file: all of it, or why not.
pub fn registry(authority: &str, shipped: &Map<String, Value>, own: &BTreeMap<String, String>) -> Result<Registry, Vec<Refusal>> {
    let bases = bases(shipped);
    let ours = shipped.iter().map(|(file, r)| Package { origin: "shipped".into(), file: file.clone(), record: Ok(r.clone()) });
    let theirs = own.iter().map(|(file, source)| Package { origin: authority.into(), file: file.clone(), record: evaluate(file, source, bases.clone()) });
    Registry::new(authority, ours.chain(theirs).collect())
}

/// `registry` and `resolve` of the protocol host: `{ ok }` or `{ error: { message, refusals } }`.
pub(crate) fn answer(q: &Value) -> Value {
    if q["op"] == "package" {
        // the record alone: who installs it asks the registry, as for any other
        return evaluate(q["file"].as_str().unwrap_or("package"), q["source"].as_str().unwrap_or_default(), bases(&waveglass_profile::shipped()))
            .map_or_else(|r| json!({ "error": { "message": r.message, "refusals": [r] } }), |v| json!({ "ok": v }));
    }
    let own = q["own"].as_object().into_iter().flatten().filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_owned()))).collect();
    let made = registry(q["authority"].as_str().unwrap_or("local"), q["shipped"].as_object().unwrap_or(&Map::new()), &own);
    let said = made.and_then(|r| {
        if q["op"] == "registry" {
            return Ok(r.shown());
        }
        let ask: Request = serde_json::from_value(q["request"].clone()).map_err(|e| vec![Refusal::new("malformed", "request", "", Value::Null, e.to_string(), "Name a profile, a rate and a target.")])?;
        r.resolve(&ask).map(|plan| json!(plan))
    });
    match said {
        Ok(v) => json!({ "ok": v }),
        Err(refusals) => json!({ "error": { "message": refusals.iter().map(|r| r.message.as_str()).collect::<Vec<_>>().join("; "), "refusals": refusals } }),
    }
}
