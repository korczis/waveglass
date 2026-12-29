//! The rules of a protocol's record (native/rhai/record.rs), asked as the build, the server and the page ask
//! them. Every shipped record passes; each rule is shown the record it must refuse.
use serde_json::{json, Value};
use waveglass_rhai::call;

fn ask(q: Value) -> Value {
    call(&q.to_string())["ok"].clone()
}
fn kinds() -> Value {
    serde_json::from_str::<Value>(include_str!("../../../server/kinds.json")).unwrap()["kinds"].clone()
}
fn records() -> Vec<Value> {
    serde_json::from_str::<Value>(include_str!("../../../server/protocols.json")).unwrap()["protocols"].as_array().unwrap().clone()
}
fn record(id: &str) -> Value {
    records().into_iter().find(|r| r["id"] == id).unwrap()
}
fn wrong(r: &Value) -> String {
    ask(json!({ "op": "wrong", "record": r, "kinds": kinds() })).as_array().unwrap().iter().map(|s| s.as_str().unwrap()).collect::<Vec<_>>().join(" | ")
}
fn proven(r: &Value) -> String {
    ask(json!({ "op": "proven", "record": r })).as_array().unwrap().iter().map(|s| s.as_str().unwrap()).collect::<Vec<_>>().join(" | ")
}
/// The record with `path` (a JSON pointer) set to `to`, or taken away where that is null.
fn with(r: &Value, changes: &[(&str, Value)]) -> Value {
    let mut r = r.clone();
    for (path, to) in changes {
        let (parent, key) = path.rsplit_once('/').unwrap();
        let at = r.pointer_mut(parent).unwrap_or_else(|| panic!("no {path}"));
        match at {
            Value::Object(m) if to.is_null() => { m.remove(key); }
            Value::Object(m) => { m.insert(key.into(), to.clone()); }
            Value::Array(a) if key == "-" => a.push(to.clone()),
            Value::Array(a) => a[key.parse::<usize>().unwrap()] = to.clone(),
            _ => panic!("{path} leads nowhere"),
        }
    }
    r
}
/// Two invented devices that key their bits in cells.
fn meter() -> Value {
    json!({ "id": "cellar-meter", "radio": { "kind": "ook", "mhz": 433.92, "within": 0.15 }, "line": { "code": "manchester", "cell": 500, "gap": 4000, "tolerance": 0.25 },
        "frame": { "bits": 32, "repeats": 1, "after": [12, 1] }, "checks": [{ "kind": "xor", "width": 8, "over": [0, 24] }],
        "fields": [{ "name": "id", "bits": 8 }, { "name": "temperature", "bits": 16, "signed": true, "scale": 0.1 }, { "bits": 8, "check": true }],
        "example": { "raw": "5a00d78d", "values": { "id": 90, "temperature": 21.5 } } })
}
fn probe() -> Value {
    json!({ "id": "cellar-probe", "radio": { "kind": "ook", "mhz": 433.92, "within": 0.15 }, "line": { "code": "nrz", "cell": 100, "gap": 3000, "tolerance": 0.25 },
        "frame": { "bits": 25, "repeats": 1, "after": [16, 43565] }, "fields": [{ "name": "id", "bits": 8 }, { "name": "humidity", "bits": 8 }, { "bits": 8, "check": true }, { "bits": 1, "check": true }],
        "checks": [{ "kind": "lfsr", "width": 8, "gen": 152, "key": 241, "over": [0, 16] }, { "kind": "parity", "width": 1, "over": [0, 24], "odd": true }],
        "example": { "raw": "0729ff1", "values": { "id": 7, "humidity": 41 } } })
}
fn refused(of: &Value, cases: &[(&[(&str, Value)], &str)]) {
    assert_eq!(wrong(of), "", "{}", of["id"]);
    for (changes, says) in cases {
        let said = wrong(&with(of, changes));
        assert!(said.contains(says), "{} {changes:?}: {said:?}", of["id"]);
    }
}

#[test]
fn every_shipped_record_holds_and_is_admitted_as_it_is() {
    let all = records();
    for r in &all {
        assert_eq!(wrong(r), "", "{}", r["id"]);
        let made = ask(json!({ "op": "admit", "id": r["id"], "record": r, "kinds": kinds() }));
        assert_eq!((&made["wrong"], &made["record"]), (&json!([]), r), "{}", r["id"]);
    }
    assert_eq!(ask(json!({ "op": "collides", "records": all })), json!([]));
    refused(&record("alecto-v1-rain"), &[(&[("/fields/3/min", json!(-1))], "its min is inside what rain can be, from 0")]); // rain has no most
    assert_eq!((wrong(&meter()), proven(&meter()), wrong(&probe()), proven(&probe())), Default::default());
}

#[test]
fn a_record_of_pairs_is_held_to_its_rules() {
    let n = record("nexus-th");
    refused(&n, &[
        (&[("/radio/kind", json!("fsk"))], "nothing here reads a radio of the kind fsk"),
        (&[("/line", Value::Null)], "line is missing"),
        (&[("/example/raw", Value::Null)], "example.raw is missing"),
        (&[("/fields/0/bits", Value::Null)], "fields[0].bits is missing"),
        (&[("/frame/bits", json!(37))], "the fields hold 36 bits, the frame 37"),
        (&[("/line/zero", Value::Null)], "a line of pairs needs line.zero"),
        (&[("/line/cell", json!(100))], "a line of pairs has no line.cell"),
        (&[("/line/one", json!([500, 1300]))], "zero and one cannot be told apart"),
        (&[("/frame/after", json!([12, 1]))], "frame.after is for a coding of cells"),
        (&[("/checks/0/times", json!(13))], "13 equal rows are asked for, 12 are sent"),
        (&[("/checks/0/times", json!(2))], "ask for 3"),
        (&[("/checks/0/poly", json!(7))], "the check agree has no poly"),
        (&[("/checks/0/kind", json!("luck"))], "there is no check luck"),
        (&[("/checks/-", json!({ "kind": "crc", "width": 8, "poly": 7, "init": 0, "over": [0, 28] }))], "1 sums are stated and 0 stand in the frame"),
        (&[("/frame/lead", json!([1, 2]))], "frame.lead is the fewest"),
        (&[("/frame/tail", json!(2))], "only a sum in the frame makes that safe"),
        (&[("/fields/0/name", json!("serial"))], "named serial, which server/kinds.json does not know"),
        (&[("/fields/0/name", json!("humidity"))], "names humidity again"),
        (&[("/fields/0/name", json!("battery_ok"))], "battery_ok is a boolean, in 8 bits"),
        (&[("/fields/2/fixed", json!(2))], "fields[2] is fixed"),
        (&[("/fields/0/signed", json!(true)), ("/fields/0/magnitude", json!(true))], "two ways to be negative"),
        (&[("/fields/0/absent", json!(256))], "absent does not fit its 8 bits"),
        (&[("/fields/6/min", json!(-1))], "its min is inside what humidity can be, from 0 to 100"),
        (&[("/fields/6/min", json!(100))], "its min is inside what humidity can be, from 0 to 100"),
        (&[("/fields/1/min", json!(1))], "battery_ok has no least, so no min"),
        (&[("/fields/0/little", json!(true)), ("/fields/0/lsb", json!(true))], "has one order of bits at most"),
        (&[("/fields/4/little", json!(true))], "12 bits are no whole bytes"),
        (&[("/fields/1/bcd", json!(true))], "1 bits are no whole digits"),
        (&[("/fields/0/fahrenheit", json!(true))], "degrees Fahrenheit need a scale"),
        (&[("/fields/0/flip", json!(true))], "only a single bit is turned over"),
        (&[("/fields/0/only", json!([1, 256]))], "is only one of its numbers"),
        (&[("/fields/0/of", json!([1, 256]))], "not every number of it fits its 8 bits"),
        (&[("/fields/0/of", json!([1, 2])), ("/fields/0/signed", json!(true))], "its bits are compared as they stand"),
        (&[("/fields/0/spare", json!(true))], "is spare: it has bits and nothing else"),
        (&[("/fields/2/of", json!([0, 1]))], "is one of its numbers: it has bits and nothing else"),
        (&[("/fields/0/tristate", json!(true))], "the line says in open"),
        (&[("/fields/4/digits", json!([0, 0, 2]))], "so it has no signed"),
        (&[("/fields/4/digits", json!([0, 0, 2]))], "its digits are 0 and 1"),
        (&[("/fields/1/digits", json!([0, 1, 2]))], "a symbol is two bits"),
        (&[("/panel", json!([{ "show": "lamp", "of": "humidity" }]))], "panel[0]: lamp shows a yes or a no"),
    ]);
    // turned over, a list of two is a yes and a no
    let two = with(&n, &[("/fields/3", json!({ "name": "alarm", "bits": 2, "of": [0, 3], "flip": true }))]);
    assert_eq!(wrong(&two), "");
}

#[test]
fn a_lone_row_and_its_sum_are_held_to_theirs() {
    let last = record("wh2")["fields"].as_array().unwrap().len() - 1;
    let end = |key: &str| format!("/fields/{last}/{key}");
    refused(&record("wh2"), &[
        (&[("/frame/repeats", json!(2))], "without a mark a frame is one row"),
        (&[("/line/zero", json!([500, 2000]))], "a bit is told by its pulse"),
        (&[("/fields/0/fixed", json!(255))], "a constant that begins with a zero"),
        (&[(&end("name"), json!("id"))], "is the check: it has bits and nothing else"),
        (&[("/checks/0/init", Value::Null)], "the check crc needs init"),
        (&[("/checks/0/width", json!(9))], "the sum has 9 bits, its place 8"),
        (&[("/checks/0/poly", json!(256))], "poly does not fit 8 bits"),
        (&[("/checks/0/over", json!([0, 33]))], "the sum covers itself"),
        (&[("/checks/0/over", json!([0, 20])), ("/checks/0/reflect", json!(true))], "of whole bytes"),
        (&[("/checks/0/width", json!(4)), (&end("bits"), json!(4)), ("/frame/bits", json!(record("wh2")["frame"]["bits"].as_i64().unwrap() - 4)), ("/checks/0/poly", json!(3))], "fewer than 8 bits proves no lone row"),
        (&[("/checks/0", json!({ "kind": "sum", "width": 8, "unit": 8, "over": [0, 20] }))], "the sum adds 8 bits at a time, and covers 20"),
    ]);
}

#[test]
fn a_number_in_two_places_and_the_sums_with_a_turn_are_held_to_theirs() {
    // the low byte of a counter, a constant and its high byte, under a sum of whole bytes
    let tips = json!({ "id": "tips", "radio": { "kind": "ook", "mhz": 433.92, "within": 0.15 }, "line": { "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 },
        "frame": { "bits": 32, "repeats": 3 }, "checks": [{ "kind": "sum", "width": 8, "unit": 8, "over": [0, 24], "wrap": true, "add": 86 }, { "kind": "agree", "times": 2 }],
        "fields": [{ "name": "rain", "bits": 8, "high": [16, 8], "scale": 0.5 }, { "bits": 8, "fixed": 170 }, { "bits": 8, "spare": true }, { "bits": 8, "check": true }],
        "example": { "raw": "2caa012e", "values": { "rain": 150.0 } } });
    refused(&tips, &[
        (&[("/fields/0/high", json!([8, 8]))], "its high bits are spare ones"),
        (&[("/fields/0/high", json!([24, 8]))], "its high bits are spare ones"),
        (&[("/fields/0/high", json!([16, 0]))], "its high bits are spare ones"),
        (&[("/fields/0/lsb", json!(true))], "it is a plain number with a name"),
        (&[("/checks/0/over", json!([0, 16]))], "rain stands under no check"),
        (&[("/checks/0/minus", json!(true))], "wraps or is taken from nothing, not both"),
        (&[("/checks/0/pad", json!(4))], "the sum adds 8 bits at a time"),
        (&[("/checks/0", json!({ "kind": "crc", "width": 8, "poly": 49, "init": 0, "over": [0, 24], "fold": 9 }))], "folds 9 bits at a time, and covers 24"),
    ]);
    assert_eq!(proven(&tips), "");
    // both of its bytes are read: a frame whose high byte is another says another number
    let more = with(&tips, &[("/example/values/rain", json!(278.0))]);
    assert!(proven(&more).contains("make 2caa022f"), "{}", proven(&more));
}

/// Four devices whose whole check was measured on recordings, each with an invented frame that its check holds.
#[test]
fn a_folded_a_padded_and_a_wrapped_check_prove_the_devices_they_were_made_for() {
    let agree = |times: u64| json!({ "kind": "agree", "times": times });
    let check = |bits: u64| json!({ "bits": bits, "check": true });
    let wrapped = json!([{ "kind": "sum", "width": 8, "unit": 8, "over": [0, 24], "add": 86, "wrap": true }, agree(3)]);
    let folded = json!([{ "kind": "crc", "width": 8, "poly": 49, "init": 83, "over": [0, 32], "fold": 8 }, agree(2)]);
    let rain = json!([{ "bits": 4, "fixed": 3 }, { "name": "id", "bits": 20 }, { "name": "battery_ok", "bits": 1, "flip": true }, { "bits": 7, "spare": true },
        { "name": "rain", "bits": 8, "high": [48, 8], "signed": true, "add": 10, "scale": 0.254 }, { "bits": 8, "fixed": 170 }, { "bits": 8, "spare": true }, { "bits": 8, "check": true }]);
    for (id, changes) in [
        ("lacrosse-tx141-bv2", vec![("/checks", wrapped.clone()), ("/fields/5", check(8)), ("/example/raw", json!("5a92cb0f00"))]),
        ("lacrosse-tx141-bv3", vec![("/checks", wrapped), ("/fields/5", check(8)), ("/example/raw", json!("5a92cb0f0"))]),
        ("tfa-drop", vec![("/fields", rain), ("/example/raw", json!("3123450050aa0076")), ("/example/values/rain", json!(22.86))]),
    ] {
        let whole = with(&record(id), &changes);
        assert_eq!((wrong(&whole), proven(&whole)), Default::default(), "{id}");
        assert_eq!(ask(json!({ "op": "examine", "records": [whole], "burst": { "runs": ask(json!({ "op": "encode", "record": whole, "values": whole["example"]["values"] }))["runs"] } }))["reading"]["integrity"], "passed", "{id}");
    }
    // the Auriol HG02832 has the timing and the fields of a GT-WT-03, and a remainder where that one has eight bits and a zero
    let (gt, runs) = (record("gt-wt-03"), |r: &Value| ask(json!({ "op": "encode", "record": r, "values": r["example"]["values"] }))["runs"].clone());
    let fields: Vec<Value> = gt["fields"].as_array().unwrap().iter().take(6).cloned().chain([check(8)]).collect();
    let hg = with(&gt, &[("/id", json!("hg02832")), ("/frame/bits", json!(40)), ("/fields", json!(fields)), ("/checks", folded), ("/example/raw", json!("5a3a10d746")), ("/example/values/humidity", json!(58)), ("/example/values/temperature", json!(21.5))]);
    assert_eq!((wrong(&hg), proven(&hg)), Default::default());
    for (sent, by) in [(&hg, "hg02832"), (&gt, "gt-wt-03")] {
        assert_eq!(ask(json!({ "op": "examine", "records": [hg, gt], "burst": { "runs": runs(sent) } }))["reading"]["protocol"], by);
    }
    // the sum of digits whose last one lacks a bit, as a GT-WT-02 sends it
    let digits = json!({ "id": "digits", "radio": { "kind": "ook", "mhz": 433.92, "within": 0.15 }, "line": { "zero": [550, 2060], "one": [550, 4090], "mark": [550, 9000], "tolerance": 0.25 }, "frame": { "bits": 37, "repeats": 6 },
        "checks": [{ "kind": "sum", "width": 6, "unit": 4, "over": [0, 31], "pad": 1 }, agree(3)],
        "fields": [{ "name": "id", "bits": 24 }, { "name": "humidity", "bits": 7 }, { "bits": 6, "check": true }], "example": { "raw": "5a10d77571", "values": { "id": 5902551, "humidity": 58 } } });
    assert_eq!((wrong(&digits), proven(&digits)), Default::default());
}

#[test]
fn cells_and_complements_are_held_to_theirs() {
    refused(&meter(), &[
        (&[("/line/cell", Value::Null)], "manchester needs line.cell"),
        (&[("/line/zero", json!([1, 2]))], "manchester has no line.zero"),
        (&[("/line/complement", json!(true))], "manchester has no line.complement"),
        (&[("/frame/after", Value::Null)], "needs frame.after"),
        (&[("/frame/after", json!([3, 1]))], "frame.after is 12 to 32 bits"),
        (&[("/frame/after", json!([12, 0xaaa]))], "only repeats itself"),
        (&[("/frame/lead", json!([1, 2]))], "has no frame.lead"),
        (&[("/line/gap", json!(900))], "line.gap is 3 to 64 cells"),
        (&[("/checks/0/over", json!([0, 0]))], "covers no bit"),
        (&[("/checks/0/over", json!([0, 16]))], "temperature stands under no check"),
        (&[("/checks/0/over", json!([0, 20]))], "takes 8 bits at a time"),
        (&[("/checks", json!([{ "kind": "agree", "times": 3 }]))], "only a check in the frame proves one"),
        (&[("/checks/0/little", json!(true)), ("/checks/0/lsb", json!(true))], "in one order"),
    ]);
    refused(&probe(), &[
        (&[("/line/first", json!("gap"))], "nrz has no line.first"),
        (&[("/frame/after", json!([16, 0x5555]))], "only repeats itself"),
        (&[("/line/gap", json!(2500))], "line.gap is 26 to 64 cells"),
        (&[("/checks/0/gen", json!(127))], "its keys run out"),
        (&[("/checks/0/key", json!(256))], "key does not fit 8 bits"),
        (&[("/checks/0/width", json!(3))], "has 4 bits at least"),
        (&[("/checks/1/width", json!(2))], "a parity is one bit"),
        (&[("/checks/-", probe()["checks"][1].clone()), ("/fields/-", json!({ "bits": 1, "check": true })), ("/frame/bits", json!(26))], "is stated twice"),
    ]);
    refused(&record("klikaanklikuit"), &[
        (&[("/line/mark", Value::Null)], "a line of bits and complements has a mark"),
        (&[("/line/first", json!("gap"))], "and its pulses first"),
        (&[("/frame/lead", json!([1, 2]))], "has no frame.lead"),
        (&[("/frame/tail", json!(2))], "has no frame.tail"),
    ]);
}

#[test]
fn a_record_of_mode_s_says_no_timing_of_its_own() {
    refused(&record("mode-s"), &[
        (&[("/line", json!({}))], "line is not for mode-s to say"),
        (&[("/example/frames", Value::Null)], "example.frames is missing"),
        (&[("/example/frames/0", json!("x".repeat(28)))], "is no frame of 14 bytes"),
        (&[("/fields/1/bits", json!(8))], "fields[1] has a width"),
    ]);
}

#[test]
fn an_example_proves_its_record_or_says_how_not() {
    let n = record("nexus-th");
    assert_eq!(proven(&n), "");
    let last = n["fields"].as_array().unwrap().len() - 1;
    for (changes, says) in [
        (("/example/values/channel", json!(9)), "does not encode: channel does not fit"),
        (("/example/raw", json!("5a9ff4f3e")), "make 5a9ff4f3f, not 5a9ff4f3e"),
        ((&*format!("/fields/{last}/max"), json!(50)), "is not read back"),
        (("/example/values/extra", json!(1)), "the example's extra is read as nothing, not 1"),
    ] {
        let said = proven(&with(&n, &[changes]));
        assert!(said.contains(says), "{says}: {said}");
    }
    let refused = ask(json!({ "op": "admit", "id": "x", "record": with(&n, &[("/example/raw", json!("00"))]), "kinds": kinds() }));
    assert!(refused["record"].is_null() && refused["wrong"][0].as_str().unwrap().contains("not 00"), "{refused}");
}

#[test]
fn an_example_another_record_reads_is_refused_unless_both_name_the_other() {
    let n = record("nexus-th");
    let twin = with(&n, &[("/id", json!("twin"))]);
    let collides = |records: Value| ask(json!({ "op": "collides", "records": records }));
    assert_eq!(collides(json!([n, twin])), json!([["nexus-th", "its example is read by twin too"], ["twin", "its example is read by nexus-th too"]]));
    let named = |r: &Value, rival: &str| with(r, &[("/rivals", json!([rival]))]);
    assert_eq!(collides(json!([named(&n, "twin"), named(&twin, "nexus-th")])), json!([]));
    assert_eq!(collides(json!([named(&n, "gone")])), json!([["nexus-th", "its rival gone is no protocol"]]));
}
