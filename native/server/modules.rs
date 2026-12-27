//! The module of a frequency (ADR 0029): what the page shows there, asked by a program or an agent. The
//! modules are server/modules.json, written with the page's own code; the choice is the page's too
//! (src/modules.js), and tests/data/modules.jsonl and proofs/Waveglass/Modules.lean hold the two together.
//!
//! ```
//! let air = waveglass::modules::told(121.5).unwrap();
//! assert_eq!((air["module"]["id"].as_str(), air["name"].as_str()), (Some("airband"), Some("Emergency")));
//! ```
use std::sync::LazyLock;

use serde_json::{json, Value};

/// A channel, a part or a span: the closer hold has the lower grade.
const GRADES: [&str; 3] = ["channel", "part", "range"];
const RANGE: std::ops::RangeInclusive<f64> = 0.001..=10_000.0;

struct Module {
    record: Value,
    from: f64,
    to: f64,
    /// How far from its middle a channel still is that channel, Hz.
    near: f64,
    planned: bool,
    silent: bool,
    channels: Vec<(f64, String)>,
    parts: Vec<(f64, f64, String)>,
}

/// Megahertz in whole hertz, as a radio is tuned: 512.0003 * 1e6 is a hair over 512000300, and a band's own edge
/// would lie outside it.
pub fn hz(v: &Value) -> f64 {
    (v.as_f64().unwrap_or(0.0) * 1e6).round()
}
fn text(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_owned()
}
fn list(v: &Value) -> impl Iterator<Item = &Value> {
    v.as_array().into_iter().flatten()
}

impl Module {
    fn new(record: &Value) -> Self {
        let channels: Vec<(f64, String)> = list(&record["plan"]).map(|c| (hz(&c["mhz"]), text(&c["name"]))).collect();
        let parts: Vec<(f64, f64, String)> = list(&record["parts"]).map(|p| (hz(&p["from"]), hz(&p["to"]), text(&p["name"]))).collect();
        let mut all: Vec<f64> = channels.iter().map(|c| c.0).chain(parts.iter().flat_map(|p| [p.0, p.1])).collect();
        if all.is_empty() {
            all.push(hz(&record["mhz"]));
        }
        Self {
            from: all.iter().copied().fold(f64::INFINITY, f64::min),
            to: all.iter().copied().fold(f64::NEG_INFINITY, f64::max),
            near: record["width"].as_f64().unwrap_or(0.0).min(record["step"].as_f64().unwrap_or(0.0)) / 2.0,
            planned: record.get("use").is_some(),
            silent: record["audible"] != true,
            channels, parts, record: record.clone(),
        }
    }

    /// The closest hold it has on a frequency: its grade, and the channel's or the part's name.
    fn holds(&self, at: f64) -> Option<(usize, &str)> {
        if at < self.from - self.near || at > self.to + self.near {
            return None;
        }
        if let Some((_, name)) = self.channels.iter().find(|c| (c.0 - at).abs() <= self.near) {
            return Some((0, name));
        }
        if at < self.from || at > self.to {
            return None;
        }
        Some(self.parts.iter().find(|p| p.0 <= at && at <= p.1).map_or((2, ""), |p| (1, &p.2)))
    }
}

/// Written by hand first, then the closest hold, then what can be listened to. Less is better.
pub fn rank(planned: bool, grade: usize, silent: bool) -> usize {
    usize::from(planned) * 6 + 2 * grade + usize::from(silent)
}

static MODULES: LazyLock<Vec<Module>> = LazyLock::new(|| {
    let all: Value = serde_json::from_str(include_str!("../../server/modules.json")).expect("a file of server/ is JSON");
    list(&all["modules"]).map(Module::new).collect()
});

/// A tune that leaves the receiver to the frequency (`"mode": "auto"`), with the receiver of the module
/// it goes to; where none has the frequency, the radio keeps the one it has. A station the new centre leaves
/// behind is no longer listened to, so it does not choose: `inside` is the radio's own rule for that. Any other tune is as it was.
pub fn automatic(mut update: Value, now: &Value, inside: impl Fn(i64, i64, u32) -> bool) -> Value {
    if update["mode"] != "auto" {
        return update;
    }
    let hz = |key: &str| update.get(key).unwrap_or(&now[key]).as_f64().filter(|hz| *hz > 0.0);
    let reached = |listen: &f64| {
        let rate = hz("rate").map_or(0, |r| r as u32);
        update.get("listen").is_some() || hz("freq").is_none_or(|freq| inside(listen.round() as i64, freq.round() as i64, rate))
    };
    let module = hz("listen").filter(reached).or_else(|| hz("freq")).and_then(|hz| told(hz / 1e6).ok()).unwrap_or_default();
    match &module["module"]["mode"] {
        Value::Null => drop(update.as_object_mut().and_then(|u| u.remove("mode"))),
        own => update["mode"] = own.clone(),
    }
    update
}

/// The module of `mhz` and why it is that one; `module` is null where none has the frequency.
pub fn told(mhz: f64) -> Result<Value, String> {
    if !RANGE.contains(&mhz) {
        return Err("mhz must be a number from 0.001 to 10000".into());
    }
    let at = (mhz * 1e6).round();
    // the first of equals: the list of the plan has the narrowest first
    let best = MODULES.iter().filter_map(|m| m.holds(at).map(|(grade, name)| (m, grade, name))).min_by_key(|(m, grade, _)| rank(m.planned, *grade, m.silent));
    Ok(match best {
        None => json!({ "schema": "waveglass-module/1", "mhz": mhz, "by": "", "name": "", "module": null, "decoders": [] }),
        Some((m, grade, name)) => {
            let shown: Value = ["id", "label", "about", "mode", "step", "width", "card", "panels"].iter().map(|k| (k.to_string(), m.record[*k].clone())).collect();
            json!({ "schema": "waveglass-module/1", "mhz": mhz, "by": GRADES[grade], "name": name, "module": shown, "decoders": m.record["decoders"] })
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// No shipped module is without channels and parts; a script may leave both out, and it holds its one frequency.
    #[test]
    fn a_module_of_one_frequency_holds_that_one() {
        let m = Module::new(&json!({ "mhz": 14.2855, "step": 100, "width": 2800, "audible": true }));
        assert_eq!((m.from, m.to, m.near), (14_285_500.0, 14_285_500.0, 50.0));
        assert_eq!(m.holds(14_285_500.0), Some((2, "")));
        assert_eq!((m.holds(14_285_540.0), m.holds(14_285_600.0)), (None, None));
    }
}
