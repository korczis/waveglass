//! The server's digest of a watched band, held to the cases the page's is held to.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use serde_json::{json, Value};
use waveglass::watch::Watch;

/// Numbers by value: 98 and 98.0 are one.
fn alike(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => a.as_f64() == b.as_f64(),
        (Value::Array(a), Value::Array(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| alike(a, b)),
        (Value::Object(a), Value::Object(b)) => a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).is_some_and(|w| alike(v, w))),
        _ => a == b,
    }
}

#[test]
fn it_answers_as_the_page_does() {
    let cases: Vec<Value> = serde_json::from_str(include_str!("../../../test/watch-cases.json")).unwrap();
    for c in &cases {
        let mut w = Watch::default();
        c["frames"].as_array().unwrap().iter().for_each(|f| w.take(f));
        assert!(alike(&w.told(), &c["told"]), "{}: {}", c["name"], w.told());
    }
    let peaks: Vec<Value> = (0..30).map(|i| json!({ "hz": 97_000_000 + i * 100_000, "db": -20 - i % 5 })).collect();
    let mut w = Watch::default();
    w.take(&json!({ "freq": 100_000_000, "rate": 8_000_000, "rbw": 1000, "floor": -90, "simulated": true, "peaks": peaks }));
    let told = w.told();
    assert_eq!((told["signals"].as_array().unwrap().len(), &told["more"], &told["signals"][1]["mhz"]), (24, &json!(6), &json!(97.5)));
}
