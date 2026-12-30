//! What a stranger to the antenna's voltage may ask, for each program that answers a tuning (front.rs, web.rs,
//! remote.rs): a radio with nothing but switches that power the antenna, under every name a tuning reads.
#![allow(dead_code)] // each test program takes what it needs
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

pub const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
/// The names a tuning reads as something else, those it takes beside `switches`, and one of its own. One called
/// `switches` stands alone: every request with that word would name it.
pub const NAMES: [&str; 21] = ["ppm", "volts", "amp", "lna", "vga", "freq", "rate", "fft", "listen", "expect", "take", "give", "gains", "settings",
    "mode", "profile", "parameters", "width", "stereo", "blend", "deemph"];

/// The simulated radio, each of whose switches says that it powers the antenna.
pub fn record() -> Value {
    of(&NAMES)
}
pub fn of(names: &[&str]) -> Value {
    let mut sim: Value = serde_json::from_str(include_str!("../../../../drivers/sim.json")).unwrap();
    sim["switches"] = names.iter().map(|id| json!({ "id": id, "label": format!("Supply {id}"), "default": false, "powers_antenna": true, "gain": { "element": "AMP", "on": 14, "off": 0 } })).collect();
    sim
}
/// The same with every switch on from the start, as only a record in this repository could have it.
pub fn lit(names: &[&str]) -> Value {
    let mut sim = of(names);
    sim["switches"].as_array_mut().unwrap().iter_mut().for_each(|s| s["default"] = json!(true));
    sim
}
/// A root for the program itself whose simulated radio is `record`; everything else is the repository's.
pub fn root(name: &str, record: &Value) -> PathBuf {
    let at = std::env::temp_dir().join(format!("waveglass-volts-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&at);
    std::fs::create_dir_all(at.join("drivers")).unwrap();
    std::fs::write(at.join("drivers/sim.json"), record.to_string()).unwrap();
    for part in ["server", "bands", "allocations", "profiles", "protocols", "sim"] {
        std::os::unix::fs::symlink(Path::new(ROOT).canonicalize().unwrap().join(part), at.join(part)).unwrap();
    }
    at
}

/// The bodies, as a program would send them: some are no JSON object, and some say a thing twice.
pub fn asks() -> Vec<String> {
    let mut all = Vec::new();
    for id in NAMES {
        for on in ["true", "1", "\"true\"", "\"on\"", "null", "0", "\"false\"", "[]", "{}"] {
            all.push(format!(r#"{{"{id}":{on}}}"#));
            all.push(format!(r#"{{"switches":{{"{id}":{on}}}}}"#));
        }
        all.push(format!(r#"{{"gains":{{"{id}":14}}}}"#));
        all.push(format!(r#"{{"gains":{{"{id}":true}}}}"#));
        all.push(format!(r#"{{"parameters":{{"{id}":true}}}}"#));
        all.push(format!(r#"{{"settings":{{"{id}":true}}}}"#));
        all.push(format!(r#"{{"params":{{"switches":{{"{id}":true}}}}}}"#));
        all.push(format!(r#"{{"{id}":false,"switches":{{"{id}":true}}}}"#));
        all.push(format!(r#"{{"{id}":true,"switches":{{"{id}":false}}}}"#));
        all.push(format!(r#"{{"switches":{{"{id}":true}},"switches":{{"{id}":false}}}}"#));
        all.push(format!(r#"{{"switches":{{"{id}":false}},"switches":{{"{id}":true}}}}"#));
        all.push(format!(r#"{{"switches":{{"{id}":false,"{id}":true}}}}"#));
        all.push(format!(r#"{{"freq":98000000,"mode":"auto","switches":{{"{id}":true}}}}"#));
        all.push(format!(r#"{{"take":"page","switches":{{"{id}":true}}}}"#));
    }
    for odd in ["Volts", "VOLTS", "volts ", " volts", "volts\\u0000", "\\u0076olts", "switches.volts", "/switches/volts"] {
        all.push(format!(r#"{{"{odd}":true}}"#));
        all.push(format!(r#"{{"switches":{{"{odd}":true}}}}"#));
    }
    all.extend([r#"{"switches":["volts"]}"#, r#"{"switches":"volts"}"#, r#"{"switches":true}"#, r#"{"switches":null}"#, r#"{"switches":[{"volts":true}]}"#, r#"{"switches":[["volts",true]]}"#,
        r#"{"Switches":{"volts":true}}"#, r#"{"\u0073witches":{"volts":true}}"#, r#"[{"volts":true}]"#, r#"["volts"]"#, "true", "null", r#""volts""#, r#"{"volts":true"#, "volts=true"].map(String::from));
    all
}
/// The switches that are on, by what `/api/params` says.
pub fn on(params: &Value) -> Vec<String> {
    let all = params["switches"].as_object().unwrap_or_else(|| panic!("{params}"));
    assert!(!all.is_empty(), "it is this radio: {params}");
    all.iter().filter(|(_, v)| **v != json!(false)).map(|(k, _)| k.clone()).collect()
}
/// Asks each and holds that nothing came on. `ask` answers the status and the words, and `params` the tuning.
pub fn none_gets_through(ask: impl Fn(&str) -> (u16, Value), params: impl Fn() -> Value) {
    for body in asks() {
        let (status, why) = loop {
            let (status, why) = ask(&body);
            if status != 429 { break (status, why) }
            std::thread::sleep(std::time::Duration::from_millis(100)); // only so many tunings a second
        };
        let now = params();
        assert_eq!(on(&now), Vec::<String>::new(), "{body} answered {status} {why}");
    }
}
/// Each way to say "off" that a tuning has room to misread, with the switch it is meant for: a name that is a part of
/// the tuning too, and one said twice, where "off" is what counts.
pub const OFFS: [(&str, &str); 10] = [
    ("ppm", r#"{"ppm":0,"switches":{"ppm":false}}"#),
    ("rate", r#"{"rate":2000000,"switches":{"rate":false}}"#), ("freq", r#"{"switches":{"freq":false},"freq":98000000}"#),
    ("fft", r#"{"fft":4096,"switches":{"fft":false}}"#), ("listen", r#"{"listen":0,"switches":{"listen":false}}"#),
    ("mode", r#"{"mode":"am","switches":{"mode":false}}"#), ("volts", r#"{"volts":false,"switches":{"volts":true}}"#),
    ("deemph", r#"{"switches":{"deemph":false},"deemph":50}"#), ("amp", r#"{"amp":true,"switches":{"amp":false}}"#),
    ("lna", r#"{"switches":{"lna":true},"lna":false}"#),
];
/// Every switch is on. What stands may be sent along and stays, each "off" comes through, and none comes on again.
pub fn off_gets_through(ask: impl Fn(&str) -> (u16, Value), params: impl Fn() -> Value) {
    let asked = |body: &str| loop {
        let (status, why) = ask(body);
        if status != 429 { break (status, why) }
        std::thread::sleep(std::time::Duration::from_millis(100));
    };
    for (id, off) in OFFS {
        assert!(on(&params()).contains(&id.to_owned()), "{id} is on");
        let along = format!(r#"{{"freq":98000000,"switches":{{"{id}":true}}}}"#);
        let (status, why) = asked(&along);
        assert_eq!((status, on(&params()).contains(&id.to_owned())), (200, true), "{along}: {why}");
        let (status, why) = asked(off);
        assert_eq!((status, on(&params()).contains(&id.to_owned())), (200, false), "{off}: {why}");
        let (status, why) = asked(&along);
        assert_eq!((status == 200, on(&params()).contains(&id.to_owned())), (false, false), "{along}: {why}");
    }
}
