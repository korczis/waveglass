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
    assert_eq!((t.freq, t.rate, t.fft, t.deemph, t.listen, t.mode.id, t.width), (98_500_000, 4_000_000, 1024, 75, 99_100_000, "nfm", 8_500));
    assert_eq!((t.blend, t.stereo, &t.gains[..], &t.switches[..]), (false, false, &[16, 30][..], &[true][..]));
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
        "fft must be one of 1024, 2048, 4096, 8192, 16384", "deemph must be 50 (Europe) or 75 (Americas) microseconds", "blend must be true or false", "mode must be one of wfm, nfm, am",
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
    assert_eq!(r.tune(&t, &json!({ "mode": "am" })).unwrap().width, 10_000);
    assert_eq!(r.tune(&t, &json!({ "mode": "wfm" })).unwrap().width, 150_000);
    assert_eq!(r.tune(&t, &json!({ "freq": 97_000_000 })).unwrap().listen, 99_000_000);
    assert_eq!(r.tune(&t, &json!({ "freq": 120_000_000 })).unwrap().listen, 0);
    assert!(inside(1_010_000, 0, 2_400_000) && !inside(-1_010_001, 0, 2_400_000));
}

#[test]
fn a_record_that_contradicts_itself_is_refused() {
    let with = |key: &str, v: Value| { let mut r = raw("hackrf"); r[key] = v; Record::read(&r).unwrap_err() };
    assert!(with("rates", json!("many")).starts_with("the driver's record: invalid type"));
    assert!(with("freq", json!({ "min": 2, "max": 1 })).contains("freq.min is above freq.max"));
    assert!(with("default_rate", json!(3)).contains("multiples of 400000"));
    assert!(with("rates", json!([8_000_000, 1_000_000])).contains("multiples of 400000"));
    assert!(with("gains", json!([{ "id": "g", "element": "G", "label": "G", "min": 0, "max": 9, "step": 2, "default": 3 }])).contains("the default of g"));
}
