//! What each part of the protocol decoder costs (native/rhai/protocol/): one line a figure, asked through
//! `encode` and `examine` with an invented record that needs that part. `--check` refuses a figure past its
//! bound (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss.
use std::time::Instant;

use serde_json::{json, Value};
use waveglass_dsp::devices::protocol::{encode, examine, rank, shape};

/// A record of this line and these checks: a number, a temperature and room for the checks.
fn record(line: Value, frame: Value, checks: Value) -> Value {
    let mut fields = vec![json!({ "bits": 4, "fixed": 5 }), json!({ "name": "id", "bits": 12 }), json!({ "name": "temperature", "bits": 16, "signed": true, "scale": 0.1 })];
    fields.extend(checks.as_array().expect("a list").iter().filter(|c| c["kind"] != "agree").map(|c| json!({ "bits": c["width"], "check": true })));
    let bits: u64 = fields.iter().filter_map(|f| f["bits"].as_u64()).sum();
    let mut r = json!({ "id": "b", "line": line, "frame": frame, "checks": checks, "fields": fields });
    r["frame"]["bits"] = json!(bits);
    r
}

fn main() {
    let mut wrong = 0;
    let mut figure = |name: &str, us: f64, most: f64| {
        println!("{name}: {us:.1} us{}", if us < most { "" } else { "  <- past its bound" });
        wrong += usize::from(us >= most);
    };
    // the fastest of many: what it costs, not what else the machine was doing
    let least = |f: &dyn Fn()| (0..400).map(|_| { let t = Instant::now(); f(); t.elapsed().as_secs_f64() * 1e6 }).fold(f64::INFINITY, f64::min);
    let pairs = json!({ "zero": [500, 1000], "one": [500, 2000], "mark": [500, 4000], "tolerance": 0.25 });
    let cells = |code: &str| json!({ "code": code, "cell": 100, "gap": 3000, "tolerance": 0.25 });
    let (rows, lone, after) = (json!({ "repeats": 12 }), json!({ "repeats": 3 }), json!({ "repeats": 3, "after": [16, 0xaa2d] }));
    let crc = json!([{ "kind": "crc", "width": 8, "poly": 7, "init": 0, "over": [0, 32] }]);
    let v = json!({ "id": 90, "temperature": 21.5 });
    for (parts, r) in [
        ("native/rhai/protocol/coding/pairs.rs and native/rhai/protocol/check/agree.rs, twelve equal rows", record(pairs.clone(), rows, json!([{ "kind": "agree", "times": 3 }]))),
        ("native/rhai/protocol/coding/cells.rs and native/rhai/protocol/coding/manchester.rs, three rows", record(cells("manchester"), after.clone(), crc.clone())),
        ("native/rhai/protocol/coding/cells.rs and native/rhai/protocol/coding/nrz.rs, three rows", record(cells("nrz"), after, crc.clone())),
        ("native/rhai/protocol/coding/complement.rs, three rows", record(json!({ "complement": true, "zero": [250, 250], "one": [250, 1250], "mark": [250, 2500], "tolerance": 0.25 }), lone.clone(), json!([{ "kind": "agree", "times": 3 }]))),
        ("native/rhai/protocol/check/crc.rs", record(pairs.clone(), lone.clone(), crc)),
        ("native/rhai/protocol/check/sum.rs", record(pairs.clone(), lone.clone(), json!([{ "kind": "sum", "width": 8, "unit": 8, "over": [0, 32] }]))),
        ("native/rhai/protocol/check/xor.rs", record(pairs.clone(), lone.clone(), json!([{ "kind": "xor", "width": 8, "over": [0, 32] }]))),
        ("native/rhai/protocol/check/lfsr.rs", record(pairs.clone(), lone.clone(), json!([{ "kind": "lfsr", "width": 8, "gen": 0x98, "key": 0xf1, "over": [0, 32] }]))),
        ("native/rhai/protocol/check/parity.rs", record(pairs, lone, json!([{ "kind": "parity", "width": 1, "over": [0, 32] }]))),
    ] {
        let sent = encode(&r, &v).expect("the record encodes");
        let burst = json!({ "runs": sent["runs"] });
        let records = [r];
        assert_eq!(examine(&records, &burst).expect("a burst")["reading"]["values"], v, "{parts}");
        figure(&format!("{parts}: a burst read"), least(&|| { let _ = examine(&records, &burst); }), 2000.0);
        if parts.contains("coding/pairs") {
            figure("native/rhai/protocol/encode.rs, native/rhai/protocol/field.rs, native/rhai/protocol/frame.rs and native/rhai/protocol/bits.rs: a burst made", least(&|| { let _ = encode(&records[0], &v); }), 2000.0);
            // twenty-five records, as many as the library had when this was measured
            let many: Vec<Value> = (0..25).map(|_| records[0].clone()).collect();
            let runs: Vec<f64> = burst["runs"].as_array().expect("a burst").iter().filter_map(Value::as_f64).collect();
            figure("native/rhai/protocol/shape.rs: what a burst looks like", least(&|| { let _ = shape(&runs); }), 2000.0);
            figure("native/rhai/protocol/rank.rs: a burst ranked among 25 records", least(&|| { let _ = rank(&many, &burst, 5); }), 20_000.0);
            figure("native/rhai/protocol/mod.rs and native/rhai/protocol/burst.rs, with native/rhai/protocol/check/mod.rs and native/rhai/protocol/coding/mod.rs: a burst weighed by 25 records", least(&|| { let _ = examine(&many, &burst); }), 20_000.0);
        }
    }
    // twelve pins of three states, two bits each, and a list: a remote with code wheels
    let wheels = [json!({ "id": "w", "line": { "zero": [1, 3], "one": [3, 1], "mark": [1, 31], "unit": [150, 600], "tolerance": 0.35, "open": 1 },
        "frame": { "bits": 24, "repeats": 4 }, "checks": [{ "kind": "agree", "times": 3 }],
        "fields": [{ "name": "id", "bits": 16, "digits": [0, 1, 2], "lsb": true }, { "bits": 4, "fixed": 1 }, { "name": "on", "bits": 4, "of": [4, 5] }] })];
    let v = json!({ "id": 6020, "on": true });
    let burst = json!({ "runs": encode(&wheels[0], &v).expect("the record encodes")["runs"] });
    assert_eq!(examine(&wheels, &burst).expect("a burst")["reading"]["values"], v);
    figure("native/rhai/protocol/states.rs, twelve pins: a burst read", least(&|| { let _ = examine(&wheels, &burst); }), 2000.0);
    figure("native/rhai/protocol/states.rs, twelve pins: a burst made", least(&|| { let _ = encode(&wheels[0], &v); }), 2000.0);
    // the longest burst the decoder takes, every third run of it a splinter: joined, and its unit found
    let worst: Vec<f64> = (0..1365).flat_map(|i| [300.0 + f64::from(i % 7), 500.0, 60.0]).chain([300.0]).collect();
    let burst = json!({ "runs": worst });
    figure("native/rhai/protocol/coding/pairs.rs, 4096 runs full of splinters: a burst read", least(&|| { let _ = examine(&wheels, &burst); }), 5000.0);
    if wrong > 0 && std::env::args().any(|a| a == "--check") {
        std::process::exit(1);
    }
}
