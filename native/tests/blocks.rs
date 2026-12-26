//! What the receiver of devices makes of a stream with gaps, the same here and as wasm
//! (test/blocks.test.mjs): `BLOCKS_WRITE=1 cargo test --test blocks` writes what it says here.
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};
use spectrum_core::block::{Block, Format};
use waveglass_dsp::devices::Devices;

const DATA: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/data/blocks.json");
const SAID: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/data/blocks-said.json");
fn read(path: &str) -> Value { serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap() }
fn numbers(v: &Value) -> Vec<u64> { v.as_array().map_or(vec![], |a| a.iter().map(|x| x.as_u64().unwrap()).collect()) }

fn records() -> Vec<Value> {
    let all: Value = serde_json::from_str(include_str!("../../server/protocols.json")).unwrap();
    all["protocols"].as_array().unwrap().clone()
}
/// The carrier a sixteenth of the rate above the centre, on in the example's pulses, over a little noise.
fn air(d: &Value) -> Vec<C32> {
    let n = (d["blocks"].as_u64().unwrap() * d["block"].as_u64().unwrap()) as usize;
    let mut on = vec![false; n];
    let record = records().into_iter().find(|r| r["id"] == d["record"]).unwrap();
    for start in numbers(&d["sends_at"]) {
        let (mut at, mut pulse) = (start as usize, true);
        for us in record["example"]["runs"].as_array().unwrap() {
            let end = at + (us.as_f64().unwrap() * d["rate"].as_f64().unwrap() / 1e6).round() as usize;
            on[at..end].fill(pulse);
            (at, pulse) = (end, !pulse);
        }
    }
    let carrier: Vec<i64> = d["carrier"].as_array().unwrap().iter().map(|x| x.as_i64().unwrap()).collect();
    let mut seed = d["seed"].as_i64().unwrap();
    let noise = d["noise"].as_i64().unwrap();
    let mut value = |on: bool, k: usize| {
        seed = seed * 48271 % 2147483647;
        (seed % (2 * noise + 1) - noise + if on { carrier[k % 16] } else { 0 }) as f32 / 128.0
    };
    on.iter().enumerate().map(|(i, &on)| { let re = value(on, i); C32::new(re, value(on, i + 12)) }).collect()
}
fn heard(d: &Value, case: &Value, iq: &[C32]) -> Value {
    let (rate, len) = (d["rate"].as_u64().unwrap(), d["block"].as_u64().unwrap());
    let (lost, twice, epochs) = (numbers(&case["lost"]), numbers(&case["twice"]), numbers(&case["epochs"]));
    let mut rx = Devices::new(rate as u32, records()).unwrap();
    let (mut epoch, mut start) = (0, 0);
    for (k, b) in iq.chunks(len as usize).enumerate() {
        let k = k as u64;
        if epochs.contains(&k) { (epoch, start) = (epoch + 1, k); }
        if lost.contains(&k) { continue; }
        let up = case["retuned"].as_u64().is_some_and(|from| k >= from);
        let block = Block { source: 0, epoch, first: (k - start) * len, count: b.len() as u32, rate: rate as u32,
            centre: d["centre"].as_i64().unwrap() + if up { 100_000 } else { 0 }, format: Format::F32 };
        for _ in 0..1 + usize::from(twice.contains(&k)) { rx.process(&block, b, 1000.0 + ((k + 1) * len) as f64 / rate as f64); }
    }
    rx.report()
}

#[test]
fn a_gap_is_said_and_no_transmission_is_put_together_over_it() {
    let d = read(DATA);
    let iq = air(&d);
    let cases = d["cases"].as_array().unwrap();
    let said: Vec<Value> = cases.iter().map(|c| heard(&d, c, &iq)).collect();
    if std::env::var_os("BLOCKS_WRITE").is_some() {
        std::fs::write(SAID, serde_json::to_string_pretty(&said).unwrap() + "\n").unwrap();
    }
    assert_eq!(json!(said), read(SAID));
    let block_s = d["block"].as_f64().unwrap() / d["rate"].as_f64().unwrap();
    for (c, r) in cases.iter().zip(&said) {
        let (lost, unknown) = (numbers(&c["lost"]).len(), !c["epochs"].is_null());
        assert_eq!(r["gaps"], usize::from(lost > 0), "{}", c["name"]);
        assert!((r["missing_s"].as_f64().unwrap() - if unknown { 0.0 } else { lost as f64 * block_s }).abs() < 1e-3, "{r}");
        assert_eq!((r["devices"].as_array().unwrap().len(), &r["devices"][0]["values"]["button"]), (1, &json!(8)), "{r}");
        // a transmission broken in the middle is two, and each says only what it holds
        let broken = c["lost"][1].is_u64() || c["retuned"].is_u64();
        assert_eq!(r["bursts"], 3 + usize::from(broken), "{}", c["name"]);
    }
}
