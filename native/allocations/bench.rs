//! What the converter costs, one line a figure. `--check` refuses a figure past its bound (exit 1).
use serde_json::json;
use std::path::Path;
use std::time::Instant;
use waveglass_allocations::{csv, plan, remarks, tables, text};

fn fastest<T>(n: usize, mut run: impl FnMut() -> T) -> f64 {
    (0..n).map(|_| {
        let t = Instant::now();
        std::hint::black_box(run());
        t.elapsed().as_secs_f64() * 1e3
    }).fold(f64::INFINITY, f64::min)
}

fn main() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let zip = std::fs::read(root.join("allocations/cz/spektrum.zip")).expect("the archive");
    let rules = std::fs::read_to_string(root.join("allocations/uses.rhai")).expect("the kinds");
    let mut wrong = 0;
    let mut figure = |name: &str, ms: f64, bound: f64| {
        println!("{name}: {ms:.3} ms{}", if ms <= bound { "" } else { "  <- past its bound" });
        wrong += usize::from(ms > bound);
    };
    let table = "1,\"a, b\",,\"c \"\"d\"\"\",2026\n".repeat(10_000);
    figure("native/allocations/csv.rs: 10 000 rows", fastest(10, || csv::cells(&table)), 100.0);
    let opened = tables(&zip).expect("tables");
    figure("native/allocations/lib.rs: the plan joined", fastest(10, || plan(&opened, &json!({}), &rules).expect("a plan")), 300.0);
    let said: Vec<&str> = opened["plan_translation"].iter().filter_map(|r| r.get("additional_info")).map(String::as_str).collect();
    figure("native/allocations/remarks.rs: every remark of the plan", fastest(10, || said.iter().map(|r| (remarks::channel(r), remarks::spacing(r))).collect::<Vec<_>>()), 50.0);
    figure("native/allocations/main.rs: from the archive to the file", fastest(5, || text(&plan(&tables(&zip).expect("tables"), &json!({}), &rules).expect("a plan"))), 1000.0);
    if wrong > 0 && std::env::args().any(|a| a == "--check") {
        std::process::exit(1);
    }
}
