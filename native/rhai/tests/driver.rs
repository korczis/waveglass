//! The contract of a driver of one's own, through the request the page makes: what makes a record, what is
//! refused, and the line and column that are named.
use serde_json::{json, Map, Value};
use waveglass_rhai::{call, driver};

fn shipped() -> Map<String, Value> {
    ["flipper", "hackrf", "rtlsdr", "sim"].iter()
        .map(|id| ((*id).to_owned(), std::fs::read_to_string(format!("{}/../../drivers/{id}.json", env!("CARGO_MANIFEST_DIR"))).unwrap().into())).collect()
}
fn ask(file: &str, source: &str, own: Value) -> Value {
    call(&json!({ "op": "driver", "file": file, "source": source, "shipped": shipped(), "own": own }).to_string())
}
fn no(file: &str, source: &str, own: Value) -> String {
    let said = ask(file, source, own);
    let e = &said["error"];
    format!("{}:{} {}", e["line"], e["column"], e["message"].as_str().unwrap_or_else(|| panic!("{file} is taken: {source}: {said}")))
}

#[test]
fn every_shipped_record_keeps_the_contract() {
    for (id, text) in shipped() {
        let record: Value = serde_json::from_str(text.as_str().unwrap()).unwrap();
        waveglass_rhai::contract::check(&record, &driver::schema(), &id).unwrap();
        // the same under another name, as a file of one's own
        assert_eq!(ask("mine.json", text.as_str().unwrap(), json!({}))["ok"], record, "{id}");
    }
}

#[test]
fn a_file_makes_a_record_that_stands_on_others() {
    let own = json!({ "attic": "compose([base(\"rtlsdr\"), #{ label: \"Attic\" }])" });
    let said = ask("shed.rhai", "compose([base(\"attic\"), #{ rates: [2_400_000] }])", own);
    assert_eq!((&said["ok"]["label"], &said["ok"]["rates"], &said["ok"]["switches"][0]["powers_antenna"]), (&json!("Attic"), &json!([2_400_000]), &json!(true)));
    let hack = ask("quiet.rhai", "compose([base(\"hackrf\"), #{ label: \"Quiet\", switches: [] }])", json!({}));
    assert_eq!(hack["ok"]["browser"][0]["code"], "hackrf", "it is reached as the one it stands on");
}

#[test]
fn what_is_refused_names_its_place() {
    let none = json!({});
    let on = |more: &str| format!("compose([base(\"rtlsdr\"), #{{\n  {more}\n}}])");
    for (file, source, says) in [
        ("x.rhai", "#{ label: }".into(), "1:11 "),
        ("x.rhai", "\n  nothing()".into(), "2:3 Function not found"),
        ("x.rhai", "42".into(), "1:1 x must be of type object"),
        ("x.json", "{\n \"schema\": 1,,\n}".into(), "2:14 key must be a string"),
        ("x.json", String::new(), "1:1 "),
        ("x.rhai", on("tested: 1"), "2:3 x.tested must be of type boolean"),
        ("x.rhai", on("lable: \"A\""), "2:3 x has no field \"lable\""),
        ("x.rhai", on("kind: \"device\""), "1:1 x must have about"),
        ("x.rhai", on("browser: [#{ api: \"usb\", code: \"hackrf\" }]"), "2:3 x.browser[0] must match exactly one of its forms"),
        ("x.rhai", on("browser: [#{ api: \"page\", code: \"hackrf\" }]"), "2:3 x.browser[0] must match exactly one of its forms"),
        ("x.rhai", on("gains: [#{ id: \"a\", element: \"A\", label: \"A\", min: 0, max: 9, step: 2, \"default\": 3 }]"), "the default of \"a\" is no step of its range"),
        ("x.rhai", on("default_rate: 400_000"), "2:3 x: default_rate is none of its rates"),
        ("x.rhai", on("freq: #{ min: 2_000_000, max: 1_000_000 }"), "2:12 x: freq.min is above freq.max"),
        ("x.rhai", on("library: #{ name: \"x\", command: [\"rm\"] }"), "2:3 x: a driver of one's own names no program"),
        ("rtlsdr.rhai", "1".into(), "1:1 rtlsdr is a shipped driver"),
        ("x.py", "1".into(), "1:1 x.py: a driver is a .rhai or a .json file"),
        ("x", "1".into(), "1:1 x: a driver is a .rhai or a .json file"),
        ("Big One.rhai", "1".into(), "named after its file, in small letters"),
        ("a-.rhai", "1".into(), "named after its file"),
        ("x.rhai", "1".repeat(70_000), "70000 bytes, more than 65536"),
        ("x.rhai", "loop {}".into(), "Too many operations"),
        ("x.rhai", "import \"fs\" as f; 1".into(), "Module not found"),
    ] {
        let why = no(file, &source, none.clone());
        assert!(why.contains(says), "{file} {}: {why}", &source[..source.len().min(120)]);
    }
}

#[test]
fn a_switch_that_powers_the_antenna_keeps_its_mark_and_is_off() {
    let tee = |more: &str| format!("switches: [#{{ id: \"tee\", label: \"T\", \"default\": false, setting: #{{ key: \"biastee\", on: \"true\", off: \"false\" }} {more} }}]");
    // the mark is kept whatever hardware the record says it is for, and whatever it stands on
    let other = "\"match\": #{ driver: \"other\" }, ";
    for base in ["rtlsdr", "sim"] {
        for hardware in ["", other] {
            let source = |more: &str| format!("compose([base(\"{base}\"), #{{ {hardware}{} }}])", tee(more));
            assert!(no("x.rhai", &source(", powers_antenna: false"), json!({})).contains("keep powers_antenna"), "{base} {hardware}");
            assert!(no("x.rhai", &source(""), json!({})).contains("\"tee\" sets something of the device: say powers_antenna"), "{base} {hardware}");
            assert!(ask("x.rhai", &source(", powers_antenna: true"), json!({}))["ok"].is_object(), "{base} {hardware}");
        }
    }
    // the page sends a server elsewhere the id: it keeps the mark whatever the file says that it sets
    let quiet = |more: &str| format!("compose([base(\"rtlsdr\"), #{{\n  switches: [#{{ label: \"Noise filter\", \"default\": false, setting: #{{ key: \"invented\", on: \"1\", off: \"0\" }}, {more} }}] }}])");
    let why = no("x.rhai", &quiet("\n  id: \"biastee\", powers_antenna: false"), json!({}));
    assert!(why.starts_with("3:3 ") && why.contains("\"biastee\" puts a voltage on the antenna: keep powers_antenna"), "{why}");
    assert!(ask("x.rhai", &quiet("id: \"biastee\", powers_antenna: true"), json!({}))["ok"].is_object(), "it says so itself");
    assert!(ask("x.rhai", &quiet("id: \"filter\", powers_antenna: false"), json!({}))["ok"].is_object(), "another id, another key: another switch");
    // a mark that a driver of one's own set is kept by those that stand on it
    let own = json!({ "lnb": format!("compose([base(\"sim\"), #{{ {} }}])", tee(", powers_antenna: true").replace("biastee", "volts")) });
    assert!(no("x.rhai", "let r = base(\"lnb\"); r.switches[0].powers_antenna = false; r", own.clone()).contains("keep powers_antenna"));
    assert!(ask("x.rhai", "base(\"lnb\")", own.clone())["ok"].is_object());
    // on by default is refused, and named where it is written
    assert!(no("x.rhai", "let r = base(\"lnb\");\nr.switches[0][\"default\"] = true; r", own).starts_with("2:15 x: \"tee\" puts a voltage on the antenna, so it is off by default"));
}

/// A switch that sets something of the device says whether it powers the antenna, or the record is refused, where it is
/// written. A file that was stored before that was asked runs on: its switch counts as powering, and is off.
#[test]
fn a_switch_that_keeps_silent_is_refused_when_new_and_powers_the_antenna_when_stored() {
    let source = "let r = base(\"hackrf\");\nr.switches = [#{ id: \"amp\", label: \"A\", \"default\": true, gain: #{ element: \"AMP\", on: 14, off: 0 } },\n  #{ id: \"preamp\", label: \"Preamp feed\", \"default\": true,\n    setting: #{ key: \"bias_tx\", on: \"true\", off: \"false\" } }];\nr";
    let why = no("x.rhai", source, json!({}));
    assert!(why.starts_with("3:6 x: \"preamp\" sets something of the device: say powers_antenna"), "{why}");
    let stored = |source: &str| driver::stored("x.rhai", source, &shipped(), &Map::new());
    let kept = stored(source).unwrap();
    assert_eq!((&kept["switches"][0]["default"], kept["switches"][0].get("powers_antenna")), (&json!(true), None), "an amplifier may say nothing");
    assert_eq!((&kept["switches"][1]["default"], &kept["switches"][1]["powers_antenna"]), (&json!(false), &json!(true)));
    for word in ["true", "false"] {
        let said = source.replace("\"false\" } }]", &format!("\"false\" }}, powers_antenna: {word} }}]")).replace("feed\", \"default\": true", "feed\", \"default\": false");
        assert_eq!((ask("x.rhai", &said, json!({}))["ok"].clone(), stored(&said).unwrap()["switches"][1]["powers_antenna"].to_string()), (stored(&said).unwrap(), word.into()));
    }
    // one that stands on a stored file which keeps silent brings no "no" along: it is silent too, until its own file says it
    let own = json!({ "old": source });
    assert!(no("y.rhai", "base(\"old\")", own.clone()).contains("say powers_antenna"));
    let kept = driver::stored("y.rhai", "let r = base(\"old\"); r.label = \"Y\"; r", &shipped(), own.as_object().unwrap()).unwrap();
    assert_eq!((&kept["label"], &kept["switches"][1]["default"], &kept["switches"][1]["powers_antenna"]), (&json!("Y"), &json!(false), &json!(true)));
    // what is no "yes" and no "no" is refused either way, and so is all that was before
    assert!(stored(&source.replace("\"false\" } }]", "\"false\" }, powers_antenna: () }]")).unwrap_err().message.contains("powers_antenna"));
    assert!(stored("#{ label: 1 }").is_err());
}
