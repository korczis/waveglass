//! What a request may set, on the shipped records.
mod no_radio;

use serde_json::{json, Value};
use waveglass_profile::{Package, Registry};
use waveglass_radio::tuning::{inside, Record, Tuning};

fn raw(name: &str) -> Value {
    let path = format!("{}/../../drivers/{name}.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}
fn record(name: &str) -> Record {
    Record::read(&raw(name)).unwrap()
}
fn all(r: &Record, now: &Tuning, updates: &[Value]) -> Vec<String> {
    updates.iter().map(|u| r.tune(now, u, &Registry::shipped()).map_or_else(|e| e.why, |_| "taken".into())).collect()
}

#[test]
fn the_defaults_are_the_records_and_are_answered_in_both_forms() {
    let hackrf = record("hackrf");
    let shown = hackrf.shown(&hackrf.defaults(&Registry::shipped()), &Registry::shipped());
    assert_eq!(shown, json!({ "ppm": 0.0, "freq": 98_000_000, "fft": 4096, "listen": 0, "deemph": 50, "mode": "wfm", "blend": true, "stereo": true, "width": 220_000,
        "profile": "waveglass.profile.analog.fm.broadcast", "parameters": { "width": 220_000, "deemph": 50, "blend": true, "stereo": true },
        "rate": 8_000_000, "lna": 24, "vga": 20, "amp": false, "gains": { "lna": 24, "vga": 20 }, "switches": { "amp": false } }));
    let rtl = record("rtlsdr");
    assert_eq!((rtl.driver(), rtl.shown(&rtl.defaults(&Registry::shipped()), &Registry::shipped())["gains"].clone()), ("rtlsdr", json!({ "tuner": 30 })));
    assert!(rtl.shown(&rtl.defaults(&Registry::shipped()), &Registry::shipped())["tuner"].is_null(), "a name of its own is in `gains` alone");
    let limits = rtl.limits(&Registry::shipped());
    assert_eq!(limits["gains"][0], json!({ "id": "tuner", "label": "Tuner gain", "min": 0, "max": 49, "step": 1, "default": 30 }));
    assert_eq!(limits["switches"], json!([{ "id": "biastee", "label": "Bias tee (4.5 V on the antenna)", "default": false, "powers_antenna": true }]));
    assert_eq!(hackrf.limits(&Registry::shipped())["switches"][0]["powers_antenna"], false, "said of every switch");
    assert_eq!((&limits["freq"], &limits["modes"]["nfm"]["step"]), (&json!([24_000_000, 1_766_000_000]), &json!(500)));
}

/// A setting that a radio describes itself is told as it is, and none is called like something a tuning says by itself.
#[test]
fn a_described_setting_has_a_name_of_its_own() {
    use waveglass_radio::tuning::{FLAT, PARTS};
    let with = |key: Value| {
        let mut r: Value = serde_json::from_str(include_str!("../../../drivers/sim.json")).unwrap();
        r["params"] = json!([{ "key": key, "powers": false }]);
        Record::read(&r)
    };
    let r = with(json!("taper")).unwrap();
    assert_eq!((&r.limits(&Registry::shipped())["params"], &r.told()["params"]), (&json!(r.params), &json!([{ "key": "taper", "powers": false }])));
    assert!(record("sim").told().get("params").is_none(), "no record has one");
    for key in PARTS.iter().chain(&FLAT).chain(&["mode", "profile", "parameters"]).map(|k| json!(k)).chain([Value::Null, json!(5)]) {
        assert!(with(key.clone()).unwrap_err().contains("no setting may be called"), "{key}");
    }
    // nor may a switch and a setting share one
    let mut r: Value = serde_json::from_str(include_str!("../../../drivers/rtlsdr.json")).unwrap();
    r["params"] = json!([{ "key": "taper" }, { "key": "biastee" }]);
    assert!(Record::read(&r).unwrap_err().contains("biastee is a switch and a setting"));
}

/// A radio never reads "not said" as "no": whoever hands it the record has asked first.
#[test]
fn a_record_with_a_switch_that_keeps_silent_is_not_run() {
    let mut r: Value = serde_json::from_str(include_str!("../../../drivers/rtlsdr.json")).unwrap();
    r["switches"][0].as_object_mut().unwrap().remove("powers_antenna");
    assert!(Record::read(&r).unwrap_err().contains("\"biastee\" does not say whether it powers the antenna"));
}

#[test]
fn everything_asked_for_is_taken_together() {
    let all = Registry::shipped();
    let r = record("hackrf");
    let t = r.tune(&r.defaults(&Registry::shipped()), &json!({ "freq": "98.5e6", "rate": 4e6, "fft": 1024, "deemph": 75, "listen": 99_100_000.4, "mode": "nfm", "width": 8_700,
        "blend": false, "stereo": false, "lna": 16, "gains": { "vga": 30 }, "switches": { "amp": true } }), &all).unwrap();
    let said = r.shown(&t, &all);
    assert_eq!((t.freq, t.rate, t.fft, t.listen, t.plan.offset), (98_500_000, 4_000_000, 1024, 99_100_000, 600_000));
    assert_eq!(["deemph", "mode", "width", "blend", "stereo"].map(|k| said[k].clone()), [json!(75), json!("nfm"), json!(8_500), json!(false), json!(false)]);
    assert_eq!((&t.gains[..], &t.switches[..]), (&[16, 30][..], &[true][..]));
    assert_eq!(serde_json::Value::from(r.front_end(&t)), json!({ "lna": 16, "vga": 30, "amp": true }));
    assert!(r.tune(&t, &json!({ "amp": false }), &all).unwrap().switches == [false]);
}

#[test]
fn each_refusal_says_what_would_be_taken() {
    let (r, rtl) = (record("hackrf"), record("rtlsdr"));
    let shipped = Registry::shipped();
    let modes = format!("mode must be one of {}", shipped.offered().iter().map(|p| p.mode()).collect::<Vec<_>>().join(", "));
    assert!(modes.starts_with("mode must be one of wfm, nfm, am, usb, lsb, waveglass.profile.analog.fm.citizens-band, waveglass.profile.analysis.spectrum") && modes.contains(", qpsk"), "{modes}");
    assert_eq!(all(&r, &r.defaults(&Registry::shipped()), &[json!([]), json!({ "nope": 1 }), json!({ "freq": 9 }), json!({ "freq": "x" }), json!({ "freq": "inf" }), json!({ "rate": 1 }), json!({ "rate": -1 }), json!({ "fft": 1000 }),
        json!({ "deemph": 60 }), json!({ "blend": 1 }), json!({ "mode": 3 }), json!({ "width": -4 }), json!({ "gains": 3 }), json!({ "gains": { "amp": 1 } }), json!({ "switches": { "lna": true } }), json!({ "lna": 7 }),
        json!({ "listen": 90_000_000 })]), [
        "body must be a JSON object", "unknown parameter: nope", "freq must be within 1000000..6000000000 Hz", "freq must be a number", "freq must be a number",
        "rate must be one of 2000000, 4000000, 8000000, 10000000, 16000000, 20000000", "rate must be one of 2000000, 4000000, 8000000, 10000000, 16000000, 20000000",
        "fft must be one of 1024, 2048, 4096, 8192, 16384", "deemph must be one of 50, 75 µs", "blend must be true or false", modes.as_str(),
        "width must be 100000..260000 Hz", "gains must be an object", "this radio's gains are lna, vga, not amp", "this radio's switches are amp, not lna",
        "lna must be 0..40 in steps of 8 dB", "listen must lie inside the tuned band (centre ± 45% of the span, and 190 kHz from its edge)"]);
    assert_eq!(all(&rtl, &rtl.defaults(&Registry::shipped()), &[json!({ "lna": 8 }), json!({ "gains": { "tuner": 50 } })]), ["unknown parameter: lna", "tuner must be 0..49 in steps of 1 dB"]);
    let bare = Record { gains: Vec::new(), ..record("hackrf") };
    assert_eq!(all(&bare, &Tuning { gains: Vec::new(), ..r.defaults(&Registry::shipped()) }, &[json!({ "gains": { "lna": 1 } })]), ["this radio's gains are none, not lna"]);
}

#[test]
fn a_job_begins_from_what_the_radio_starts_with_and_never_with_a_voltage() {
    let (all, r) = (Registry::shipped(), record("rtlsdr"));
    let volts = |t: &Tuning| r.front_end(t)["biastee"] == true;
    let start = json!({ "freq": 90_000_000, "gains": { "tuner": 20 }, "switches": { "biastee": true } });
    assert!(volts(&r.tune(&r.defaults(&all), &start, &all).unwrap()), "its owner may start it so");
    let t = r.begins(&start, &json!({ "freq": 433_920_000 }), &all).unwrap();
    assert_eq!((t.freq, t.rate, r.front_end(&t)["tuner"].clone(), volts(&t)), (433_920_000, r.defaults(&all).rate, json!(20), false));
    let own = r.begins(&start, &json!({ "gains": { "tuner": 8 }, "switches": { "biastee": false } }), &all).unwrap();
    assert_eq!((own.freq, r.front_end(&own)["tuner"].clone()), (90_000_000, json!(8)), "the job's own word counts");
    // a receiver the job names is that receiver as it is; one it does not name is the radio's, as it is saved
    let saved = json!({ "profile": "nfm", "parameters": { "width": 8000 }, "stereo": false });
    let has = |job: Value| { let t = r.begins(&saved, &job, &all).unwrap(); (t.plan.parameters["width"].value.clone(), t.choice.wishes.len()) };
    assert_eq!([has(json!({ "profile": "nfm" })), has(json!({ "mode": "nfm" })), has(json!({ "profile": "nfm", "parameters": { "width": 6000 } })), has(json!({}))],
        [(json!(12_000), 0), (json!(12_000), 0), (json!(6000), 1), (json!(8000), 2)]);
    // a start that no longer holds leaves the driver's own
    assert_eq!(r.begins(&json!({ "profile": "gone" }), &json!({}), &all).unwrap().freq, r.defaults(&all).freq);
    let on = json!({ "switches": { "biastee": true } });
    assert_eq!(r.begins(&json!({}), &on, &all).unwrap_err().why, "Bias tee (4.5 V on the antenna): no job switches this on, it can damage what is connected");
    for unknown in [json!({ "switches": { "renamed": true } }), json!({ "biastee": true })] {
        assert!(r.begins(&json!({}), &unknown, &all).is_err(), "what this radio does not know by that name: {unknown}");
    }
}

#[test]
fn a_mode_brings_its_width_and_a_retune_leaves_a_channel_it_cannot_reach() {
    let all = Registry::shipped();
    let width = |t: Tuning| t.plan.number("width").unwrap();
    let r = record("hackrf");
    let t = r.tune(&r.defaults(&Registry::shipped()), &json!({ "listen": 99_000_000, "width": 150_000 }), &all).unwrap();
    assert_eq!(width(r.tune(&t, &json!({ "mode": "am" }), &all).unwrap()), 10_000);
    assert_eq!(width(r.tune(&t, &json!({ "mode": "wfm" }), &all).unwrap()), 150_000);
    assert_eq!(r.tune(&t, &json!({ "freq": 97_000_000 }), &all).unwrap().listen, 99_000_000);
    assert_eq!(r.tune(&t, &json!({ "freq": 120_000_000 }), &all).unwrap().listen, 0);
    assert!(inside(1_010_000, 0, 2_400_000) && !inside(-1_010_001, 0, 2_400_000));
}

/// No radio takes a setting it describes itself yet. Who changes that finds this test red, and owes three things: a job
/// begins with none that may power the antenna (`begins`), `/api/switches` lists them (`Radio::switches`), and each says
/// `powers` (issue #127).
#[test]
fn a_radio_takes_no_settings_until_a_job_can_begin_without_their_voltage() {
    let (r, all) = (record("rtlsdr"), Registry::shipped());
    let feed = json!({ "settings": { "feed": true } });
    for why in [r.tune(&r.defaults(&all), &feed, &all).unwrap_err(), r.begins(&json!({}), &feed, &all).unwrap_err()] {
        assert_eq!(why.why, "unknown parameter: settings");
    }
    let began = |start: &Value| r.shown(&r.begins(start, &json!({ "freq": 98_000_000 }), &all).unwrap(), &all);
    assert_eq!(began(&feed), began(&json!({})), "nor does a job begin with one from the radio's start");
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

fn package(id: &str, width: Value) -> Package {
    let record = json!({ "schema": 1, "host": 1, "id": id, "version": "1.0.0", "label": "Narrow voice", "short": "N", "about": "Voice.", "group": [],
        "compose": { "receiver": { "block": "waveglass.block.receiver.fm-voice" } }, "parameters": { "width": width, "deviation": { "default": 2500 } }, "presentation": { "step": 6250, "stay": 30, "occupied": 12500, "dc_guard": 0 } });
    Package { origin: "test".into(), file: id.into(), record: Ok(record) }
}
/// A job names where its radio stands and no receiver (native/server/jobs), so the one that runs goes along.
#[test]
fn a_radio_that_goes_back_to_its_job_keeps_its_receiver_and_the_settings() {
    let r = record("hackrf");
    let all = Registry::shipped();
    let start = r.defaults(&all);
    for (asked, is) in [
        (json!({ "mode": "usb", "width": 2400 }), json!({ "width": 2400 })),
        (json!({ "mode": "nfm", "parameters": { "squelch": 9, "hang": 400, "ctcss": false } }), json!({ "squelch": 9.0, "hang": 400, "ctcss": false })),
        (json!({ "profile": "waveglass.profile.analog.fm.citizens-band", "parameters": { "squelch": 6, "afc": 500 } }), json!({ "squelch": 6.0, "afc": 500, "deviation": 2500, "width": 8000 })),
    ] {
        let taken = r.tune(&start, &asked, &all).unwrap();
        let back = r.tune(&taken, &json!({ "freq": 433_920_000, "rate": 2_000_000, "fft": 4096, "gains": { "lna": 16 } }), &all).unwrap();
        let (taken, back) = (r.shown(&taken, &all), r.shown(&back, &all));
        assert_eq!((&back["freq"], &back["profile"], &back["parameters"]), (&json!(433_920_000), &taken["profile"], &taken["parameters"]));
        for (name, value) in is.as_object().unwrap() {
            assert_eq!(back["parameters"][name].as_f64(), value.as_f64(), "{name} of {asked}");
            assert_eq!(back["parameters"][name].as_bool(), value.as_bool(), "{name} of {asked}");
        }
    }
}

#[test]
fn a_profile_is_chosen_by_its_id_with_parameters_of_its_own() {
    let r = record("hackrf");
    let shipped = waveglass_profile::shipped().into_iter().map(|(file, v)| Package { origin: "shipped".into(), file, record: Ok(v) });
    let all = Registry::new("test", shipped.chain([package("local.profile.narrow", json!({ "default": 6000 }))]).collect()).unwrap();
    let t = r.tune(&r.defaults(&all), &json!({ "deemph": 75, "width": 200_000 }), &all).unwrap();
    let n = r.tune(&t, &json!({ "profile": "local.profile.narrow", "parameters": { "audio_cut": 2_980 } }), &all).unwrap();
    let said = r.shown(&n, &all);
    assert_eq!((said["mode"].as_str(), &said["parameters"]), (Some("local.profile.narrow"), &json!({ "afc": 0, "audio_cut": 3000, "ctcss": true, "deviation": 2500, "hang": 250, "squelch": 0, "width": 6000 })));
    // de-emphasis is nothing to this one and is still there for the next station
    assert_eq!((&said["deemph"], &said["stereo"]), (&json!(75), &json!(true)));
    assert_eq!(r.shown(&r.tune(&n, &json!({ "mode": "wfm" }), &all).unwrap(), &all)["parameters"], json!({ "width": 220_000, "deemph": 75, "blend": true, "stereo": true }));
    let look = r.tune(&n, &json!({ "profile": "waveglass.profile.analysis.spectrum" }), &all).unwrap();
    assert!(r.shown(&look, &all)["width"].is_null());
    let no = |u: Value| { let e = r.tune(&n, &u, &all).unwrap_err(); (e.why, e.refusals.first().map(|r| r.code)) };
    assert_eq!(no(json!({ "parameters": { "stereo": true } })), ("Narrow voice has no parameter stereo".into(), Some("unknown_parameter")));
    assert_eq!(no(json!({ "parameters": 3 })), ("parameters must be an object".into(), None));
    assert_eq!(no(json!({ "parameters": { "deviation": 20 } })), ("deviation must be 500..10000 Hz".into(), Some("bad_value")));
    assert_eq!(no(json!({ "profile": "ssb" })).1, Some("unknown_profile"));
    assert_eq!(no(json!({ "mode": "am", "profile": "local.profile.narrow" })).0, "mode and profile name two different profiles: send one of them");
    assert!(r.tune(&n, &json!({ "mode": "nfm", "profile": "waveglass.profile.analog.fm.voice" }), &all).is_ok());
    // the package is gone: what ran on it says so and is left by choosing another
    let gone = Registry::shipped();
    assert_eq!(r.tune(&n, &json!({ "freq": 97_000_000 }), &gone).unwrap_err().refusals[0].code, "unknown_profile");
    assert!(r.tune(&n, &json!({ "mode": "am" }), &gone).is_ok());
    let limits = r.limits(&all);
    assert_eq!((limits["modes"].as_object().unwrap().len(), limits["profiles"].as_array().unwrap().len(), &limits["registry"]["authority"]), (5, waveglass_profile::shipped().len() + 1, &json!("test")));
}
