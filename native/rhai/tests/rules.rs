//! The rules of a receive profile: the cases the page's module is held to as well (test/rule-cases.json).
use serde_json::{json, Value};
use waveglass_rhai::{call, rules::{Rules, LONGEST}};

fn cases() -> Value {
    serde_json::from_str(include_str!("../../../test/rule-cases.json")).unwrap()
}
fn near(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Array(a), Value::Array(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| near(a, b)),
        (Value::Bool(_), _) | (_, Value::Bool(_)) => a == b,
        _ => (a.as_f64().unwrap() - b.as_f64().unwrap()).abs() < 1e-9,
    }
}

#[test]
fn every_case_is_answered_by_the_library_and_by_the_host() {
    let all = cases();
    for c in all["cases"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let mut given = all.get(name).cloned().unwrap_or(json!({}));
        given.as_object_mut().unwrap().extend(c["given"].as_object().cloned().unwrap_or_default());
        let text: Vec<(&str, &str)> = c["rule"].as_str().map(|r| (name, r)).into_iter().collect();
        let rules = Rules::new(text.iter().copied());
        let texts: serde_json::Map<String, Value> = text.iter().map(|(k, v)| (k.to_string(), json!(v))).collect();
        let host = call(&json!({ "op": "rule", "rules": texts, "name": name, "given": given }).to_string());
        if let Some(says) = c["refused"].as_str() {
            let why = rules.err().unwrap_or_else(|| panic!("{c} was taken"));
            assert!(why[0].0 == name && why[0].1.contains(says), "{c}: {why:?}");
            assert!(host["error"]["message"].as_str().unwrap().contains(says), "{c}: {host}");
            continue;
        }
        let rules = rules.unwrap_or_else(|e| panic!("{c}: {e:?}"));
        assert_eq!(rules.has(name), !text.is_empty());
        let d = rules.ask(name, &given);
        assert!(near(&d.value, &c["value"]) && near(&host["ok"]["value"], &c["value"]), "{c}: {d:?} {host}");
        match c["wrong"].as_str() {
            None => assert!(d.wrong.is_none() && host["ok"].get("wrong").is_none(), "{c}: {d:?}"),
            Some(says) => assert!(d.wrong.unwrap().contains(says) && host["ok"]["wrong"].as_str().unwrap().contains(says), "{c}: {host}"),
        }
    }
}

#[test]
fn a_rule_is_short_and_ends() {
    let refused = |text: &str| Rules::new([("squelch", text)]).err().unwrap()[0].1.clone();
    assert!(refused(&format!("true{}", " ".repeat(LONGEST))).contains("more than 256"));
    // deeper than the parser goes, and more work than one asking may take
    assert!(!refused(&format!("{}true{}", "(".repeat(100), ")".repeat(100))).is_empty());
    // every one that is wrong is named, not only the first
    let all = Rules::new([("squelch", "nobody"), ("floor", "usual"), ("afc", "nothing")]).err().unwrap();
    assert_eq!(all.iter().map(|(n, _)| n.as_str()).collect::<Vec<_>>(), ["squelch", "afc"]);
}
