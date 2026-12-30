//! The knowledge engine over small trees of its own: what a record may say, what it has from its
//! family, what the laws compute and refuse, and the order all of it stands in.
use serde_json::{json, Value};
use std::process::Command;
use waveglass_knowledge::{agrees, id, load, parent, scripts, text, Scripts};

const CITE: &str = r#"cite: #{ source: "std", at: "1.2", quote: "as it is written" }"#;
fn words(w: &str) -> String {
    format!(r#"#{{ en: "{w}", cs: "{w}" }}"#)
}
fn record(name: &str, more: &str) -> String {
    format!("#{{ name: {}, summary: {}, {more} }}", words(name), words("What it is."))
}
fn fact(key: &str, value: &str) -> String {
    format!(r#"#{{ key: "{key}", value: {value}, {CITE} }}"#)
}
fn facts(list: &[(&str, &str)]) -> String {
    format!("facts: [{}],", list.iter().map(|(k, v)| fact(k, v)).collect::<Vec<_>>().join(", "))
}
fn term(key: &str, unit: &str, inherits: bool) -> String {
    format!(r#"#{{ key: "{key}", label: {}, unit: "{unit}", inherits: {inherits} }}"#, words("Term"))
}
/// Two families, a signal in one of them, one source and two laws.
fn tree() -> Scripts {
    let law = |needs: &str, gives: &str, how: &str| {
        format!(r#"#{{ name: {0}, formula: "f", needs: [{needs}], gives: "{gives}", within: 0.01, why: {0}, compute: {how} }}"#, words("Law"))
    };
    [
        ("vocabulary", format!("[{}, {}, {}, {}, {}]", term("states", "", true), term("bits", "bit", true), term("rate", "baud", false), term("speed", "bit/s", false), term("envelope", "", true))),
        ("sources/office/std", r#"#{ title: "A standard", publisher: "Office", kind: "standard", year: 2020, url: "https://example.org/std" }"#.into()),
        ("laws/bits", law(r#""states""#, "bits", "|f| log2(f.states)")),
        ("laws/speed", law(r#""rate", "bits""#, "speed", "|f| f.rate * f.bits")),
        ("modulations/index", record("Modulation", "")),
        ("modulations/angle/index", record("Angle", &format!(r#"sort: "states", {}"#, facts(&[("envelope", r#""constant""#)])))),
        ("modulations/angle/eight", record("A eight", &facts(&[("states", "8")]))),
        ("modulations/angle/four", record("Z four", &facts(&[("states", "4")]))),
        ("modulations/angle/none", record("B none", "")),
        ("modulations/angle/any", record("A any", "")),
        ("signals/index", record("Signal", "")),
        ("signals/beep", record("Beep", &format!(
            r#"modulation: ["four"], uses: ["7"], frequencies: [#{{ from: 100.0, to: 200.0, what: {}, {CITE} }}], {}"#, words("There"), facts(&[("rate", "1000")])))),
    ].into_iter().map(|(p, s)| (p.to_string(), s)).collect()
}
fn plan() -> Value {
    json!({ "places": [[50, 150, "7"], [900, 950, "8"]] })
}
fn with(path: &str, script: &str) -> Result<Value, Vec<String>> {
    let mut t = tree();
    t.insert(path.into(), script.into());
    load(&t, &plan())
}
fn refused(path: &str, script: &str, why: &str) {
    let found = with(path, script).expect_err(why);
    assert!(found.iter().any(|f| f.contains(why)), "{why}: {found:?}");
}
fn one<'a>(base: &'a Value, id: &str) -> &'a Value {
    base["records"].as_array().unwrap().iter().find(|r| r["id"] == id).unwrap()
}
fn known<'a>(base: &'a Value, id: &str, key: &str) -> &'a Value {
    one(base, id)["facts"].as_array().unwrap().iter().find(|f| f["key"] == key).unwrap()
}

#[test]
fn the_folder_says_what_a_record_is_a_kind_of() {
    assert_eq!(parent("modulations/angle/fsk/gfsk").as_deref(), Some("modulations/angle/fsk/index"));
    assert_eq!(parent("modulations/angle/fsk/index").as_deref(), Some("modulations/angle/index"));
    assert_eq!(parent("modulations/index"), None);
    assert_eq!((id("modulations/angle/fsk/index"), id("modulations/angle/fsk/gfsk")), ("fsk", "gfsk"));
}

#[test]
fn a_record_has_what_its_family_knows_and_what_the_laws_compute() {
    let base = load(&tree(), &plan()).unwrap();
    let keys: Vec<&str> = one(&base, "eight")["facts"].as_array().unwrap().iter().map(|f| f["key"].as_str().unwrap()).collect();
    assert_eq!(keys, ["states", "bits", "envelope"], "in the order of the vocabulary");
    assert_eq!(known(&base, "eight", "envelope")["from"], "modulation:angle");
    assert_eq!(known(&base, "eight", "bits"), &json!({ "key": "bits", "value": 3.0, "law": "bits" }));
    // the signal has the bits of its modulation, and so its own speed
    assert_eq!(known(&base, "beep", "bits")["from"], "modulation:four");
    assert_eq!(known(&base, "beep", "envelope")["from"], "modulation:angle", "where it was first said");
    assert_eq!(known(&base, "beep", "speed"), &json!({ "key": "speed", "value": 2000.0, "law": "speed" }));
    assert!(one(&base, "four")["facts"].as_array().unwrap().iter().all(|f| f["key"] != "rate"));
}

#[test]
fn the_order_is_the_folders_own_and_what_is_under_a_record_follows_it() {
    let base = load(&tree(), &plan()).unwrap();
    let all: Vec<(&str, u64)> = base["records"].as_array().unwrap().iter().map(|r| (r["id"].as_str().unwrap(), r["depth"].as_u64().unwrap())).collect();
    assert_eq!(all, [("modulations", 0), ("angle", 1), ("four", 2), ("eight", 2), ("any", 2), ("none", 2), ("signals", 0), ("beep", 1)]);
    let mut fewer = tree();
    fewer.remove("modulations/angle/any");
    let last = load(&fewer, &plan()).unwrap();
    assert_eq!(last["records"][4]["id"], "none", "what does not know the key stands last");
    assert_eq!(one(&base, "four")["parent"], "angle");
    assert_eq!(one(&base, "modulations")["parent"], Value::Null);
}

#[test]
fn a_family_may_stand_by_where_its_members_are_on_the_air() {
    let at = |name: &str, from: f64| record(name, &format!("frequencies: [#{{ from: {from:?}, to: 900.0, what: {}, {CITE} }}, #{{ from: 800.0, to: 900.0, what: {0}, {CITE} }}],", words("There")));
    let mut t = tree();
    t.insert("signals/index".into(), record("Signal", r#"sort: "frequency","#));
    t.insert("signals/high".into(), at("A high", 300.0));
    t.insert("signals/low".into(), at("Z low", 5.0));
    let base = load(&t, &plan()).unwrap();
    let ids: Vec<&str> = base["records"].as_array().unwrap().iter().skip(6).map(|r| r["id"].as_str().unwrap()).collect();
    assert_eq!(ids, ["signals", "low", "beep", "high"]);
}

#[test]
fn a_law_refuses_what_contradicts_it() {
    refused("modulations/angle/four", &record("Four", &facts(&[("states", "4"), ("bits", "3")])), "by laws/bits.rhai (f) it is 2");
    assert!(with("modulations/angle/four", &record("Four", &facts(&[("states", "4"), ("bits", "[1, 2]")]))).is_ok());
    refused("laws/bits", r#"#{ name: 1 }"#, "compute is a function");
    refused("laws/bits", "7", "a law is a map");
    refused("laws/bits", r#"#{ compute: |f| 1.0 }"#, "missing field");
    let law = |how: &str, needs: &str| format!(r#"#{{ name: {0}, formula: "f", needs: ["{needs}"], gives: "bits", within: 0.0, why: {0}, compute: {how} }}"#, words("L"));
    refused("laws/bits", &law("|f| log2(f.states - f.states)", "states"), "gives no number");
    refused("laws/bits", &law("|f| f.states.nothing()", "states"), "laws/bits.rhai");
    refused("laws/bits", &law("|f| 1.0", "colour"), "speaks of colour");
    // a law that fails only where a record states the answer itself is still told
    refused("laws/bits", &law("|f| if f.states == 4.0 { 1.0 / 0.0 } else { 3.0 }", "states"), "gives no number");
    let mut t = tree();
    t.insert("laws/bits".into(), law("|f| 1.0 / 0.0", "states"));
    for m in ["eight", "four"] {
        t.insert(format!("modulations/angle/{m}"), record(m, &facts(&[("states", "4"), ("bits", "2")])));
    }
    assert!(load(&t, &plan()).unwrap_err().iter().any(|f| f.contains("gives no number")));
}

#[test]
fn a_record_that_breaks_its_contract_is_refused_with_its_file() {
    let bad = |more: &str, why: &str| refused("modulations/angle/four", &record("Four", more), why);
    bad("colour: 1,", "unknown field `colour`");
    bad(&facts(&[("colour", "1")]), "says colour, which is not in vocabulary.rhai");
    bad(&facts(&[("states", "4"), ("states", "4")]), "says states twice");
    bad(&facts(&[("envelope", "[2, 1]")]), "no number, range, word");
    bad(&facts(&[("envelope", "()")]), "no number, range, word");
    bad(&facts(&[("envelope", r#"" ""#)]), "no number, range, word");
    bad(&facts(&[("states", "#{ one_of: [2] }")]), "no number, range, word");
    bad(&facts(&[("states", "#{ any: [2, 3] }")]), "no number, range, word");
    assert!(with("modulations/angle/four", &record("Four", &facts(&[("states", "#{ one_of: [2, 4] }")]))).is_ok());
    bad(r#"sort: "colour","#, "sorts by colour");
    bad(r#"modulation: ["nine"],"#, "is modulated by nine");
    bad(&format!(r#"recognise: #{{ en: "A", cs: "B", source: "gone" }}, {}"#, facts(&[])), "cites gone");
    bad(&facts(&[("states", "4")]).replace("std", "gone"), "cites gone, which is not in sources/");
    bad(&facts(&[("states", "4")]).replace("as it is written", &"word ".repeat(31)), "more than 30 words");
    bad(&format!(r#"formulas: [#{{ text: "f", meaning: {}, {CITE} }}], frame: [#{{ name: {}, bits: 3, {} }}],"#, words("m"), words("n"), CITE.replace("as it is written", " ")), "or in none");
    let place = |from: &str| format!(r#"frequencies: [#{{ from: {from}, to: 200.0, what: {}, {CITE} }}],"#, words("There"));
    bad(&format!("statements: [#{{ text: {}, {} }}],", words("s"), CITE.replace("std", "gone")), "cites gone");
    assert!(with("modulations/angle/four", &record("Four", &facts(&[("states", "4"), ("envelope", "true")]))).is_ok());
    bad(&place("300.0"), "which is no range");
    bad(&format!(r#"uses: ["8"], {}"#, place("100.0")), "belongs to the use 8");
    refused("signals/beep", "#{", "signals/beep.rhai");
    refused("modulations/angle/index", "7", "modulations/angle/four.rhai: is a kind of modulations/angle/index.rhai");
    refused("signals/angle/four", &record("Four", ""), "is a kind of signals/angle/index.rhai");
    refused("modulations/four", &record("Four", ""), "has the name of");
}

#[test]
fn a_part_of_a_frame_has_so_many_bits_or_from_so_many_to_so_many() {
    let part = |bits: &str| format!("frame: [#{{ name: {}, bits: {bits}, {CITE} }}],", words("Data"));
    let base = with("signals/beep", &record("Beep", &part("[0, 2048]"))).unwrap();
    assert_eq!(one(&base, "beep")["frame"][0]["bits"], json!([0, 2048]));
    assert_eq!(one(&with("signals/beep", &record("Beep", &part("16"))).unwrap(), "beep")["frame"][0]["bits"], 16);
    refused("signals/beep", &record("Beep", &part("\"many\"")), "signals/beep.rhai");
    for none in ["0", "-3", "[8, 8]"] {
        refused("signals/beep", &record("Beep", &part(none)), "has no such width of \"Data\"");
    }
}

#[test]
fn what_the_records_share_is_held_to_the_same() {
    refused("sources/office/other", r#"#{ title: "t", publisher: "p", kind: "book", url: "https://example.org" }"#, "nothing cites other");
    refused("sources/office/std", r#"#{ title: "t", publisher: "p", kind: "book", url: "http://example.org" }"#, "no https address");
    refused("sources/office/std", r#"#{ title: "t" }"#, "sources/office/std.rhai");
    refused("sources/else/std", &tree()["sources/office/std"], "another source has the address");
    refused("sources/else/std", &tree()["sources/office/std"].replace("/std\"", "/other\""), "another source has this name");
    refused("vocabulary", "[1]", "vocabulary.rhai");
    refused("vocabulary", &format!("[{0}, {0}]", term("states", "", true)), "a key stands in it twice");
    refused("colours/red", "1", "knowledge/ has no such place");
    refused("red", "1", "knowledge/ has no such place");
    for (gone, why) in [("vocabulary", "vocabulary.rhai is missing"), ("signals/index", "signals/index.rhai is missing")] {
        let mut t = tree();
        t.remove(gone);
        assert!(load(&t, &plan()).unwrap_err().iter().any(|f| f.contains(why)), "{why}");
    }
}

#[test]
fn a_stated_value_agrees_within_its_law() {
    assert!(agrees(&json!(1187.5), 1187.0, 0.001) && !agrees(&json!(1187.5), 1180.0, 0.001));
    assert!(agrees(&json!([10, 20]), 15.0, 0.0) && !agrees(&json!([10, 20]), 21.0, 0.0));
    assert!(!agrees(&json!("many"), 1.0, 1.0));
    assert!(agrees(&json!({ "one_of": [56, 112] }), 112.0, 0.0) && !agrees(&json!({ "one_of": [56, 112] }), 80.0, 0.0));
}

#[test]
fn the_program_writes_checks_and_refuses() {
    let root = std::env::temp_dir().join(format!("waveglass-knowledge-{}", std::process::id()));
    let put = |path: &str, what: &str| {
        let file = root.join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, what).unwrap();
    };
    for (path, script) in tree() {
        put(&format!("knowledge/{path}.rhai"), &script);
    }
    put("knowledge/README.md", "not a record");
    let run = |args: &[&str]| {
        let out = Command::new(env!("CARGO_BIN_EXE_knowledge")).args(args).arg(&root).output().unwrap();
        (out.status.code(), String::from_utf8_lossy(&out.stderr).into_owned())
    };
    assert_eq!(run(&[]).0, Some(2), "there is no plan yet");
    put("server/allocations/cz.json", "{");
    assert_eq!(run(&[]).0, Some(2), "the plan is damaged");
    put("server/allocations/cz.json", &plan().to_string());
    assert_eq!(run(&["--check"]).0, Some(1), "nothing is written yet");
    assert_eq!(run(&[]), (Some(0), String::new()));
    assert_eq!(run(&["--check"]).0, Some(0));
    let kept: Value = serde_json::from_str(&std::fs::read_to_string(root.join("server/knowledge.json")).unwrap()).unwrap();
    assert_eq!(kept, load(&scripts(&root.join("knowledge")).unwrap(), &plan()).unwrap());
    // a record git was never given stays out of what is published
    let git = |args: &[&str]| assert!(Command::new("git").args(args).current_dir(&root).env_remove("GIT_DIR").env_remove("GIT_INDEX_FILE").output().unwrap().status.success(), "{args:?}");
    git(&["init", "-q"]);
    git(&["add", "knowledge"]);
    put("knowledge/signals/private.rhai", "#{");
    let (code, told) = run(&["--check"]);
    assert!(code == Some(0) && told.contains("left out: signals/private.rhai"), "{told}");
    git(&["add", "knowledge"]);
    assert_eq!(run(&["--check"]).0, Some(2), "staged, it is read");
    std::fs::remove_file(root.join("knowledge/signals/private.rhai")).unwrap();
    std::fs::write(root.join(".git/HEAD"), "x").unwrap();
    assert!(run(&["--check"]).1.contains("git: fatal"));
    std::fs::remove_dir_all(root.join(".git")).unwrap();
    put("knowledge/signals/beep.rhai", "#{");
    assert!(run(&["--check"]).1.contains("signals/beep.rhai"));
    put("knowledge/signals/beep.rhai", &tree()["signals/beep"]);
    std::fs::remove_file(root.join("server/knowledge.json")).unwrap();
    std::fs::create_dir(root.join("server/knowledge.json")).unwrap();
    assert_eq!(run(&[]).0, Some(2), "it cannot be written");
    std::fs::remove_dir_all(&root).unwrap();
    assert!(scripts(&root).is_err());
}

/// The wave of one record: how it is made, and what the vocabulary and the record say beside it.
fn wave(make: &str, terms: &[&str], own: &[(&str, &str)]) -> Result<Value, Vec<String>> {
    let mut t = tree();
    let all: Vec<String> = ["states", "bits", "rate", "speed", "envelope"].iter().chain(terms).map(|k| term(k, "", *k == "envelope")).collect();
    t.insert("vocabulary".into(), format!("[{}]", all.join(", ")));
    t.insert("modulations/angle/any".into(), record("A any", &format!("wave: {make}, {}", facts(own))));
    load(&t, &plan()).map(|b| one(&b, "any")["wave"].clone())
}

#[test]
fn a_wave_is_made_from_the_record_and_held_to_it() {
    let w = wave(r#"#{ kind: "frequency", index: 1.0, bt: 0.3 }"#, &["modulation_index", "symbol_rate", "constant_envelope"], &[("modulation_index", "[0.4, 0.6]"), ("symbol_rate", "9600"), ("constant_envelope", "true")]).unwrap();
    assert_eq!((&w["index"], &w["bt"], &w["states"], &w["hertz"]), (&json!(0.5), &json!(0.3), &json!(2.0), &json!(9600.0)), "a fact goes before a choice, and a tolerance by its middle");
    assert_eq!((&w["stated"], &w["unit"], &w["code"], &w["crest"]), (&json!(["index"]), &json!("symbols"), &json!(5), &json!(0.0)));
    assert!((w["occupied"].as_f64().unwrap() - 0.92).abs() < 0.06);
    let wrong = wave(r#"#{ kind: "phase", roll: 0.35 }"#, &["constant_envelope"], &[("constant_envelope", "true")]).unwrap_err();
    assert!(wrong[0].contains("says constant_envelope is true, and the envelope of its wave rises"), "{wrong:?}");
    assert!(wave(r#"#{ kind: "smoke" }"#, &[], &[]).unwrap_err()[0].contains("its wave is smoke"));
    assert!(wave(r#"#{ kind: "phase", colour: 1 }"#, &[], &[]).is_err(), "a field nobody knows");
}

#[test]
fn a_wave_counts_in_the_unit_of_its_kind() {
    for (make, key, value, unit, hertz) in [
        ("am", "highest_audio", "2500", "audio", Some(2500.0)), ("carriers", "carrier_spacing", "15000", "carriers", Some(15000.0)), ("chirp", "bandwidth", "125000", "chirp", Some(125000.0)),
        ("spread", "chip_rate", "1023000", "chips", Some(1023000.0)), ("hopping", "channel_spacing", "1000000", "channels", Some(1000000.0)), ("phase", "bit_rate", "1000", "symbols", Some(1000.0)), ("phase", "bit_rate", "[1, 2]", "symbols", None)] {
        let w = wave(&format!(r#"#{{ kind: "{make}" }}"#), &[key], &[(key, value)]).unwrap();
        assert_eq!((w["unit"].as_str(), w["hertz"].as_f64()), (Some(unit), hertz), "{make}");
    }
    let lora = wave(r#"#{ kind: "chirp" }"#, &["spreading_factor"], &[("spreading_factor", "#{ one_of: [9, 10] }")]).unwrap();
    assert_eq!((&lora["states"], &lora["stated"]), (&json!(512.0), &json!(["states"])));
    let fm = wave(r#"#{ kind: "fm", index: 5.0 }"#, &["deviation", "highest_audio"], &[("deviation", "75000")]).unwrap();
    assert_eq!(fm["hertz"], json!(15000.0), "the deviation is stated, so the chosen index says the audio");
    let both = wave(r#"#{ kind: "fm", index: 5.0 }"#, &["deviation", "highest_audio"], &[("deviation", "5000"), ("highest_audio", "2500")]).unwrap();
    assert_eq!((&both["index"], &both["hertz"]), (&json!(2.0), &json!(2500.0)));
}

#[test]
fn a_file_has_a_line_to_a_record() {
    let base = load(&tree(), &plan()).unwrap();
    let t = text(&base);
    assert_eq!(serde_json::from_str::<Value>(&t).unwrap(), base);
    assert_eq!(t.lines().filter(|l| l.starts_with("  {\"kind\"")).count(), 8);
}
