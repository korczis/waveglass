//! Drivers of one's own: the examples, what is refused, and the command line.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use waveglass::drivers::{command, judged_on, may_switch, powering, rests, still, Drivers, Gate, Held, SHIPPED, SHORT};
use waveglass::registry::Radio;

struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}
/// The shipped drivers and those of `own`, in a folder of the test's; a name without a kind is a script.
fn drivers(name: &str, own: &[(&str, &str)]) -> (Drivers, Dir) {
    let dir = Dir(std::env::temp_dir().join(format!("waveglass-drivers-{name}-{}", std::process::id())));
    std::fs::create_dir_all(&dir.0).unwrap();
    for (id, source) in own {
        std::fs::write(dir.0.join(if id.contains('.') { (*id).to_owned() } else { format!("{id}.rhai") }), source).unwrap();
    }
    (Drivers::new(root().join("drivers"), dir.0.clone()), dir)
}

#[test]
fn the_program_carries_every_shipped_record() {
    let (d, _dir) = drivers("carried", &[]);
    assert_eq!(SHIPPED.map(|(id, _)| id).to_vec(), d.ids());
    for (id, text) in SHIPPED {
        assert_eq!(serde_json::from_str::<Value>(text).unwrap(), d.record(id).unwrap(), "{id}");
    }
}

#[test]
fn a_switch_is_on_unless_it_is_plainly_off() {
    let radio = json!({ "limits": { "switches": [{ "id": "amp", "powers_antenna": false }, { "id": "volts", "powers_antenna": true }] } });
    let on = |update: Value| powering(&radio, &update).unwrap().len();
    for v in [json!(true), json!(1), json!("on"), json!("true"), Value::Null] {
        assert_eq!((on(json!({ "volts": v })), on(json!({ "switches": { "volts": v } }))), (1, 1), "{v}");
    }
    assert_eq!((on(json!({ "volts": false, "switches": { "volts": false, "amp": true } })), on(json!({ "amp": true })), on(json!(3))), (0, 0, 0));
}

#[test]
fn a_switch_the_running_radio_does_not_have_is_refused() {
    let radio = json!({ "limits": { "switches": [{ "id": "volts", "powers_antenna": true }] } });
    assert_eq!(powering(&radio, &json!({ "switches": { "mast": true } })).unwrap_err(), "this radio has no switch mast");
    assert!(powering(&radio, &json!({ "switches": { "mast": false } })).unwrap().is_empty(), "off is anybody's");
    assert!(powering(&json!({}), &json!({ "volts": true })).unwrap_err().contains("does not say what its switches do"));
    for (update, may) in [(json!({ "freq": 1, "gains": { "lna": 8 }, "mode": "am", "ppm": 2 }), false), (json!({ "volts": true }), true), (json!({ "switches": {} }), true), (json!([1]), true)] {
        assert_eq!(may_switch(&update), may, "{update}");
    }
}

/// A setting that a radio describes itself is held to the rule of the switches, and one that does not plainly say that
/// it puts no voltage on the antenna counts as one that does.
#[test]
fn a_setting_a_radio_describes_powers_the_antenna_unless_it_says_that_it_does_not() {
    let radio = json!({ "limits": { "switches": [{ "id": "amp", "powers_antenna": false }], "params": [{ "key": "taper", "name": "Taper", "powers": false },
        { "key": "volts", "name": "Mast supply", "powers": true }, { "key": "odd", "name": "Odd" }, { "key": "maybe", "name": "Maybe", "powers": "no" }] } });
    let on = |update: Value| powering(&radio, &update).unwrap().iter().map(|p| (p.part, p.id.to_owned(), p.label.to_owned())).collect::<Vec<_>>();
    for v in [json!(true), json!(1), json!(5.5), json!("on"), json!(["a"]), Value::Null] {
        for (id, label) in [("volts", "Mast supply"), ("odd", "Odd"), ("maybe", "Maybe")] {
            let one = vec![("settings", id.to_owned(), label.to_owned())];
            assert_eq!((on(json!({ "settings": { id: v } })), on(json!({ id: v }))), (one.clone(), one), "{id} {v}");
        }
        assert!(on(json!({ "settings": { "taper": v } })).is_empty(), "{v}");
    }
    // "off" is a value like any other: what holds a voltage back is dangerous there. Of a switch it is off
    assert_eq!(on(json!({ "settings": { "volts": false, "odd": false, "taper": "flat" }, "switches": { "amp": true } })).len(), 2);
    let named = |key: &str, driver: &str| powering(&json!({ "driver": { "id": driver }, "limits": { "switches": [], "params": [{ "key": key, "name": "It", "powers": false }] } }), &json!({ "settings": { key: true } })).unwrap().len();
    assert_eq!((named("biastee", "rtlsdr"), named("biastee", "mine"), named("lamp", "rtlsdr")), (1, 0, 0), "the shipped record knows better, and a driver of one's own is trusted");
    // one of a name the radio does not describe, and a radio that describes none
    for v in [json!(1), json!(false), Value::Null] {
        assert_eq!(powering(&radio, &json!({ "settings": { "mast": v } })).unwrap_err(), "this radio has no setting mast");
    }
    assert_eq!(powering(&json!({ "limits": { "switches": [] } }), &json!({ "settings": { "volts": true } })).unwrap_err(), "this radio has no setting volts");
    assert!(may_switch(&json!({ "settings": { "taper": "flat" } })), "so the radio is asked first");
}

/// Who may send what for a setting that a radio describes itself, at each gate: the cases of `judge` in
/// proofs/Waveglass/Drivers.lean.
#[test]
fn a_setting_goes_on_as_it_is_proven() {
    let mut seen = 0;
    for line in include_str!("data/proven-gates.jsonl").lines() {
        let case: Value = serde_json::from_str(line).unwrap();
        if case[0] != "described" { continue; }
        let gate = match case[1].as_str().unwrap() {
            "many" => Gate::Many { admin: false },
            "many-admin" => Gate::Many { admin: true },
            "bridge" => Gate::Bridge { allowed: false },
            "bridge-power" => Gate::Bridge { allowed: true },
            _ => Gate::Relay,
        };
        let key = case[2].as_str().unwrap();
        let params = match &case[3] {
            Value::String(_) => json!([]),
            Value::Null => json!([{ "key": key, "name": "Feed" }]),
            word => json!([{ "key": key, "name": "Feed", "powers": word }]),
        };
        let said = json!({ "driver": { "id": "rtlsdr" }, "limits": { "switches": [], "params": params }, "params": { "settings": { key: case[4] } } });
        for answer in case[5].as_array().unwrap() {
            let sent = &answer[0];
            let mut without = sent.clone();
            without.as_object_mut().unwrap().remove(key);
            if let Some(its) = without.get_mut("settings").and_then(Value::as_object_mut) {
                its.remove(key);
            }
            let proven = match answer[1].as_str().unwrap() {
                "passes" => Ok(sent.clone()),
                "without" => Ok(without),
                _ if case[3] == "undescribed" && sent.get("settings").is_some() => Err(Held::Unknown("this radio has no setting feed".into())),
                _ if case[3] == "undescribed" => Err(Held::Stray("feed".into())),
                _ => Err(Held::Powers("Feed".into())),
            };
            assert_eq!(gate.judge(&said, sent), proven, "{sent} of {line}");
            seen += 1;
        }
    }
    assert_eq!(seen, 5 * 6 * 5 * 16);
}

/// The same for a switch that powers the antenna: the cases of `judgeSwitch` there. "rate" is a tuning's own word, so by
/// itself it says nothing of a switch of that name.
#[test]
fn a_switch_goes_on_as_it_is_proven() {
    let mut seen = 0;
    for line in include_str!("data/proven-gates.jsonl").lines() {
        let case: Value = serde_json::from_str(line).unwrap();
        if case[0] != "switched" { continue; }
        let gate = match case[1].as_str().unwrap() {
            "many" => Gate::Many { admin: false },
            "many-admin" => Gate::Many { admin: true },
            "bridge" => Gate::Bridge { allowed: false },
            "bridge-power" => Gate::Bridge { allowed: true },
            _ => Gate::Relay,
        };
        let id = case[2].as_str().unwrap();
        let said = json!({ "limits": { "switches": [{ "id": id, "label": "Supply", "powers_antenna": true }] }, "params": { "switches": { id: case[3] } } });
        for answer in case[4].as_array().unwrap() {
            let sent = &answer[0];
            let mut without = sent.clone();
            if id != "rate" { without.as_object_mut().unwrap().remove(id); }
            if let Some(its) = without.get_mut("switches").and_then(Value::as_object_mut) { its.remove(id); }
            let mut off = without.clone();
            let proven = match answer[1].as_str().unwrap() {
                "passes" => Ok(sent.clone()),
                "without" => Ok(without),
                "off" => { off["switches"][id] = json!(false); Ok(off) }
                _ => Err(Held::Powers("Supply".into())),
            };
            assert_eq!(gate.judge(&said, sent), proven, "{sent} of {line}");
            seen += 1;
        }
    }
    assert_eq!(seen, 5 * 2 * 3 * 16);
}

/// Beside other switches and settings, under one name and in other spellings of a number: what the proven cases, each of
/// one name alone, leave out.
#[test]
fn a_tuning_of_many_names_is_held_by_each_of_them() {
    let said = json!({
        "limits": { "switches": [{ "id": "amp", "label": "Amplifier", "powers_antenna": false }, { "id": "feed", "label": "Feed switch", "powers_antenna": true }, { "id": "lna", "label": "Mast", "powers_antenna": true }],
            "params": [{ "key": "feed", "name": "Feed setting" }, { "key": "volts", "name": "Volts" }, { "key": "taper", "name": "Taper", "powers": false }] },
        "params": { "switches": { "amp": false, "feed": true, "lna": true }, "settings": { "feed": false, "volts": 5, "taper": 1 } } });
    let judge = |sent: Value| Gate::Relay.judge(&said, &sent);
    let powers = |label: &str| Err(Held::Powers(label.into()));
    for (sent, goes) in [
        // what stands goes along, a fraction or not, and is taken out; the rest goes on
        (json!({ "amp": true, "settings": { "volts": 5.0, "taper": 2, "feed": false }, "switches": { "feed": true } }), Ok(json!({ "amp": true, "settings": { "taper": 2 }, "switches": {} }))),
        (json!({ "settings": { "volts": 5, "feed": true } }), powers("Feed setting")),
        (json!({ "settings": { "volts": 5.5, "feed": false } }), powers("Volts")),
        (json!({ "settings": { "volts": "5" } }), powers("Volts")),
        // a name by itself is the switch and the setting: it has to stand at both
        (json!({ "feed": true }), powers("Feed setting")),
        // and "off" for the switch is not lost with what the setting stands at
        (json!({ "feed": false }), Ok(json!({ "switches": { "feed": false } }))),
        (json!({ "feed": false, "switches": { "amp": true } }), Ok(json!({ "switches": { "amp": true, "feed": false } }))),
        (json!({ "feed": false, "switches": 5 }), Ok(json!({ "switches": 5 }))), // which no radio takes
        (json!({ "switches": { "feed": false } }), Ok(json!({ "switches": { "feed": false } }))),
        // a short name
        (json!({ "lna": true, "switches": { "lna": false } }), Ok(json!({ "switches": { "lna": false } }))),
        (json!({ "lna": false }), Ok(json!({ "lna": false }))),
        (json!({ "vga": 8 }), Ok(json!({ "vga": 8 }))),
    ] {
        assert_eq!(judge(sent.clone()), goes, "{sent}");
    }
}

/// The words a tuning has for itself are the same before the radio and in it, where no setting may be called so.
#[test]
fn a_word_of_the_tuning_is_no_switch_by_itself() {
    use waveglass_radio::tuning::PARTS;
    let said = |id: &str| json!({ "limits": { "switches": [{ "id": id, "powers_antenna": true }] } });
    for part in PARTS.into_iter().filter(|p| *p != waveglass::drivers::JUDGED).chain(["mode", "profile", "parameters", "width"]) {
        assert!(powering(&said(part), &json!({ part: 5 })).unwrap().is_empty() && !rests(&json!({ part: 5 })), "{part}");
        assert_eq!(powering(&said(part), &json!({ "switches": { part: true } })).unwrap().len(), 1, "{part}");
    }
}

/// Said by itself, a name is a part of a tuning, a gain's short name or what the radio describes; nothing else goes on,
/// whatever its value, and it is refused in the radio's own words.
#[test]
fn a_name_that_nobody_knows_goes_no_further() {
    assert_eq!(SHORT, waveglass_radio::tuning::FLAT, "the names the radio takes are the names that go on");
    let said = json!({ "limits": { "switches": [{ "id": "amp", "powers_antenna": false }, { "id": "volts", "powers_antenna": true }], "params": [{ "key": "taper", "name": "Taper", "powers": false }] }, "params": { "switches": { "volts": false } } });
    for gate in [Gate::Many { admin: false }, Gate::Bridge { allowed: false }, Gate::Relay] {
        for update in [json!({ "undescribed": true }), json!({ "voltage": 12 }), json!({ "voltage": false }), json!({ "Volts": true }), json!({ "voltage": null, "freq": 1 })] {
            let held = gate.judge(&said, &update).unwrap_err();
            assert!(matches!(&held, Held::Stray(id) if update.get(id).is_some()), "{gate:?} {update}");
            let (status, why) = held.answer(401, str::to_owned);
            assert_eq!((status, why.starts_with("unknown parameter: ")), (400, true), "{why}");
        }
        for update in [json!({ "lna": 8, "vga": 2, "amp": true, "taper": 3, "volts": false, "take": true, "mode": "am" }), json!({ "switches": { "volts": false }, "settings": { "taper": false } })] {
            assert_eq!(gate.judge(&said, &update).unwrap(), update, "{gate:?}");
        }
    }
    assert_eq!(Gate::Many { admin: true }.judge(&said, &json!({ "voltage": 12 })).unwrap(), json!({ "voltage": 12 }), "the radio itself refuses that");
}

/// What a radio's program says that is older than `powers_antenna`: only a shipped record clears a switch.
#[test]
fn a_switch_nobody_can_tell_about_counts_as_powering_the_antenna() {
    let older = |driver: Value| json!({ "driver": driver, "limits": { "switches": [{ "id": "amp" }, { "id": "biastee" }] } });
    let asked = |driver: Value, id: &str| powering(&older(driver), &json!({ "switches": { id: true } })).unwrap().len();
    for driver in [json!({ "id": "attic" }), json!({}), Value::Null] {
        assert_eq!((asked(driver.clone(), "amp"), asked(driver.clone(), "biastee")), (1, 1), "{driver}");
    }
    assert_eq!((asked(json!({ "id": "rtlsdr" }), "biastee"), asked(json!({ "id": "rtlsdr" }), "amp"), asked(json!({ "id": "hackrf" }), "amp")), (1, 1, 0));
}

/// The cases of `powers` in proofs/Waveglass/Drivers.lean: what a program says of its switch, and what is shipped of it.
#[test]
fn a_switch_powers_the_antenna_as_it_is_proven() {
    let proven = [[true, false, true], [false, false, true], [true, true, true]];
    for (word, row) in [None, Some(false), Some(true)].into_iter().zip(proven) {
        for ((driver, id), powers) in [("attic", "amp"), ("hackrf", "amp"), ("rtlsdr", "biastee")].into_iter().zip(row) {
            let mut switch = json!({ "id": id });
            word.map(|w| switch["powers_antenna"] = json!(w));
            let said = json!({ "driver": { "id": driver }, "limits": { "switches": [switch] } });
            assert_eq!(!powering(&said, &json!({ "switches": { id: true } })).unwrap().is_empty(), powers, "{driver} says {word:?}");
        }
    }
}

/// What a tuning was judged on goes with it when it turns something on, and another radio does not hold with that.
#[test]
fn a_tuning_that_turns_something_on_rests_on_what_the_radio_said() {
    let said = |mark: bool| json!({ "driver": { "id": "attic" }, "limits": { "switches": [{ "id": "amp", "powers_antenna": mark }], "params": [{ "key": "taper", "name": "Taper", "powers": false }], "rates": [1] }, "params": { "freq": 1 } });
    let one = said(false);
    // "inhibit" may be this radio's switch and the next one's setting: its "off" too means what the radio makes of it
    for update in [json!({ "amp": true }), json!({ "switches": { "amp": true } }), json!({ "settings": { "taper": false } }), json!({ "taper": false }), json!({ "lna": true }), json!({ "inhibit": false }), json!({ "inhibit": 1 })] {
        assert!(rests(&update), "{update}");
    }
    for update in [json!({ "freq": 1, "mode": "am", "lna": 8, "gains": { "lna": 8 }, "take": "remote" }), json!({ "amp": false, "switches": { "amp": false }, "settings": {} })] {
        assert!(!rests(&update), "{update}");
    }
    let judged = json!(judged_on(&one));
    assert_eq!(still(&judged, &json!({ "driver": one["driver"], "limits": { "switches": one["limits"]["switches"], "params": one["limits"]["params"] } })), Ok(()), "by its switches and settings alone");
    let mut other = one.clone();
    other["driver"]["id"] = json!("sim");
    for its in [said(true), other, json!({})] {
        assert!(still(&judged, &its).unwrap_err().starts_with("another radio answers here"));
    }
}

#[test]
fn every_example_makes_a_record() {
    let (d, _dir) = drivers("examples", &[]);
    let mut seen = 0;
    for file in std::fs::read_dir(root().join("examples/drivers")).unwrap().map(|f| f.unwrap().path()) {
        let record: Value = serde_json::from_str(&command(&d, &["check", file.to_str().unwrap()]).unwrap()).unwrap();
        assert_eq!((&record["schema"], &record["tested"]), (&json!("waveglass-driver/1"), &json!(false)), "{file:?}");
        seen += 1;
    }
    assert_eq!(seen, 3);
    let quiet = d.read("quiet.rhai", &std::fs::read_to_string(root().join("examples/drivers/hackrf-behind-lna.rhai")).unwrap()).unwrap();
    assert_eq!((&quiet["gains"][0]["max"], &quiet["gains"][1]["max"], &quiet["switches"]), (&json!(16), &json!(30), &json!([])));
}

#[test]
fn a_driver_stands_on_another_and_is_for_its_hardware() {
    let (d, _dir) = drivers("own", &[("attic", "compose([base(\"rtlsdr\"), #{ label: \"Attic\" }])"), ("shed", "compose([base(\"attic\"), #{ label: \"Shed\", \"match\": #{ tuner: \"r820t\" } }])"),
        ("airspy-one", &std::fs::read_to_string(root().join("examples/drivers/airspy-mini.rhai")).unwrap())]);
    assert_eq!(d.ids(), ["hackrf", "rtlsdr", "sim", "airspy-one", "attic", "shed"]);
    let shed = d.record("shed").unwrap();
    assert_eq!((&shed["label"], &shed["gains"]), (&json!("Shed"), &d.record("rtlsdr").unwrap()["gains"]));
    assert_eq!((d.hardware("shed"), d.hardware("gone")), ("rtlsdr".into(), "gone".into()));
    assert_eq!((d.of("rtlsdr").as_deref(), d.of("airspy").as_deref(), d.of("lime")), (Some("rtlsdr"), Some("airspy-one"), None));
    let radio: Radio = serde_json::from_value(json!({ "id": "a", "name": "A", "driver": "shed", "device": { "serial": "0001" } })).unwrap();
    assert_eq!(Drivers::arguments(&shed, &radio), "driver=rtlsdr,tuner=r820t,serial=0001");
    let listed = command(&d, &["list"]).unwrap();
    assert!(listed.lines().any(|l| l.starts_with("shed") && l.contains("rtlsdr") && l.ends_with("Shed")), "{listed}");
    assert_eq!(command(&d, &["check"]).unwrap(), "3 driver(s) of one's own, each makes a record");
}

#[test]
fn what_would_do_damage_or_is_no_record_is_refused_with_its_reason() {
    let (d, _dir) = drivers("refused", &[("hackrf", "1"), ("broken", "#{\n  label: nothing() }")]);
    let on = |more: &str| format!("compose([base(\"rtlsdr\"), #{{ {more} }}])");
    let tee = |more: &str| on(&format!("switches: [#{{ id: \"tee\", label: \"T\", {more} }}]"));
    for (source, says) in [
        ("#{", "x.rhai:1:3: "),
        ("#{ label: 1 }", "x.rhai:1:1: x must have schema"),
        ("base(\"none\")", "no base none"),
        (&on("tested: 1"), "x.rhai:1:29: x.tested must be of type boolean"),
        (&on("default_rate: 400_000"), "default_rate is none of its rates"),
        (&on("freq: #{ min: 2_000_000, max: 1_000_000 }"), "freq.min is above freq.max"),
        ("let r = base(\"rtlsdr\");\nr.gains[0][\"default\"] = 7; r.gains[0].step = 7; r.gains[0].min = 1; r", "x.rhai:2:12: x: the default of \"tuner\" is no step of its range"),
        ("let r = base(\"rtlsdr\"); r.gains[0][\"default\"] = 50; r", "is no step of its range"),
        ("let r = base(\"rtlsdr\"); r.gains[0][\"default\"] = -1; r", "is no step of its range"),
        (&on("library: #{ name: \"x\", command: [\"rm\"] }"), "names no program"),
        // the mark that asks for the admin key stays, and so does what "on" means
        (&tee("\"default\": false, powers_antenna: false, setting: #{ key: \"biastee\", on: \"true\", off: \"false\" }"), "keep powers_antenna"),
        (&tee("\"default\": false, setting: #{ key: \"other\", on: \"1\", off: \"0\" }"), "\"tee\" sets something of the device: say powers_antenna"),
        (&tee("\"default\": false, powers_antenna: true, setting: #{ key: \"biastee\", on: \"false\", off: \"true\" }"), "keep powers_antenna"),
        (&tee("\"default\": true, powers_antenna: true, setting: #{ key: \"biastee\", on: \"true\", off: \"false\" }"), "off by default"),
    ] {
        let why = d.read("x.rhai", source).unwrap_err();
        assert!(why.contains(says), "{source}: {why}");
    }
    assert!(d.read("x.rhai", "base(\"hackrf\")").is_ok(), "what it takes over may name the shipped program");
    assert!(d.read("x.rhai", &tee("\"default\": false, powers_antenna: false, setting: #{ key: \"other\", on: \"1\", off: \"0\" }")).is_ok());
    assert!(d.record("../secret").unwrap_err().contains("no driver's name"));
    assert_eq!(d.record("gone").unwrap_err(), "no driver gone: there is flipper, hackrf, rtlsdr, sim, broken");
    let wrong = command(&d, &["check"]).unwrap_err();
    assert!(wrong.contains("broken.rhai:2:") && wrong.contains("hackrf is a shipped driver"), "{wrong}");
    assert!(command(&d, &["list"]).unwrap().contains("broken: broken.rhai:2:"));
    for (args, says) in [(vec!["check", "/no/such.rhai"], "/no/such.rhai: "), (vec![], "waveglass driver list")] {
        assert!(command(&d, &args).unwrap_err().contains(says), "{args:?}");
    }
}

#[test]
fn the_program_lists_and_checks() {
    let state = Dir(std::env::temp_dir().join(format!("waveglass-drivers-program-{}", std::process::id())));
    std::fs::create_dir_all(state.0.join("drivers")).unwrap();
    std::fs::write(state.0.join("drivers/typo.rhai"), "#{ label: }").unwrap();
    let run = |args: &[&str]| {
        let out = std::process::Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("driver").args(args)
            .env("WAVEGLASS_ROOT", root()).env("WAVEGLASS_STATE", &state.0).output().unwrap();
        (out.status.success(), String::from_utf8(out.stdout).unwrap(), String::from_utf8(out.stderr).unwrap())
    };
    let (ok, listed, _) = run(&["list"]);
    assert!(ok && listed.contains("hackrf") && listed.contains("typo             broken: typo.rhai:1:"), "{listed}");
    let (ok, _, why) = run(&["check"]);
    assert!(!ok && why.contains("typo.rhai:1:"), "{why}");
}

#[test]
fn a_record_may_be_written_as_json_and_a_device_of_the_browser_is_no_radio_of_a_server() {
    let shed = std::fs::read_to_string(root().join("drivers/rtlsdr.json")).unwrap().replace("\"RTL-SDR\"", "\"Shed\"");
    let (d, _dir) = drivers("json", &[("shed.json", &shed), ("typo.json", "{\n \"label\": }"), ("both", "compose([base(\"shed\"), #{ label: \"Script\" }])"), ("both.json", &shed)]);
    assert_eq!(d.all(), ["flipper", "hackrf", "rtlsdr", "sim", "both", "shed", "typo"]);
    assert_eq!(d.ids(), ["hackrf", "rtlsdr", "sim", "both", "shed", "typo"]);
    assert_eq!((&d.record("shed").unwrap()["label"], &d.record("both").unwrap()["label"]), (&json!("Shed"), &json!("Script")));
    assert!(d.record("typo").unwrap_err().starts_with("typo.json:2:11: "), "{:?}", d.record("typo"));
    assert!(command(&d, &["list"]).unwrap().contains("Flipper Zero"));
}
