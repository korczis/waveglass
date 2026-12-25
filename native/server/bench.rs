//! What the MCP server and the rendezvous cost: one line a figure. `--check` refuses a figure past its bound (exit 1);
//! the bounds leave a loaded CI runner room and still catch a tenfold loss.
use std::time::Instant;

use serde_json::json;
use waveglass::contract::check;
use waveglass::mcp::{describe, serve, Api};

/// The fastest of `n` runs, in milliseconds: the others measure the machine's other work.
fn fastest(n: usize, mut run: impl FnMut()) -> f64 {
    (0..n).map(|_| {
        let t = Instant::now();
        run();
        t.elapsed().as_secs_f64() * 1e3
    }).fold(f64::INFINITY, f64::min)
}

fn main() {
    let mut wrong = 0;
    let mut figure = |name: &str, ms: f64, bound: f64| {
        println!("{name}: {ms:.3} ms{}", if ms <= bound { "" } else { "  <- past its bound" });
        wrong += usize::from(ms > bound);
    };
    let api = Api::new("", "", "");
    let ask = |method: &str, params| format!("{}\n", json!({ "id": 1, "method": method, "params": params }));
    let say = |text: &str| {
        let mut out = Vec::new();
        serve(&api, text.as_bytes(), &mut out).expect("it answers");
        assert!(out.len() > 50);
    };
    let tools = ask("tools/list", json!({}));
    figure("tools/list", fastest(200, || say(&tools)), 5.0);
    let station = ask("tools/call", json!({ "name": "entity", "arguments": { "kind": "station", "id": "99-1-mhz" } }));
    figure("entity, one station", fastest(200, || say(&station)), 5.0);
    let audio: Vec<[f32; 2]> = (0..480_000).map(|i| [(i as f32 * 0.1).sin() / 2.0; 2]).collect();
    figure("listen, 10 s of audio described", fastest(5, || { describe(&audio).expect("audio"); }), 1000.0);
    let schema = serde_json::from_str(include_str!("../../server/remote-radio.schema.json")).expect("a schema");
    let about = json!({ "schema": "waveglass-remote-radio/1", "id": "attic", "name": "Attic", "driver": "sim", "device": "Simulated radio",
        "simulated": true, "covers": [1, 6000], "modes": ["wfm", "nfm", "am"], "listen": "all", "tune": "key" });
    figure("rendezvous, a radio's record checked", fastest(200, || check(&about, &schema, "the radio").expect("it matches")), 1.0);
    if std::env::args().any(|a| a == "--check") && wrong > 0 {
        std::process::exit(1);
    }
}
