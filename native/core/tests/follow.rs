//! The band scan against the page's own (src/scanner.js), whose walk through 24 random bands is
//! recorded in follow.jsonl, and by hand.
use serde_json::Value;
use spectrum_core::follow::{Band, Follow, HANG_MS, LOOK_MS};
use spectrum_core::ledger::Ledger;
use spectrum_core::plan::{Plan, Sight, Step, Want};

#[test]
fn it_walks_every_band_as_the_page_did() {
    let (seen, mut moves) = (Ledger::new(1), 0);
    for (k, line) in include_str!("follow.jsonl").lines().enumerate() {
        let c: Value = serde_json::from_str(line).unwrap();
        let n = |v: &Value| v.as_i64().unwrap();
        let list = |v: &Value| v.as_array().unwrap().iter().map(n).collect::<Vec<_>>();
        let edges = c["edges"].as_array().map(|e| (n(&e[0]), n(&e[1])));
        let band = Band { edges, width: n(&c["width"]), step: n(&c["step"]), stay: n(&c["stay"]) };
        let (rate, reach) = (n(&c["rate"]), n(&c["reach"]));
        let windows: Vec<(i64, i64)> = c["windows"].as_array().unwrap().iter().map(|w| (n(&w[0]), n(&w[1]))).collect();
        assert_eq!(band.windows(reach), windows);
        let mut f = Follow::new(band);
        for (i, t) in c["trace"].as_array().unwrap().iter().enumerate() {
            if n(&t[1]) == 1 { f.skip(); }
            let (planned, live) = (list(&t[5]), list(&t[6]));
            let want = f.next(&Sight { now: n(&t[0]), dial: n(&t[2]), freq: n(&t[3]), rate, reach, settled: n(&t[4]) == 1, planned: &planned, live: &live, seen: &seen });
            let said = t[7].as_array().map(|m| Step { freq: Some(n(&m[0])).filter(|f| *f != 0), listen: Some(n(&m[1])) });
            let expected = said.map_or(if n(&t[8]) == 1 { Want::Stay } else { Want::Free }, Want::Go);
            assert_eq!(want, expected, "band {k}, reading {i}");
            assert_eq!((f.on(), f.target().unwrap_or(0)), (n(&t[8]) == 1, n(&t[9])), "band {k}, reading {i}");
            moves += usize::from(said.is_some());
        }
    }
    assert!(moves > 150, "{moves}");
}
#[test]
fn it_waits_for_the_answer_and_looks_at_an_empty_window_before_it_goes_on() {
    let seen = Ledger::new(1);
    let mut f = Follow::new(Band { edges: Some((446_000_000, 446_100_000)), width: 6_250, step: 6_250, stay: 30_000 });
    let mut ask = |now, dial, planned: &[i64]| f.next(&Sight { now, dial, freq: 446_100_000, rate: 2_000_000, reach: 810_000, settled: true, planned, live: &[], seen: &seen });
    let (a, b) = (446_006_250, 446_031_250);
    let to = |hz| Want::Go(Step { freq: None, listen: Some(hz) });
    assert_eq!([ask(0, 1, &[]), ask(1, 1, &[a])], [Want::Stay, to(a)]);
    assert_eq!([ask(2, a, &[b]), ask(1 + HANG_MS, a, &[b]), ask(2 + HANG_MS, a, &[b])], [Want::Stay, Want::Stay, to(b)]);
    let mut wide = Follow::new(Band { edges: Some((430_000_000, 440_000_000)), width: 1, step: 1, stay: 0 });
    let mut look = |now, dial, freq| wide.next(&Sight { now, dial, freq, rate: 2_000_000, reach: 810_000, settled: true, planned: &[], live: &[], seen: &seen });
    let Want::Go(Step { freq: Some(one), listen: Some(dial) }) = look(0, 5, 5) else { panic!("it goes to the first window") };
    assert_eq!(look(LOOK_MS - 1, dial, one), Want::Stay);
    assert!(matches!(look(LOOK_MS, dial, one), Want::Go(Step { freq: Some(two), .. }) if two > one));
}
