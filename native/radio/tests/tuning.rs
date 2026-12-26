//! What a request may set, on the shipped records.
use serde_json::{json, Value};
use waveglass_radio::tuning::{inside, Record, Tuning};

fn raw(name: &str) -> Value {
    let path = format!("{}/../../drivers/{name}.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}
fn record(name: &str) -> Record {
    Record::read(&raw(name)).unwrap()
}
fn all(r: &Record, now: &Tuning, updates: &[Value]) -> Vec<String> {
    updates.iter().map(|u| r.tune(now, u).err().unwrap_or_else(|| "taken".into())).collect()
}

#[test]
fn the_defaults_are_the_records_and_are_answered_in_both_forms() {
    let hackrf = record("hackrf");
    let shown = hackrf.shown(&hackrf.defaults());
    assert_eq!(shown, json!({ "freq": 98_000_000, "fft": 4096, "listen": 0, "deemph": 50, "mode": "wfm", "blend": true, "stereo": true, "width": 220_000,
        "settings": { "width": 220_000.0, "deemphasis": 50.0, "stereo": 1.0, "blend": 1.0 },
        "rate": 8_000_000, "lna": 24, "vga": 20, "amp": false, "gains": { "lna": 24, "vga": 20 }, "switches": { "amp": false } }));
    let rtl = record("rtlsdr");
    assert_eq!((rtl.driver(), rtl.shown(&rtl.defaults())["gains"].clone()), ("rtlsdr", json!({ "tuner": 30 })));
    assert!(rtl.shown(&rtl.defaults())["tuner"].is_null(), "a name of its own is in `gains` alone");
    let limits = rtl.limits();
    assert_eq!(limits["gains"][0], json!({ "id": "tuner", "label": "Tuner gain", "min": 0, "max": 49, "step": 1, "default": 30 }));
    assert_eq!((&limits["freq"], &limits["modes"]["nfm"]["step"]), (&json!([24_000_000, 1_766_000_000]), &json!(500)));
}

#[test]
fn everything_asked_for_is_taken_together() {
    let r = record("hackrf");
    let t = r.tune(&r.defaults(), &json!({ "freq": "98.5e6", "rate": 4e6, "fft": 1024, "deemph": 75, "listen": 99_100_000.4, "mode": "nfm", "width": 8_700,
        "blend": false, "stereo": false, "lna": 16, "gains": { "vga": 30 }, "switches": { "amp": true } })).unwrap();
    assert_eq!((t.freq, t.rate, t.fft, t.listen, t.mode.id, t.width()), (98_500_000, 4_000_000, 1024, 99_100_000, "nfm", 8_500));
    let shown = r.shown(&t);
    assert_eq!((&shown["deemph"], &shown["blend"], &shown["stereo"]), (&json!(75), &json!(false), &json!(false)), "the older fields are the broadcast mode's, whichever is on");
    assert_eq!((&t.gains[..], &t.switches[..]), (&[16, 30][..], &[true][..]));
    assert_eq!(serde_json::Value::from(r.front_end(&t)), json!({ "lna": 16, "vga": 30, "amp": true }));
    assert!(r.tune(&t, &json!({ "amp": false })).unwrap().switches == [false]);
}

#[test]
fn each_refusal_says_what_would_be_taken() {
    let (r, rtl) = (record("hackrf"), record("rtlsdr"));
    assert_eq!(all(&r, &r.defaults(), &[json!([]), json!({ "nope": 1 }), json!({ "freq": 9 }), json!({ "freq": "x" }), json!({ "freq": "inf" }), json!({ "rate": 1 }), json!({ "rate": -1 }), json!({ "fft": 1000 }),
        json!({ "deemph": 60 }), json!({ "blend": 1 }), json!({ "mode": 3 }), json!({ "width": -4 }), json!({ "gains": 3 }), json!({ "gains": { "amp": 1 } }), json!({ "switches": { "lna": true } }), json!({ "lna": 7 }),
        json!({ "listen": 90_000_000 })]), [
        "body must be a JSON object", "unknown parameter: nope", "freq must be within 1000000..6000000000 Hz", "freq must be a number", "freq must be a number",
        "rate must be one of 2000000, 4000000, 8000000, 10000000, 16000000, 20000000", "rate must be one of 2000000, 4000000, 8000000, 10000000, 16000000, 20000000",
        "fft must be one of 1024, 2048, 4096, 8192, 16384", "deemph must be 50 (Europe) or 75 (Americas) microseconds", "blend must be true or false", "mode must be one of wfm, am, usb, lsb, nfm",
        "width for wfm must be 100000..260000 Hz", "gains must be an object", "this radio's gains are lna, vga, not amp", "this radio's switches are amp, not lna",
        "lna must be 0..40 in steps of 8 dB", "listen must lie inside the tuned band (centre ± 45% of the span, and 190 kHz from its edge)"]);
    assert_eq!(all(&rtl, &rtl.defaults(), &[json!({ "lna": 8 }), json!({ "gains": { "tuner": 50 } })]), ["unknown parameter: lna", "tuner must be 0..49 in steps of 1 dB"]);
    let bare = Record { gains: Vec::new(), ..record("hackrf") };
    assert_eq!(all(&bare, &Tuning { gains: Vec::new(), ..r.defaults() }, &[json!({ "gains": { "lna": 1 } })]), ["this radio's gains are none, not lna"]);
}

#[test]
fn a_mode_brings_its_width_and_a_retune_leaves_a_channel_it_cannot_reach() {
    let r = record("hackrf");
    let t = r.tune(&r.defaults(), &json!({ "listen": 99_000_000, "width": 150_000 })).unwrap();
    assert_eq!(r.tune(&t, &json!({ "mode": "am" })).unwrap().width(), 10_000);
    assert_eq!(r.tune(&t, &json!({ "mode": "wfm" })).unwrap().width(), 150_000);
    assert_eq!(r.tune(&t, &json!({ "freq": 97_000_000 })).unwrap().listen, 99_000_000);
    assert_eq!(r.tune(&t, &json!({ "freq": 120_000_000 })).unwrap().listen, 0);
    assert!(inside(1_010_000, 0, 2_400_000) && !inside(-1_010_001, 0, 2_400_000));
}

#[test]
fn a_mode_takes_the_settings_it_lists_and_keeps_them_while_another_is_on() {
    let r = record("hackrf");
    let first = r.defaults();
    let set = |t: &Tuning, mode: &str, settings: Value| r.tune(t, &json!({ "mode": mode, "settings": settings }));
    let nfm = set(&first, "nfm", json!({ "deviation": 5_000, "audio": 2_500, "width": 8_700 })).unwrap();
    assert_eq!(r.shown(&nfm)["settings"], json!({ "width": 8_500.0, "deviation": 5_000.0, "audio": 2_500.0 }));
    let back = set(&set(&nfm, "wfm", json!({ "stereo": false })).unwrap(), "nfm", json!({})).unwrap();
    assert_eq!(r.shown(&back)["settings"], json!({ "width": 12_000.0, "deviation": 5_000.0, "audio": 2_500.0 }), "all but the width");
    assert_eq!(r.shown(&back)["stereo"], json!(false));
    let no = |mode, settings| set(&first, mode, settings).unwrap_err();
    assert_eq!([no("nfm", json!(3)), no("nfm", json!({ "audio": "x" })), no("nfm", json!({ "stereo": 1 })), no("nfm", json!({ "audio": 9_000 })), no("nfm", json!({ "deviation": 1 })), no("wfm", json!({ "stereo": 2 }))], [
        "settings must be an object", "audio must be a number", "the settings of nfm are width, deviation, audio, not stereo",
        "audio for nfm must be 2000..5000 Hz", "deviation for nfm must be one of 2500, 5000", "stereo for wfm must be 0 or 1"]);
}

/// What a page draws its controls from: each default is one the mode takes, and as the radio starts.
#[test]
fn the_limits_list_every_setting_with_its_words() {
    let r = record("rtlsdr");
    let limits = r.limits();
    for (mode, m) in limits["modes"].as_object().unwrap() {
        let t = r.tune(&r.defaults(), &json!({ "mode": mode })).unwrap();
        for s in m["settings"].as_array().unwrap() {
            let id = s["id"].as_str().unwrap();
            assert!(["label", "about"].iter().all(|k| s[k].as_str().is_some_and(|w| !w.is_empty())), "{mode} {id}");
            assert_eq!([&s["max"], &s["options"], &s["switch"]].iter().filter(|v| !v.is_null()).count(), 1, "{mode} {id} is chosen in one way");
            assert_eq!(r.shown(&t)["settings"][id], s["default"], "{mode} {id}");
            assert!(r.tune(&t, &json!({ "settings": { id: s["default"] } })).is_ok());
        }
    }
    assert_eq!(limits["modes"]["nfm"]["settings"][1]["options"][0], json!({ "value": 2_500.0, "label": "2.5 kHz" }));
}

#[test]
fn a_record_that_contradicts_itself_is_refused() {
    let with = |key: &str, v: Value| { let mut r = raw("hackrf"); r[key] = v; Record::read(&r).unwrap_err() };
    assert!(with("rates", json!("many")).starts_with("the driver's record: invalid type"));
    assert!(with("default_rate", json!(3)).contains("multiples of 400000"));
    assert!(with("rates", json!([8_000_000, 1_000_000])).contains("multiples of 400000"));
    assert!(with("gains", json!([{ "id": "g", "element": "G", "label": "G", "min": 0, "max": 9, "step": 2, "default": 3 }])).contains("the default of g"));
}

#[test]
fn the_page_has_the_modes_of_the_receiver() {
    let page = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/modes.js")).unwrap();
    assert!(page == waveglass_radio::tuning::modes_script(), "src/modes.js is stale: cargo run --example modes > ../../src/modes.js");
}
