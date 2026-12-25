//! Evaluates one band script: source in, `{"ok": value}` or `{"error": {message, line, column}}`
//! out, as JSON. A script computes data and nothing else: it has no files, no network, no clock and
//! no other script to import, and a runaway one ends at the limits below.
//!
//! Beside Rhai's own language a script has:
//!   channels(#{ from, to, step, first?, prefix? })   the channels of a raster, MHz
//!   channel(name, mhz)                               one channel
//!   segment(from, to, name)                          a part of the band
use rhai::{Array, Dynamic, Engine, EvalAltResult, Map};
use serde_json::{json, Value};

const MAX_OPERATIONS: u64 = 1_000_000;
const MAX_CHANNELS: usize = 1024;
const HZ_PER_MHZ: f64 = 1e6;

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

fn engine() -> Engine {
    let mut e = Engine::new();
    e.set_max_operations(MAX_OPERATIONS);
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
    e
}

/// A script's value as JSON, or what is wrong with it and where.
pub fn eval(script: &str) -> Value {
    let refused = |message: String, at: rhai::Position| json!({ "error": {
        "message": message, "line": at.line(), "column": at.position() } });
    match engine().eval::<Dynamic>(script) {
        Ok(v) => match rhai::serde::from_dynamic::<Value>(&v) {
            Ok(value) => json!({ "ok": value }),
            Err(e) => refused(e.to_string(), rhai::Position::NONE),
        },
        Err(mut e) => {
            let at = e.take_position();
            refused(e.to_string(), at)
        }
    }
}

// ---- the ABI: the caller allocates, writes the script, and reads back a length and the bytes -----

/// Room for `len` bytes, for the caller to write a script into.
#[no_mangle]
pub extern "C" fn wg_alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// Gives back what wg_alloc or wg_eval returned.
///
/// # Safety
/// `ptr` and `len` are those of one earlier wg_alloc, or of wg_eval's answer with its 4-byte head.
#[no_mangle]
pub unsafe extern "C" fn wg_free(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

/// Evaluates the UTF-8 script at `ptr`: the answer's length (u32, little endian), then its JSON.
///
/// # Safety
/// `ptr` points to `len` bytes that wg_alloc returned and the caller wrote.
#[no_mangle]
pub unsafe extern "C" fn wg_eval(ptr: *const u8, len: usize) -> *mut u8 {
    let script = String::from_utf8_lossy(std::slice::from_raw_parts(ptr, len));
    let answer = eval(&script).to_string().into_bytes();
    let mut out = (answer.len() as u32).to_le_bytes().to_vec();
    out.extend(answer);
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}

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
        }
    }
}
