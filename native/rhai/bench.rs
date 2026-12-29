//! What the protocol decoder and encoder cost: one line a figure, over native/rhai/protocol/
//! through the public JSON boundary `waveglass_rhai::call`. `--check` refuses a figure past its
//! bound (exit 1); the bounds leave a loaded CI runner room and still catch a large regression.
//!
//!   cargo bench --manifest-path native/rhai/Cargo.toml --bench protocol -- --check
use std::time::Instant;

use serde_json::{json, Value};
use waveglass_rhai::rules::Rules;
use waveglass_rhai::{call, raster};

const ITERATIONS: usize = 2_000;

fn record() -> Value {
    json!({ "id": "r", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.4 },
        "frame": { "bits": 8, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }], "fields": [{ "name": "id", "bits": 8 }] })
}

fn ok(v: &Value) -> &Value {
    assert!(v["ok"].is_array() || v["ok"].is_object(), "the request was refused: {v}");
    &v["ok"]
}

fn main() {
    let r = record();
    // one example burst, encoded once, then read ITERATIONS times
    let encoded = call(&json!({ "op": "encode", "record": r, "values": { "id": 165 } }).to_string());
    let runs = ok(&encoded)["runs"].clone();
    let burst = json!({ "op": "decode", "records": [r], "burst": { "runs": runs } }).to_string();
    let frame = json!({ "op": "encode", "record": r, "values": { "id": 165 } }).to_string();

    let mut wrong = 0;
    let mut figure = |name: &str, value: f64, unit: &str, holds: bool| {
        println!("{name}: {value:.2} {unit}{}", if holds { "" } else { "  <- past its bound" });
        wrong += usize::from(!holds);
    };

    // the decode is correct before it is timed
    let read = call(&burst);
    assert_eq!(ok(&read)[0]["raw"], "a5", "the burst reads back before timing: {read}");

    let t = Instant::now();
    for _ in 0..ITERATIONS {
        let _ = call(&burst);
    }
    let decode_us = t.elapsed().as_secs_f64() * 1e6 / ITERATIONS as f64;
    figure("decode one 8-bit burst, 4 rows", decode_us, "us", decode_us < 500.0);

    let t = Instant::now();
    for _ in 0..ITERATIONS {
        let _ = call(&frame);
    }
    let encode_us = t.elapsed().as_secs_f64() * 1e6 / ITERATIONS as f64;
    figure("encode one 8-bit frame, 4 rows", encode_us, "us", encode_us < 500.0);

    // a profile's rules (rules.rs): once a look and once a block, ten times a second each
    let rules = Rules::new([("squelch", "usual && tone_hz == 88.5"), ("floor", "higher(raise(usual, 2), median)")]).unwrap();
    let block = json!({ "open": true, "noise_db": -14.0, "level_db": -50.0, "tone_hz": 88.5, "off_hz": 0.0, "open_db": 6.0, "close_db": 4.0 });
    let look = json!({ "usual": vec![-80.0; 33], "median": -80.0 });
    for (name, given) in [("squelch", &block), ("floor", &look)] {
        assert_eq!(rules.ask(name, given).wrong, None);
        let t = Instant::now();
        for _ in 0..ITERATIONS {
            let _ = rules.ask(name, given);
        }
        let us = t.elapsed().as_secs_f64() * 1e6 / ITERATIONS as f64;
        figure(&format!("native/rhai/rules.rs: the {name} rule asked"), us, "us", us < 500.0);
    }

    // native/rhai/raster.rs, once for each raster of a script
    let t = Instant::now();
    let mut channels = 0;
    for i in 0..ITERATIONS {
        channels += raster::count(446.0, 447.0 + std::hint::black_box(i as f64), 0.0125, usize::MAX).unwrap_or(0);
    }
    let count_ns = t.elapsed().as_secs_f64() * 1e9 / ITERATIONS as f64;
    figure("count the channels of a raster", count_ns, "ns", count_ns < 1_000.0 && channels > ITERATIONS);

    if wrong > 0 && std::env::args().any(|a| a == "--check") {
        std::process::exit(1);
    }
}
