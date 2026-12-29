//! Protocols of one's own: read from their folders while the server runs, held to the rules of the shipped ones,
//! and left out with a reason when they do not hold.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use waveglass::drivers::Drivers;
use waveglass::jobs::Job;
use waveglass::profiles::Profiles;
use waveglass::protocols::{command, Protocols};
use waveglass::registry::{Radio, Registry};
use waveglass::worker::{recorded, Given};

struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap()
}
/// The shipped protocols and the files of `own`, in a folder of the test's.
fn protocols(name: &str, own: &[(&str, &str)]) -> (Protocols, Dir) {
    let dir = Dir(std::env::temp_dir().join(format!("waveglass-protocols-{name}-{}", std::process::id())));
    for (path, text) in own {
        let at = dir.0.join(path);
        std::fs::create_dir_all(at.parent().unwrap()).unwrap();
        std::fs::write(at, text).unwrap();
    }
    (Protocols::new(root(), dir.0.clone()), dir)
}
/// An example of the repository, as its script and its panel.
fn example(file: &str) -> String {
    std::fs::read_to_string(root().join("examples/protocols/weather/cellar-meter").join(file)).unwrap()
}
const AT: &str = "weather/cellar-meter/protocol.rhai";

#[test]
fn a_folder_is_a_protocol_and_its_recording_is_read_by_it() {
    let (script, panel) = (example("protocol.rhai"), example("panel.rhai"));
    let (p, dir) = protocols("own", &[(AT, &script), ("weather/cellar-meter/panel.rhai", &panel), ("weather/cellar-meter/README.md", "x"), ("weather/cellar-meter/tests/heard.sub", "x"), ("weather/cellar-meter/proof.lean", "x")]);
    let all = p.read().unwrap();
    assert_eq!(all.left_out, Vec::<String>::new());
    let mine = all.records.last().unwrap();
    assert_eq!((&mine["id"], &mine["origin"], &mine["panel"][0]), (&json!("cellar-meter"), &json!("own"), &json!({ "show": "gauge", "of": "temperature" })));
    assert_eq!(mine["fields"][1]["max"], 80, "with the range of its kind");

    // the same burst, as a Flipper keeps it, before and after the folder is there: no build in between
    let mut raw = String::from("Filetype: Flipper SubGhz RAW File\nVersion: 1\nFrequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\nProtocol: RAW\nRAW_Data:");
    for (i, us) in mine["example"]["runs"].as_array().unwrap().iter().enumerate() {
        raw += &format!(" {}{}", if i % 2 == 0 { "" } else { "-" }, us.as_f64().unwrap() as i64);
    }
    let file = dir.0.join("heard.sub");
    std::fs::write(&file, raw + " -60000\n").unwrap();
    let read = |p: &Protocols| recorded(&file, Given::default(), p).unwrap();
    let said = read(&p);
    assert_eq!((&said["status"], &said["heard"][0]["readings"][0]["protocol"], &said["heard"][0]["readings"][0]["values"]["temperature"]), (&json!("valid"), &json!("cellar-meter"), &json!(21.5)), "{said}");
    assert_ne!(read(&Protocols::new(root(), PathBuf::new()))["status"], "valid");
}

/// The one test of this program that starts a radio: which protocols a job may name is of the whole process.
#[test]
fn a_job_may_name_a_protocol_of_ones_own_once_a_radio_has_read_it() {
    let (p, dir) = protocols("job", &[(AT, &example("protocol.rhai")), ("weather/cellar-meter/panel.rhai", &example("panel.rhai"))]);
    let job = json!({ "kind": "decode", "tuning": { "freq": 433_500_000, "rate": 2_000_000 }, "protocols": ["cellar-meter"] });
    let check = || serde_json::from_value::<Job>(job.clone()).unwrap().check();
    assert!(check().unwrap_err().why.starts_with("no protocol cellar-meter is known here; GET /api/protocols names them all"), "{:?}", check());
    let file = dir.0.join("radios.json");
    let radio = json!({ "id": "a", "name": "a", "driver": "sim", "enabled": true, "job": job });
    std::fs::write(&file, json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": [radio] }).to_string()).unwrap();
    let kept = || Registry::open(&file).radios().unwrap().radios.remove(0);
    assert_eq!(kept().lost.map(|l| l.why), check().err().map(|w| w.why), "the file keeps the job, and the radio runs without it");
    let radio: Radio = serde_json::from_value(radio).unwrap();
    let start = waveglass::front::worker(root(), "true".into(), Drivers::new(root().join("drivers"), dir.0.join("drivers")).into(), Profiles::open(dir.0.join("profiles")).unwrap().into(), p.into());
    start(&radio).unwrap();
    assert_eq!((check(), kept().lost, kept().job.map(|j| j.kind)), (Ok(()), None, Some("decode".into())));
    std::fs::remove_dir_all(dir.0.join("weather")).unwrap();
    start(&radio).unwrap();
    assert!(check().is_err(), "it went with its folder");
}

#[test]
fn without_a_panel_a_device_has_that_of_its_category() {
    let (p, _dir) = protocols("usual", &[(AT, &example("protocol.rhai"))]);
    let shown = p.shown().unwrap();
    let mine = shown["protocols"].as_array().unwrap().last().unwrap().clone();
    assert_eq!(mine["panel"], json!([{ "show": "gauge", "of": "temperature" }, { "show": "trend", "of": "temperature" }]));
    assert!(shown["kinds"]["temperature"].is_object() && shown["left_out"] == json!([]));
}

#[test]
fn what_does_not_hold_is_left_out_with_its_reason_and_the_others_are_read() {
    let script = example("protocol.rhai");
    let swap = |a: &str, b: &str| { assert!(script.contains(a), "{a}"); script.replace(a, b) };
    let nexus = std::fs::read_to_string(root().join("protocols/nexus-th.rhai")).unwrap();
    for (n, (files, says)) in [
        (vec![("weather/cellar-meter/protocol.rhai", "#{\n  label: }".to_owned())], "weather/cellar-meter: protocol.rhai:2:"),
        (vec![("weather/cellar-meter/README.md", "x".into())], "protocol.rhai: No such file"),
        (vec![(AT, script.clone()), ("weather/cellar-meter/notes.txt", "x".into())], "notes.txt has no place here"),
        (vec![("weather/Cellar/protocol.rhai", script.clone())], "is no protocol's name"),
        (vec![("weather/other/protocol.rhai", script.clone())], "stands in a folder named cellar-meter"),
        (vec![("remote/cellar-meter/protocol.rhai", script.clone())], "its category is weather, so it stands in weather/cellar-meter/"),
        (vec![(AT, swap("category: \"weather\"", "category: \"kitchen\""))], "must be one of"),
        (vec![(AT, swap("frame: #{", "panel: [value(\"temperature\")], frame: #{")), ("weather/cellar-meter/panel.rhai", "[value(\"temperature\")]".into())], "its panel stands twice"),
        (vec![(AT, script.clone()), ("weather/cellar-meter/panel.rhai", "[lamp(\"temperature\")]".into())], "lamp shows a yes or a no"),
        (vec![(AT, script.clone()), ("weather/cellar-meter/panel.rhai", "[".into())], "panel.rhai:1:"),
        (vec![(AT, swap("5a00d78d", "5a00d78e"))], "the example's values make 5a00d78d"),
        (vec![(AT, format!("{script}{}", " ".repeat(1 << 17)))], "longer than 131072 bytes"),
        (vec![("weather/nexus-th/protocol.rhai", nexus.clone())], "a protocol of this name already"),
        (vec![("weather/twin/protocol.rhai", nexus.replace("\"Nexus-TH\"", "\"Twin\""))], "name it in rivals"),
        (vec![("aircraft/mode-s/protocol.rhai", std::fs::read_to_string(root().join("protocols/mode-s.rhai")).unwrap())], "keyed on and off"),
    ].into_iter().enumerate() {
        let files: Vec<(&str, &str)> = files.iter().map(|(p, t)| (*p, t.as_str())).collect();
        let (p, _dir) = protocols(&format!("bad{n}"), &files);
        let all = p.read().unwrap();
        assert!(all.left_out.len() == 1 && all.left_out[0].contains(says), "{says}: {:?}", all.left_out);
        assert!(all.records.iter().all(|r| r["origin"] != "own") && all.records.len() > 30);
        assert!(command(&p, &["check"]).unwrap_err().contains(says));
    }
    // a frame another device sends too is taken when the record says so: then neither is believed
    let named = nexus.replace("\"Nexus-TH\"", "\"Twin\"").replace("  frame: #{ bits: 36", "  rivals: [\"nexus-th\"],\n  frame: #{ bits: 36");
    let (p, _dir) = protocols("rival", &[("weather/twin/protocol.rhai", &named)]);
    let all = p.read().unwrap();
    assert_eq!((all.left_out, &all.records.last().unwrap()["id"]), (vec![], &json!("twin")));
}

#[test]
fn a_new_quantity_needs_no_build_either() {
    let kinds = json!({ "kinds": { "pressure": { "label": "Pressure", "type": "number", "unit": "hPa", "digits": 1, "order": 53 } } }).to_string();
    let script = example("protocol.rhai").replace("\"temperature\", 16", "\"pressure\", 16").replace("temperature: 21.5", "pressure: 21.5");
    let (p, _dir) = protocols("kinds", &[("kinds.json", &kinds), (AT, &script)]);
    let all = p.read().unwrap();
    assert_eq!((all.left_out, &all.kinds["pressure"]["unit"]), (vec![], &json!("hPa")));
    for (kinds, says) in [("{", "kinds.json: "), ("{}", "it has the kinds under"), (r#"{ "kinds": { "rain": { "label": "R", "type": "number", "order": 1 } } }"#, "rain is a shipped kind"),
        (r#"{ "kinds": { "pressure": { "label": "R", "type": "text", "order": 1 } } }"#, "pressure is a shipped kind, or lacks")] {
        let (p, _dir) = protocols("nokinds", &[("kinds.json", kinds), (AT, &script)]);
        let all = p.read().unwrap();
        assert!(all.left_out.len() == 1 && all.left_out[0].contains(says) && all.records.len() > 30 && all.kinds["rain"].is_object(), "{says}: {:?}", all.left_out);
    }
    assert!(Protocols::new("/nowhere".into(), PathBuf::new()).read().is_err(), "no installation, no reader");
}

#[test]
fn the_program_lists_and_checks() {
    let (p, state) = protocols("program", &[("protocols/weather/cellar-meter/protocol.rhai", &example("protocol.rhai")), ("protocols/weather/typo/protocol.rhai", "#{ label: }")]);
    drop(p);
    let run = |args: &[&str]| {
        let out = std::process::Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("protocol").args(args)
            .env("WAVEGLASS_ROOT", root()).env("WAVEGLASS_STATE", &state.0).output().unwrap();
        (out.status.success(), String::from_utf8(out.stdout).unwrap(), String::from_utf8(out.stderr).unwrap())
    };
    let (ok, listed, _) = run(&["list"]);
    assert!(ok && listed.contains("nexus-th") && listed.contains("cellar-meter             weather   own      Cellar meter") && listed.contains("left out: weather/typo: protocol.rhai:1:"), "{listed}");
    let (ok, _, why) = run(&["check"]);
    assert!(!ok && why.contains("weather/typo: protocol.rhai:1:"), "{why}");
    let good = state.0.join("protocols/weather/cellar-meter");
    let (ok, made, _) = run(&["check", good.to_str().unwrap()]);
    assert!(ok && serde_json::from_str::<Value>(&made).unwrap()["id"] == "cellar-meter", "{made}");
    assert!(run(&["check", "/no/such"]).2.contains("/no/such: "));
    let (p, _dir) = protocols("none", &[]);
    assert_eq!(command(&p, &["check"]).unwrap(), "0 protocol(s) of one's own, each is read");
    assert!(command(&p, &[]).unwrap_err().contains("waveglass protocol list"));
}
