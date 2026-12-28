//! Evaluates one band script: source in, `{"ok": value}` or `{"error": {message, line, column}}`
//! out, as JSON. A script computes data and nothing else: it has no files, no network, no clock and
//! no other script to import, and a runaway one ends at the limits below.
//!
//! Beside Rhai's own language a script has:
//!   channels(#{ from, to, step, first?, prefix? })   the channels of a raster, MHz
//!   channel(name, mhz)                               one channel
//!   segment(from, to, name)                          a part of the band
//!
//! A device protocol (ADR 0009) is composed of levels, and has:
//!   base("coding/pairs")                             another level's record, by its path; a base may be JSON
//!   compose([a, b, ...])                             merged: maps key by key, a later value wins
//!   field(name, bits) / field(name, bits, #{ ... })  the next bits of a frame
//!     digits: [0, 1, 2]                              pins of three states, two bits each: low, high, open
//!     of: [a, b]                                     which one of these the bits are
//!     high: [from, bits]                             bits elsewhere in the frame that stand above its own
//!   fixed(bits, value)                               bits that never change
//!   agree(times)                                     a check: so many rows are the same
//!   crc(width, poly, init, #{ over: [from, bits] })  a check: the remainder of these bits (pad, fold, xor)
//!   sum(width, unit, #{ over: [from, bits] })        a check: these bits added up (add, minus, lsb, pad, wrap)
//!   xor(width, #{ over })  parity(#{ over })         checks: the exclusive or of these bits; one bit (odd)
//!   lfsr(width, gen, key, #{ over })                 a check: a digest by a shift register (last, xor)
//!   check(bits)                                      where in the frame that remainder or sum stands
//!   spare(bits)                                      bits nobody here knows the meaning of
//!   one_of(bits, [a, b])                             bits that are one of these numbers
//!
//! and the panel of a device is a list of value(name), gauge(name), trend(name), lamp(name), compass(name) (panel.rs).
#![deny(missing_docs)]

pub mod contract;
pub mod driver;
pub mod panel;
pub mod record;
pub mod profile;
pub mod rules;
mod protocol;

use rhai::{Array, Dynamic, Engine, EvalAltResult, Map};
use serde_json::{json, Value};
use std::{cell::{Cell, RefCell}, rc::Rc};

const MAX_OPERATIONS: u64 = 1_000_000;
const MAX_CHANNELS: usize = 1024;
const HZ_PER_MHZ: f64 = 1e6;
const MAX_LEVELS: usize = 4;

type Answer<T> = Result<T, Box<EvalAltResult>>;

fn mhz(v: f64) -> f64 {
    (v * HZ_PER_MHZ).round() / HZ_PER_MHZ // whole hertz: a sum of steps leaves no tail of digits
}

fn float(key: &str, v: &Dynamic) -> Answer<f64> {
    v.as_float().or_else(|_| v.as_int().map(|i| i as f64)).map_err(|t| format!("{key} is a number, not {t}").into())
}

fn number(m: &Map, key: &str) -> Answer<Option<f64>> {
    m.get(key).map(|v| float(key, v)).transpose()
}

fn channel(name: &str, at: f64) -> Map {
    Map::from([("name".into(), name.into()), ("mhz".into(), mhz(at).into())])
}

fn segment(from: f64, to: f64, name: &str) -> Map {
    Map::from([("from".into(), mhz(from).into()), ("to".into(), mhz(to).into()), ("name".into(), name.into())])
}

fn channels(spec: Map) -> Answer<Array> {
    const KEYS: [&str; 5] = ["from", "to", "step", "first", "prefix"];
    if let Some(k) = spec.keys().find(|k| !KEYS.contains(&k.as_str())) {
        return Err(format!("channels knows {}, not {k}", KEYS.join(", ")).into());
    }
    let need = |k: &str| -> Answer<f64> { number(&spec, k)?.ok_or_else(|| format!("channels needs {k}").into()) };
    let (from, to, step) = (need("from")?, need("to")?, need("step")?);
    let first = number(&spec, "first")?.unwrap_or(1.0) as i64;
    let prefix = spec.get("prefix").map(|p| p.to_string()).unwrap_or_default();
    if step <= 0.0 || to < from {
        return Err("channels run upwards: step above 0, to not below from".into());
    }
    let count = ((to - from) / step + 1e-6).floor() as usize + 1;
    if count > MAX_CHANNELS {
        return Err(format!("{count} channels, more than {MAX_CHANNELS}").into());
    }
    Ok((0..count).map(|i| channel(&format!("{prefix}{}", first + i as i64), from + step * i as f64).into()).collect())
}

/// Maps merge key by key at every depth; of two other values the later one stands.
fn merge(into: &mut Map, from: Map) {
    for (k, v) in from {
        if let (Some(mut a), true) = (into.get_mut(&k).and_then(|a| a.write_lock::<Map>()), v.is_map()) {
            merge(&mut a, v.cast::<Map>());
            continue;
        }
        into.insert(k, v);
    }
}
fn compose(levels: Array) -> Answer<Map> {
    let mut out = Map::new();
    for l in levels {
        let kind = l.type_name();
        merge(&mut out, l.try_cast::<Map>().ok_or_else(|| format!("compose takes maps, not {kind}"))?);
    }
    Ok(out)
}
/// A check in the frame: its kind, its numbers and what else it states.
fn rule(kind: &str, numbers: &[(&str, i64)], more: Map) -> Map {
    let mut out = Map::from([("kind".into(), kind.into())]);
    out.extend(numbers.iter().map(|(k, v)| ((*k).into(), (*v).into())));
    out.extend(more);
    out
}
fn field(name: &str, bits: i64, more: Map) -> Answer<Map> {
    if let Some(k) = ["name", "bits", "fixed"].iter().find(|k| more.contains_key(**k)) {
        return Err(format!("field {name} states its {k} twice").into());
    }
    let mut out = Map::from([("name".into(), name.into()), ("bits".into(), bits.into())]);
    out.extend(more);
    Ok(out)
}

/// The engine of a script. `bases` are the levels `base` may name and `path` those already open;
/// `used` counts the operations of all of them together, so nesting buys no second budget; `stood` takes
/// each level a script stood on, as it was read.
fn engine(bases: Rc<Value>, path: Vec<String>, used: Rc<Cell<u64>>, stood: Rc<RefCell<Vec<Value>>>) -> Engine {
    let mut e = Engine::new();
    let count = used.clone();
    e.on_progress(move |_| {
        count.set(count.get() + 1);
        (count.get() > MAX_OPERATIONS).then(|| Dynamic::from("Too many operations"))
    });
    e.set_max_call_levels(32);
    e.set_max_expr_depths(64, 32);
    e.set_max_string_size(1 << 16);
    e.set_max_array_size(1 << 14);
    e.set_max_map_size(1 << 10);
    e.set_module_resolver(rhai::module_resolvers::DummyModuleResolver::new());
    e.register_fn("channels", channels);
    // a frequency may be written as 446 or 446.2, so the helpers take either
    e.register_fn("channel", |name: &str, at: Dynamic| -> Answer<Map> { Ok(channel(name, float("mhz", &at)?)) });
    e.register_fn("segment", |from: Dynamic, to: Dynamic, name: &str| -> Answer<Map> {
        Ok(segment(float("from", &from)?, float("to", &to)?, name))
    });
    e.register_fn("compose", compose);
    e.register_fn("field", |name: &str, bits: i64| field(name, bits, Map::new()));
    e.register_fn("field", field);
    e.register_fn("fixed", |bits: i64, value: i64| Map::from([("bits".into(), bits.into()), ("fixed".into(), value.into())]));
    e.register_fn("agree", |times: i64| Map::from([("kind".into(), "agree".into()), ("times".into(), times.into())]));
    e.register_fn("spare", |bits: i64| Map::from([("bits".into(), bits.into()), ("spare".into(), true.into())]));
    e.register_fn("one_of", |bits: i64, values: rhai::Array| Map::from([("bits".into(), bits.into()), ("of".into(), values.into())]));
    e.register_fn("sum", |width: i64, unit: i64, more: Map| rule("sum", &[("width", width), ("unit", unit)], more));
    e.register_fn("xor", |width: i64, more: Map| rule("xor", &[("width", width)], more));
    e.register_fn("parity", |more: Map| rule("parity", &[("width", 1)], more));
    e.register_fn("lfsr", |width: i64, gen: i64, key: i64, more: Map| rule("lfsr", &[("width", width), ("gen", gen), ("key", key)], more));
    e.register_fn("check", |bits: i64| Map::from([("bits".into(), bits.into()), ("check".into(), true.into())]));
    e.register_fn("crc", |width: i64, poly: i64, init: i64, more: Map| rule("crc", &[("width", width), ("poly", poly), ("init", init)], more));
    panel::register(&mut e);
    e.register_fn("base", move |name: &str| -> Answer<Dynamic> {
        let Some(source) = bases[name].as_str() else { return Err(format!("no base {name}").into()) };
        if path.iter().any(|p| p == name) {
            return Err(format!("base {name} stands on itself").into());
        }
        if path.len() == MAX_LEVELS {
            return Err(format!("more than {MAX_LEVELS} levels of bases").into());
        }
        if source.trim_start().starts_with('{') {
            let record: Value = serde_json::from_str(source).map_err(|e| format!("in base {name}: {e}"))?;
            stood.borrow_mut().push(record.clone());
            return rhai::serde::to_dynamic(record);
        }
        let within = path.iter().cloned().chain([name.to_string()]).collect();
        let level = engine(bases.clone(), within, used.clone(), stood.clone()).eval::<Dynamic>(source).map_err(|e| format!("in base {name}: {}", said(&e)))?;
        stood.borrow_mut().extend(rhai::serde::from_dynamic::<Value>(&level));
        Ok(level)
    });
    e
}

/// An error in words; one that ended on the common budget says so.
fn said(e: &EvalAltResult) -> String {
    if let EvalAltResult::ErrorTerminated(why, _) = e { why.to_string() } else { e.to_string() }
}

/// A script's value as JSON, or what is wrong with it and where.
pub fn eval(script: &str) -> Value {
    eval_on(script, Value::Null)
}
fn eval_on(script: &str, bases: Value) -> Value {
    evaluated(script, bases).0
}
/// The same, with every level the script stood on.
fn evaluated(script: &str, bases: Value) -> (Value, Vec<Value>) {
    let refused = |message: String, at: rhai::Position| json!({ "error": {
        "message": message, "line": at.line(), "column": at.position() } });
    let stood = Rc::default();
    let answer = match engine(Rc::new(bases), Vec::new(), Rc::default(), Rc::clone(&stood)).eval::<Dynamic>(script) {
        Ok(v) => match rhai::serde::from_dynamic::<Value>(&v) {
            Ok(value) => json!({ "ok": value }),
            Err(e) => refused(e.to_string(), rhai::Position::NONE),
        },
        Err(mut e) => {
            let at = e.take_position();
            refused(said(&e), at)
        }
    };
    (answer, stood.take())
}

/// One request to the protocol host:
///   { op: "record", source, bases: { path: source } }   a protocol's record, or a radio driver's
///   { op: "driver", file, source, shipped, own }        a radio driver's record, held to its contract (driver.rs)
///   { op: "decode", records, burst: { runs, hz? } }     the readings of a burst
///   { op: "examine", records, burst }                   what it is, and what each record made of it
///   { op: "rank", records, burst, most? }                the records it looks like, the likeliest first (protocol/rank.rs)
///   { op: "shape", burst }                              its pulses, their lengths and the likely keying (protocol/shape.rs)
///   { op: "encode", record, values }                    the runs of a frame
///   { op: "wrong", record, kinds }                      what is wrong with a protocol's record (record.rs)
///   { op: "proven", record }                            what its example says against it
///   { op: "admit", id, record, kinds }                  both, and the record made whole
///   { op: "collides", records }                         [id, why] of each example another record reads
///   { op: "usual", panel, fields, kinds }               the parts of a category's panel that a device can fill
///   { op: "registry", authority, shipped, own }         the receive profiles installed (profile.rs)
///   { op: "package", file, source }                     one receive profile's record
///   { op: "resolve", ...the same, request }              the plan a request comes to
///   { op: "rule", rules, name, given }                  what a profile's rules decide (rules.rs)
pub fn call(request: &str) -> Value {
    let q: Value = match serde_json::from_str(request) {
        Ok(q) => q,
        Err(e) => return json!({ "error": { "message": e.to_string() } }),
    };
    let answer = match q["op"].as_str() {
        Some("record") => return eval_on(q["source"].as_str().unwrap_or_default(), q["bases"].clone()),
        Some("driver") => return driver::answer(&q),
        Some("decode") => protocol::decode(q["records"].as_array().map(Vec::as_slice).unwrap_or(&[]), &q["burst"]),
        Some("examine") => protocol::examine(q["records"].as_array().map(Vec::as_slice).unwrap_or(&[]), &q["burst"]),
        Some("rank") => Ok(protocol::rank(q["records"].as_array().map(Vec::as_slice).unwrap_or(&[]), &q["burst"], q["most"].as_u64().unwrap_or(5) as usize)),
        Some("shape") => {
            let runs: Vec<f64> = q["burst"]["runs"].as_array().into_iter().flatten().filter_map(Value::as_f64).collect();
            Ok(protocol::shape(&runs))
        }
        Some("encode") => protocol::encode(&q["record"], &q["values"]),
        Some("wrong") => Ok(json!(record::wrong(&q["record"], &q["kinds"]))),
        Some("proven") => Ok(json!(record::proven(&q["record"]))),
        Some("admit") => Ok(record::admit(&q)),
        Some("collides") => Ok(json!(record::collides(q["records"].as_array().map(Vec::as_slice).unwrap_or(&[])))),
        Some("usual") => Ok(panel::usual(&q["panel"], q["fields"].as_array().map(Vec::as_slice).unwrap_or(&[]), &q["kinds"])),
        Some("rule") => rules::answer(&q),
        Some("package" | "registry" | "resolve") => return profile::answer(&q),
        _ => Err(format!("no operation {}", q["op"])),
    };
    match answer {
        Ok(v) => json!({ "ok": v }),
        Err(message) => json!({ "error": { "message": message } }),
    }
}

// the ABI (native/json): wg_eval takes a script, wg_call a request to the protocol host
json_abi::exports!(wg_eval => eval, wg_call => call);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_script_computes_a_plan() {
        let v = eval(r#"#{ plan: channels(#{ from: 446.00625, to: 446.19375, step: 0.0125 }) + [channel("X", 447)],
            parts: [segment(446, 447, "PMR")], one: channel("Y", 1.5), two: segment(1.0, 2, "Z") }"#);
        let plan = v["ok"]["plan"].as_array().unwrap();
        assert_eq!(plan.len(), 17);
        assert_eq!(plan[15], json!({ "name": "16", "mhz": 446.19375 }));
        assert_eq!(v["ok"]["parts"][0], json!({ "from": 446.0, "to": 447.0, "name": "PMR" }));
        let named = eval(r#"channels(#{ from: 1, to: 2, step: 0.5, first: 60, prefix: "V" })"#);
        assert_eq!(named["ok"][2], json!({ "name": "V62", "mhz": 2.0 }));
    }

    #[test]
    fn what_is_wrong_is_said_with_its_place() {
        for (script, says) in [
            ("let a = ;", "Unexpected ';'"),
            ("\n  nothing()", "Function not found"),
            ("loop {}", "Too many operations"),
            ("import \"x\" as x;", "Module not found"),
            ("channels(#{ from: 1, to: 2 })", "channels needs step"),
            ("channels(#{ from: 1, to: 2, step: \"a\" })", "step is a number"),
            ("segment(\"a\", 2, \"b\")", "from is a number"),
            ("channels(#{ from: 1, to: 2, step: 0 })", "run upwards"),
            ("channels(#{ from: 1, to: 2, step: 0.0001 })", "more than 1024"),
            ("channels(#{ from: 1, to: 2, stop: 3 })", "not stop"),
        ] {
            let e = eval(script);
            assert!(e["error"]["message"].as_str().unwrap().contains(says), "{script}: {e}");
        }
        assert_eq!(eval("\n  nothing()")["error"]["line"], 2);
        assert!(eval("|x| x")["error"]["message"].is_string() || eval("|x| x")["ok"].is_string());
    }

    #[test]
    fn a_protocol_is_composed_of_levels() {
        let record = |source: &str, bases: Value| call(&json!({ "op": "record", "source": source, "bases": bases }).to_string());
        let bases = json!({ "a": "#{ line: #{ zero: [1, 3], tolerance: 0.3 }, checks: [agree(3)] }", "b": "compose([base(\"a\"), #{ line: #{ tolerance: 0.2 } }])",
            "loop": "base(\"loop\")", "busy": "let n = 0; for i in 0..20000 { n += i; } n", "broken": "nothing()", "json": "{ \"rates\": [1, 2], \"deep\": { \"a\": 1.5 } }", "bad": "{ nothing", "c": "base(\"b\")", "d": "base(\"c\")", "e": "base(\"d\")" });
        let v = record(r#"compose([base("b"), #{ fields: [field("id", 8), field("t", 12, #{ signed: true }), fixed(4, 15)] }])"#, bases.clone());
        assert_eq!(v["ok"], json!({ "line": { "zero": [1, 3], "tolerance": 0.2 }, "checks": [{ "kind": "agree", "times": 3 }],
            "fields": [{ "name": "id", "bits": 8 }, { "name": "t", "bits": 12, "signed": true }, { "bits": 4, "fixed": 15 }] }));
        assert_eq!(record("compose([base(\"json\"), #{ deep: #{ b: true } }])", bases.clone())["ok"], json!({ "rates": [1, 2], "deep": { "a": 1.5, "b": true } }));
        for (source, says) in [("base(\"x\")", "no base x"), ("base(\"bad\")", "in base bad"), ("base(\"loop\")", "stands on itself"), ("base(\"broken\")", "in base broken"),
            ("for i in 0..100 { base(\"busy\") }", "Too many operations"), ("base(\"e\")", "more than 4 levels"), ("compose([1])", "takes maps"), ("field(\"a\", 1, #{ bits: 2 })", "states its bits twice")] {
            let e = record(source, bases.clone());
            assert!(e["error"]["message"].as_str().unwrap().contains(says), "{source}: {e}");
        }
    }

    #[test]
    fn a_check_is_its_kind_and_its_numbers() {
        let v = eval("[sum(8, 4, #{ over: [0, 8] }), xor(8, #{ over: [0, 8] }), parity(#{ odd: true }), lfsr(8, 152, 241, #{ last: true }), crc(8, 7, 0, #{ reflect: true })]");
        assert_eq!(v["ok"], json!([{ "kind": "sum", "width": 8, "unit": 4, "over": [0, 8] }, { "kind": "xor", "width": 8, "over": [0, 8] }, { "kind": "parity", "width": 1, "odd": true },
            { "kind": "lfsr", "width": 8, "gen": 152, "key": 241, "last": true }, { "kind": "crc", "width": 8, "poly": 7, "init": 0, "reflect": true }]), "{v}");
    }
    #[test]
    fn a_request_is_answered_or_refused() {
        let ask = |q: Value| call(&q.to_string());
        assert!(call("{")["error"]["message"].is_string());
        assert_eq!(ask(json!({ "op": "sing" }))["error"]["message"], "no operation \"sing\"");
        assert_eq!(ask(json!({ "op": "rank", "burst": { "runs": [500] } })), json!({ "ok": [] }));
        assert_eq!(ask(json!({ "op": "shape", "burst": { "runs": [500, 1000, 500] } }))["ok"]["pulses"], 2);
        assert_eq!(ask(json!({ "op": "decode", "records": [], "burst": { "runs": [500] } })), json!({ "ok": [] }));
        assert!(ask(json!({ "op": "encode", "record": { "fields": [{ "name": "a", "bits": 4 }] }, "values": {} }))["error"]["message"].is_string());
    }

    #[test]
    fn the_abi_carries_text_both_ways() {
        let script = "#{ a: \"če\" }";
        unsafe {
            let p = wg_alloc(script.len());
            std::ptr::copy_nonoverlapping(script.as_ptr(), p, script.len());
            let out = wg_eval(p, script.len());
            wg_free(p, script.len());
            let n = u32::from_le_bytes(*(out as *const [u8; 4])) as usize;
            let v: Value = serde_json::from_slice(std::slice::from_raw_parts(out.add(4), n)).unwrap();
            wg_free(out, n + 4);
            assert_eq!(v, json!({ "ok": { "a": "če" } }));
            let out = wg_call(script.as_ptr(), 0);
            wg_free(out, u32::from_le_bytes(*(out as *const [u8; 4])) as usize + 4);
        }
    }
}
