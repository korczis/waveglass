//! What remembering and asking cost, as the page does both. `--check` fails past the bounds, which
//! leave a hosted runner room. (native/survey/lib.rs, native/survey/page.rs, native/json/lib.rs)
use std::time::Instant;

use serde_json::{json, Value};
use waveglass_survey::page::call;

fn main() {
    let (check, mut past) = (std::env::args().any(|a| a == "--check"), 0);
    let mut figure = |what: &str, request: &Value, bound: f64| {
        let text = request.to_string();
        let ms = (0..100).map(|_| { let t = Instant::now(); assert!(call(&text)["error"].is_null()); t.elapsed().as_secs_f64() * 1e3 }).fold(f64::INFINITY, f64::min);
        println!("{what}: {ms:.3} ms of {bound}{}", if ms < bound { "" } else { "  <- past its bound" });
        past += usize::from(ms >= bound);
    };
    call(&json!({ "op": "begin", "bands": [] }).to_string());
    let peaks: Vec<_> = (0..32).map(|k| json!({ "hz": 99_100_000 + k * 25_000, "db": -40 })).collect();
    figure("a frame remembered", &json!({ "op": "see", "here": 1, "frame": { "t": 1, "freq": 100_000_000, "rate": 2_400_000, "floor": -80, "db": vec![-80.5; 1024], "peaks": peaks } }), 5.0);
    figure("the signals", &json!({ "op": "ask", "question": "emissions", "here": 2 }), 20.0);
    figure("the range in 200 stretches", &json!({ "op": "ask", "question": "survey", "here": 2, "args": { "from_mhz": 24, "to_mhz": 1766, "points": 200 } }), 60.0);
    if check && past > 0 { std::process::exit(1); }
}
