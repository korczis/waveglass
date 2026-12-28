//! Rust answers the cases of the proven definitions as they do (proofs/Cases.lean writes them,
//! scripts/proven.mjs refuses a file that is not the newest).
use serde_json::Value;
use waveglass_dsp::{carrier, rds_code, sim};
use waveglass_profile::Registry;

#[test]
fn rust_answers_as_the_proven_definitions_do() {
    let mut seen = (0, 0, 0, 0);
    for line in include_str!("data/proven.jsonl").lines() {
        let c: Value = serde_json::from_str(line).expect("a case is JSON");
        let n = |i: usize| c[i].as_i64().expect("a number");
        if c[0] == "rds" {
            assert_eq!(i64::from(rds_code::block(n(1) as u16, n(2) as u32)), n(3), "{line}");
            assert_eq!(i64::from(rds_code::remainder(n(3) as u32)), n(2), "{line}");
            seen.0 += 1;
        } else if c[0] == "width" {
            let all = Registry::shipped();
            let width = all.profiles().filter(|p| !p.aliases.is_empty()).filter_map(|p| p.parameters.get("width")).find(|w| w.min == Some(n(1))).expect("a width");
            assert_eq!(width.take(&c[2]), Ok(c[3].clone()), "{line}");
            seen.2 += 1;
        } else if c[0] == "reads" {
            let record = serde_json::json!({ "radio": { "mhz": n(1) as f64 / 1e6, "within": n(2) as f64 / 1e6 } });
            assert_eq!(carrier::reads(&record, n(3) as u32, n(4)), c[5] == true, "{line}");
            seen.3 += 1;
        } else {
            assert_eq!(sim::turn(n(1), n(2), n(3)), n(4) as f64 / n(3) as f64, "{line}");
            seen.1 += 1;
        }
    }
    assert!(seen.0 > 300 && seen.1 > 80 && seen.2 == 180 && seen.3 == 198, "{seen:?}");
}
