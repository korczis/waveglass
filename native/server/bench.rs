//! What the MCP server and a radio's many readers cost: one line a figure. `--check` refuses a figure past its bound (exit 1);
//! the bounds leave a loaded CI runner room and still catch a tenfold loss.
use std::time::Instant;

use serde_json::json;
use waveglass::hub::{Bounds, Hub, Next};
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
    // one frame of 4096 bins to every reader a radio takes
    let bounds = Bounds { readers: 64, queue: 8, patience: 100 };
    let (tell, frames) = std::sync::mpsc::channel::<Vec<u8>>();
    let frames = std::sync::Mutex::new(frames);
    let hub = Hub::new(bounds, move |feed| while frames.lock().expect("the frames").recv().is_ok_and(|f| feed.put(f)) {});
    let readers: Vec<_> = (0..64).map(|_| hub.join().expect("a seat")).collect();
    figure("a frame to 64 readers", fastest(200, || {
        tell.send(vec![b'x'; 30_000]).expect("the hub");
        readers.iter().for_each(|r| assert!(matches!(r.next(std::time::Duration::from_secs(1)), Next::Item { .. })));
    }), 5.0);
    if std::env::args().any(|a| a == "--check") && wrong > 0 {
        std::process::exit(1);
    }
}
