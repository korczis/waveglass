//! The shipped packages, one's own beside them, and the same answers through the interface of the page.
use std::collections::BTreeMap;

use serde_json::{json, Map, Value};
use waveglass_rhai::{call, profile::{evaluate, registry, MAX_SOURCE}};

fn shipped() -> Map<String, Value> {
    [("broadcast", include_str!("../../../profiles/receive/analog/fm/broadcast/manifest.rhai")), ("voice", include_str!("../../../profiles/receive/analog/fm/voice/manifest.rhai")),
        ("am", include_str!("../../../profiles/receive/analog/am/voice/manifest.rhai")), ("spectrum", include_str!("../../../profiles/receive/analysis/spectrum/manifest.rhai")),
        ("upper", include_str!("../../../profiles/receive/analog/ssb/upper/manifest.rhai")), ("lower", include_str!("../../../profiles/receive/analog/ssb/lower/manifest.rhai"))]
        .map(|(file, source)| (file.to_owned(), evaluate(file, source, Value::Null).unwrap())).into_iter().collect()
}
const NARROW: &str = r#"compose([base("waveglass.profile.analog.fm.voice"), #{ id: "local.profile.analog.fm.voice-narrow", label: "Narrow voice", short: "NFM-N",
    parameters: #{ width: #{ max: 10000, "default": 8000 }, deviation: #{ "default": 2500 }, audio_cut: #{ "default": 3000 } } }])"#;

#[test]
fn the_shipped_profiles_keep_what_the_modes_had() {
    let r = registry("test", &shipped(), &BTreeMap::new()).unwrap();
    // the figures of native/receiver.rs before there were profiles
    for (old, default, min, max, step) in [("wfm", 220_000, 100_000, 260_000, 10_000), ("nfm", 12_000, 4_000, 16_000, 500), ("am", 10_000, 2_000, 16_000, 500), ("usb", 2_800, 1_200, 4_000, 100), ("lsb", 2_800, 1_200, 4_000, 100)] {
        let w = &r.profile(old).unwrap().parameters["width"];
        assert_eq!((w.default.as_i64(), w.min, w.max, w.step), (Some(default), Some(min), Some(max), Some(step)), "{old}");
    }
    assert_eq!(r.profile("waveglass.profile.analysis.spectrum").unwrap().gives, ["spectrum"]);
}
#[test]
fn ones_own_stands_on_a_shipped_one_and_takes_no_name_of_it() {
    let own = |s: &str| BTreeMap::from([("narrow.rhai".to_owned(), s.to_owned())]);
    let (r, before) = (registry("test", &shipped(), &own(NARROW)).unwrap(), registry("test", &shipped(), &BTreeMap::new()).unwrap());
    let p = r.profile("local.profile.analog.fm.voice-narrow").unwrap();
    assert_eq!((p.origin.as_str(), p.aliases.len(), p.presentation.quick, p.parameters["width"].min), ("test", 0, None, Some(4000)));
    assert_eq!(r.profile("nfm").unwrap().id, "waveglass.profile.analog.fm.voice");
    assert_ne!(r.revision(), before.revision());
    for (source, code, says) in [("let a = ;", "script", "narrow.rhai:1: Syntax error"), ("\n\n nothing()", "script", "narrow.rhai:3: Function not found"),
        ("loop {}", "script", "Too many operations"), ("()", "script", "says nothing"), ("#{ schema: 7 }", "unsupported_version", "schema is 1")] {
        let e = registry("test", &shipped(), &own(source)).unwrap_err();
        assert!(e[0].code == code && e[0].message.contains(says), "{source}: {e:?}");
    }
    assert_eq!(evaluate("long", &" ".repeat(MAX_SOURCE + 1), Value::Null).unwrap_err().value, json!(MAX_SOURCE + 1));
}
#[test]
fn the_page_asks_the_same_rules() {
    let ask = |op: &str, own: Value, request: Value| call(&json!({ "op": op, "authority": "test", "shipped": shipped(), "own": own, "request": request }).to_string());
    let own = json!({ "narrow.rhai": NARROW });
    let r = registry("test", &shipped(), &BTreeMap::from([("narrow.rhai".to_owned(), NARROW.to_owned())])).unwrap();
    assert_eq!(ask("registry", own.clone(), Value::Null)["ok"], r.shown());
    let wish = json!({ "profile": "local.profile.analog.fm.voice-narrow", "rate": 2_000_000, "target": "wasm", "parameters": { "width": 7000 } });
    let plan = ask("resolve", own.clone(), wish.clone());
    assert_eq!(plan["ok"], json!(r.resolve(&serde_json::from_value(wish).unwrap()).unwrap()));
    assert_eq!((plan["ok"]["parameters"]["width"]["value"].as_i64(), plan["ok"]["parameters"]["deviation"]["value"].as_i64()), (Some(7000), Some(2500)));
    let wrong = ask("resolve", own.clone(), json!({ "profile": "ssb", "rate": 2_000_000, "target": "wasm" }));
    assert_eq!((wrong["error"]["refusals"][0]["code"].as_str(), wrong["error"]["message"].as_str()), (Some("unknown_profile"), Some("no profile \"ssb\" is installed here")));
    // one package alone, as a browser puts it in
    let alone = |source: &str| call(&json!({ "op": "package", "file": "own.rhai", "source": source }).to_string());
    assert_eq!(alone(NARROW)["ok"]["id"], "local.profile.analog.fm.voice-narrow");
    assert_eq!(alone("let")["error"]["refusals"][0]["code"], "script");
    assert_eq!(ask("resolve", own, json!({}))["error"]["refusals"][0]["code"], "malformed");
}
