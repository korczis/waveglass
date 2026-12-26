//! What the knowledge base costs, one line a figure. `--check` refuses a figure past its bound (exit 1).
use std::path::Path;
use std::time::Instant;
use waveglass_knowledge::{load, scripts, text};

fn main() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let plan = serde_json::from_str(&std::fs::read_to_string(root.join("server/allocations/cz.json")).expect("the plan")).expect("json");
    let mut wrong = 0;
    let mut figure = |name: &str, bound: f64, run: &dyn Fn() -> usize| {
        let ms = (0..10).map(|_| {
            let t = Instant::now();
            std::hint::black_box(run());
            t.elapsed().as_secs_f64() * 1e3
        }).fold(f64::INFINITY, f64::min);
        println!("{name}: {ms:.3} ms{}", if ms <= bound { "" } else { "  <- past its bound" });
        wrong += usize::from(ms > bound);
    };
    let dir = root.join("knowledge");
    let tree = scripts(&dir).expect("knowledge/");
    let base = load(&tree, &plan).expect("a knowledge base");
    figure("native/knowledge/lib.rs: every record checked, completed and ordered", 2000.0, &|| load(&tree, &plan).expect("a base")["records"].as_array().map_or(0, Vec::len));
    figure("native/knowledge/wave.rs: the wave of every record, inside the above", 2000.0, &|| load(&tree, &plan).expect("a base")["records"].as_array().map_or(0, |r| r.iter().filter(|r| r["wave"].is_object()).count()));
    figure("native/knowledge/record.rs: the file written", 200.0, &|| text(&base).len());
    figure("native/knowledge/main.rs: from the folder to the file", 2500.0, &|| text(&load(&scripts(&dir).expect("knowledge/"), &plan).expect("a base")).len());
    if wrong > 0 && std::env::args().any(|a| a == "--check") {
        std::process::exit(1);
    }
}
