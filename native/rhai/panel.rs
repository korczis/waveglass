//! The panel of a device: which of the things it says are drawn, and how. A panel is a list of parts, made by a
//! script (`panel.rhai` of a protocol, or the level `panel/<category>` where it has none):
//!
//!   value(name)      the number or the word, large
//!   gauge(name)      where a number stands between the ends of its range
//!   trend(name)      its last readings as a line
//!   lamp(name)       a yes or a no
//!   compass(name)    a direction
//!
//! A part names a field by its name in server/kinds.json. What a device says and no part shows is listed under
//! the panel by whoever draws it, so a panel can leave nothing out unseen.
use rhai::{Engine, Map};
use serde_json::{json, Value};

/// The parts there are.
pub const PARTS: [&str; 5] = ["value", "gauge", "trend", "lamp", "compass"];
/// The most parts a panel has.
const MOST: usize = 12;

/// Gives a script the parts.
pub(crate) fn register(e: &mut Engine) {
    for part in PARTS {
        e.register_fn(part, move |name: &str| Map::from([("show".into(), part.into()), ("of".into(), name.into())]));
    }
}

/// Why `part` cannot show the field `f` of the kind `kind`, or nothing.
fn unfit(show: &str, f: &Value, kind: &Value) -> Option<String> {
    let number = matches!(kind["type"].as_str(), Some("integer" | "number"));
    let ends = ["min", "max"].iter().all(|k| f[*k].is_number() || kind[*k].is_number());
    let needs = match show {
        "value" => return None,
        "gauge" if !(number && ends) => "a number with a lowest and a highest value",
        "trend" if !number => "a number",
        "lamp" if kind["type"] != "boolean" => "a yes or a no",
        "compass" if kind["unit"] != "°" => "a direction in degrees",
        _ => return None,
    };
    Some(format!("{show} shows {needs}, which {} is not", f["name"].as_str().unwrap_or_default()))
}

/// What is wrong with a panel for a device that says `fields`, each thing in one sentence.
pub fn wrong(panel: &Value, fields: &[Value], kinds: &Value) -> Vec<String> {
    let Some(parts) = panel.as_array() else { return vec!["a panel is a list of parts".into()] };
    let mut out = Vec::new();
    if parts.is_empty() || parts.len() > MOST {
        out.push(format!("a panel has 1 to {MOST} parts, not {}", parts.len()));
    }
    for (i, part) in parts.iter().enumerate() {
        let (show, of) = (part["show"].as_str().unwrap_or_default(), part["of"].as_str().unwrap_or_default());
        let whole = PARTS.contains(&show) && part.as_object().is_some_and(|p| p.len() == 2);
        let field = fields.iter().find(|f| f["name"] == of && !of.is_empty());
        match field {
            _ if !whole => out.push(format!("panel[{i}] is one of {}, each of a field's name", PARTS.join(", "))),
            None => out.push(format!("panel[{i}] shows {of}, which this device does not say")),
            Some(_) if kinds[of]["personal"] == true => out.push(format!("panel[{i}] shows {of}, which is never given out")),
            Some(_) if parts[..i].contains(part) => out.push(format!("panel[{i}] is there twice")),
            Some(f) => out.extend(unfit(show, f, &kinds[of]).map(|why| format!("panel[{i}]: {why}"))),
        }
    }
    out
}

/// The panel of a category, for a device that has none of its own: the parts it can fill, in their order; and
/// each field no part shows is not lost, since whoever draws the panel lists it. Null when no part fits.
pub fn usual(level: &Value, fields: &[Value], kinds: &Value) -> Value {
    let fits = |part: &&Value| wrong(&json!([part]), fields, kinds).is_empty();
    let parts: Vec<Value> = level.as_array().into_iter().flatten().filter(fits).cloned().collect();
    if parts.is_empty() { Value::Null } else { parts.into() }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds() -> Value {
        json!({ "id": { "type": "integer", "personal": true }, "temperature": { "type": "number", "min": -50, "max": 80 }, "rain": { "type": "number", "min": 0 },
            "wind_from": { "type": "number", "unit": "°", "min": 0, "max": 360 }, "battery_ok": { "type": "boolean" }, "callsign": { "type": "string" } })
    }
    fn fields() -> Vec<Value> {
        ["id", "temperature", "rain", "wind_from", "battery_ok", "callsign"].map(|n| json!({ "name": n, "bits": 8 })).to_vec()
    }
    fn made(script: &str) -> Value {
        crate::eval(script)["ok"].clone()
    }

    #[test]
    fn a_script_makes_the_parts_and_each_shows_what_it_can() {
        let panel = made(r#"[gauge("temperature"), trend("temperature"), value("rain"), compass("wind_from"), lamp("battery_ok"), value("callsign")]"#);
        assert_eq!(panel[0], json!({ "show": "gauge", "of": "temperature" }));
        assert_eq!(wrong(&panel, &fields(), &kinds()), Vec::<String>::new());
    }

    #[test]
    fn what_a_panel_cannot_show_is_said() {
        for (script, says) in [
            ("1", "a panel is a list of parts"),
            ("[]", "1 to 12 parts, not 0"),
            ("[1]", "panel[0] is one of value, gauge"),
            (r#"[#{ show: "value", of: "rain", more: 1 }]"#, "panel[0] is one of value"),
            (r#"[value("humidity")]"#, "shows humidity, which this device does not say"),
            (r#"[value("")]"#, "which this device does not say"),
            (r#"[value("id")]"#, "shows id, which is never given out"),
            (r#"[value("rain"), value("rain")]"#, "panel[1] is there twice"),
            (r#"[gauge("rain")]"#, "gauge shows a number with a lowest and a highest value, which rain is not"),
            (r#"[trend("callsign")]"#, "trend shows a number, which callsign is not"),
            (r#"[lamp("rain")]"#, "lamp shows a yes or a no"),
            (r#"[compass("rain")]"#, "compass shows a direction in degrees"),
        ] {
            let said = wrong(&made(script), &fields(), &kinds()).join(" | ");
            assert!(said.contains(says), "{script}: {said}");
        }
        // a record may give a field an end that its kind has not
        let f = [json!({ "name": "rain", "max": 100 })];
        assert_eq!(wrong(&made(r#"[gauge("rain")]"#), &f, &kinds()), Vec::<String>::new());
    }

    #[test]
    fn the_usual_panel_keeps_the_parts_a_device_can_fill() {
        let level = made(r#"[gauge("temperature"), gauge("rain"), lamp("battery_ok"), value("id")]"#);
        assert_eq!(usual(&level, &fields(), &kinds()), json!([{ "show": "gauge", "of": "temperature" }, { "show": "lamp", "of": "battery_ok" }]));
        assert_eq!(usual(&level, &[], &kinds()), Value::Null);
    }
}
