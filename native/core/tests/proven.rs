//! The core answers the cases of the proven definitions as they do (proofs/Cases.lean writes them,
//! scripts/proven.mjs refuses a file that is not the newest).
use serde_json::Value;
use spectrum_core::block::{Block, Format, Join, Joint};
use spectrum_core::even_row::is_row;
use spectrum_core::ledger::{Evidence, Use};
use spectrum_core::ring::Ring;
use spectrum_core::sound::{step, Head, Numbers, Piece, Step};
use spectrum_core::sweep::centre;

#[test]
fn it_answers_as_the_proven_definitions_do() {
    let (mut seen, mut sounds) = ((0, 0, 0, 0, 0), 0);
    for line in include_str!("proven.jsonl").lines() {
        let c: Value = serde_json::from_str(line).expect("a case is JSON");
        let n = |i: usize| c[i].as_i64().expect("a number");
        if c[0] == "centre" {
            assert_eq!(centre(n(1), n(2), n(3) == 1, n(4)), n(5), "{line}");
            seen.0 += 1;
        } else if c[0] == "ring" {
            // a unit is a sample of two bytes
            let (mut ring, mut first) = (Ring::new(n(2) as usize * 2), 0);
            for size in c[1].as_array().expect("sizes").iter().map(|s| s.as_u64().expect("a size")) {
                let b = Block { source: 0, epoch: 0, first, count: size as u32, rate: 1, centre: 0, format: Format::I8 };
                ring.put(b, vec![0; size as usize * 2]).expect("taken");
                first += size;
            }
            let cut: Vec<u32> = ring.last(n(3) as u64).iter().map(|p| p.block.count).collect();
            assert_eq!((ring.samples(), Value::from(cut)), (n(4) as u64, c[5].clone()), "{line}");
            seen.3 += 1;
        } else if c[0] == "server-even" {
            let xs: Vec<i64> = c[4].as_array().expect("lines").iter().map(|x| x.as_i64().expect("a line")).collect();
            assert_eq!(Value::from(is_row(n(1), n(2), &[n(3)], &xs, n(5) as usize)), c[6], "{line}");
            seen.4 += 1;
        } else if c[0] == "follows" {
            let head = |i: usize| Head { run: n(i) as u32, count: n(i + 1) as u32, first: n(i + 2) as u64, at: n(i + 3) as u64 };
            assert_eq!(step(&head(1), &head(5), 48_000), Step { gap: n(9) as u64, about: c[10] == true, had: n(11) as u32 }, "{line}");
            sounds += 1;
        } else if c[0] == "passed" {
            let mut numbers = Numbers::new(n(1) as u32, 1);
            for size in c[3].as_array().expect("sizes") { numbers.pass(size.as_u64().expect("a size"), n(2) as u32); }
            assert_eq!(Head::read(&numbers.block(&[], 0)).map(|h| h.first), Some(n(4) as u64), "{line}");
            sounds += 1;
        } else if c[0] == "since" {
            let there = Piece { run: 7, first: n(1) as u64, count: n(2) as u32 }.since(&Head { run: 7, first: n(3) as u64, ..Head::default() });
            assert_eq!(there.map_or(0, |p| i64::from(p.count)), n(5), "{line}");
            assert!(there.is_none_or(|p| p.first as i64 == n(4)), "{line}");
            sounds += 1;
        } else if c[0] == "join" {
            let a = Block { source: 0, epoch: 0, first: 0, count: 100, rate: 2_000_000, centre: 433_920_000, format: Format::I8 };
            let mut joint = Joint::default();
            joint.take(&a);
            let said = match joint.take(&Block { epoch: n(1) as u32, first: n(2) as u64, rate: n(3) as u32, centre: n(4), ..a }) {
                Join::Next => [0, 0],
                Join::Gap(k) => [1, k],
                Join::Retuned(k) => [2, k],
                Join::Restarted => [3, 0],
                Join::Behind(k) => [4, k],
                Join::Start => panic!("it has one before"),
            };
            assert_eq!(said, [n(5) as u64, n(6) as u64], "{line}");
            seen.2 += 1;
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
    assert!(seen.0 >= 40 && seen.1 >= 100 && seen.2 >= 28 && seen.3 >= 480 && seen.4 >= 7 && sounds >= 190, "{seen:?} {sounds}");
}
