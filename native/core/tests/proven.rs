//! The core answers the cases of the proven definitions as they do (proofs/Cases.lean writes them,
//! scripts/proven.mjs refuses a file that is not the newest).
use serde_json::Value;
use spectrum_core::ledger::{Evidence, Use};
use spectrum_core::sweep::centre;

#[test]
fn it_answers_as_the_proven_definitions_do() {
    let mut seen = (0, 0);
    for line in include_str!("proven.jsonl").lines() {
        let c: Value = serde_json::from_str(line).expect("a case is JSON");
        let n = |i: usize| c[i].as_i64().expect("a number");
        if c[0] == "centre" {
            assert_eq!(centre(n(1), n(2), n(3) == 1, n(4)), n(5), "{line}");
            seen.0 += 1;
        } else {
            let said = match (Evidence { visits: n(1) as u32, hits: n(2) as u32, ..Evidence::default() }).usage() {
                Use::Unseen => [0, 0],
                Use::TooFewLooks(k) => [1, k.into()],
                Use::Quiet { under } => [2, under.into()],
                Use::Heard { hits, .. } => [3, hits.into()],
            };
            assert_eq!(said, [n(3), n(4)], "{line}");
            seen.1 += 1;
        }
    }
    assert!(seen.0 >= 40 && seen.1 >= 100, "{seen:?}");
}
