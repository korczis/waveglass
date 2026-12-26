//! The sweep of a wide range, what it records, and who has the radio.
use spectrum_core::ledger::{Evidence, Ledger, Look, Use, ENOUGH, NO_LEVEL};
use spectrum_core::plan::{Person, Plan, Sight, Step, Want};
use spectrum_core::sweep::{Cycle, Stalest, Sweep, Tour, Windows};

fn windows() -> Windows { Windows::new(88_000_000, 108_000_000, 2_400_000, 20_000).unwrap() }
fn sight(now: i64, freq: i64, settled: bool, seen: &Ledger) -> Sight<'_> {
    Sight { now, dial: 0, freq, rate: 2_400_000, reach: 1_010_000, settled, planned: &[], live: &[], seen }
}

#[test]
fn every_frequency_is_seen_in_the_clear_by_some_window() {
    for (low, high, rate, hole) in [(88_000_000, 108_000_000, 2_400_000, 20_000), (24_000_000, 1_766_000_000, 2_400_000, 20_000), (1_000_000, 1_000_001, 8_000_000, 1_599_999)] {
        let w = Windows::new(low, high, rate, hole).unwrap();
        for hz in (low..high).step_by(9_973).chain((0..w.count()).map(|n| w.at(n)).filter(|hz| (low..high).contains(hz))) {
            assert!((0..w.count()).any(|n| w.sees(n, hz)), "{hz} of {w:?}");
        }
    }
    assert_eq!((Windows::new(5, 5, 10, 0), Windows::new(0, 9, 10, -1), Windows::new(0, 9, 100, 20)), (None, None, None));
}
#[test]
fn it_goes_round_once_the_radio_has_settled_and_looked() {
    let (seen, w) = (Ledger::new(10_000), windows());
    let mut p = Sweep::new(w.clone(), 50, Cycle::default());
    let go = |n: usize| Want::Go(Step { freq: Some(w.at(n)), listen: None });
    assert_eq!(p.next(&sight(0, 1, true, &seen)), go(0));
    assert_eq!(p.next(&sight(1_000, w.at(0), false, &seen)), Want::Stay, "it is not there yet");
    assert_eq!(p.next(&sight(1_010, w.at(0), true, &seen)), Want::Stay);
    assert_eq!(p.next(&sight(1_059, w.at(0), true, &seen)), Want::Stay);
    assert_eq!(p.next(&sight(1_060, w.at(0), true, &seen)), go(1));
    assert_eq!(p.next(&sight(1_061, 7, true, &seen)), go(2), "somebody took the radio meanwhile");
    let picks: Vec<usize> = { let mut c = Cycle::default(); (0..w.count() + 1).map(|_| c.pick(&w, &seen)).collect() };
    assert_eq!(picks, (0..w.count()).chain([0]).collect::<Vec<_>>());
}
#[test]
fn a_part_of_the_time_goes_to_what_is_stale() {
    let (mut seen, w) = (Ledger::new(10_000), windows());
    let (half, hole) = w.used();
    for n in 0..w.count() {
        seen.look(&Look { centre: w.at(n), half, hole, at: 1_000 + n as i64, time: 1, hits: &[] }, |_| 0);
    }
    let mut fresh = Ledger::new(10_000);
    fresh.look(&Look { centre: w.at(0), half, hole, at: 5, time: 1, hits: &[] }, |_| 0);
    let mut t = Cycle::default().mixed(2, 1, Stalest);
    assert_eq!([(); 4].map(|_| t.pick(&w, &fresh)), [0, 1, 1, 2], "two onward, one to what nobody has seen");
    let oldest = Stalest.pick(&w, &seen);
    let when = |n: usize| seen.at(w.at(n) + (half + hole) / 2).last;
    assert!((0..w.count()).all(|n| when(n) >= when(oldest)));
}
#[test]
fn who_listens_keeps_the_radio() {
    let seen = Ledger::new(10_000);
    let mut p = Person(true).or(Sweep::new(windows(), 0, Cycle::default()));
    for now in 0..1_000 { assert_eq!(p.next(&sight(now, now, now % 3 > 0, &seen)), Want::Stay); }
    p.first.0 = false;
    assert!(matches!(p.next(&sight(1_000, 0, true, &seen)), Want::Go(_)));
    assert_eq!(Person(false).or(Person(false)).next(&sight(0, 0, true, &seen)), Want::Free);
}

const LOOK: Look = Look { centre: 100_000, half: 50_000, hole: 5_000, at: 7, time: 20, hits: &[] };
#[test]
fn a_look_counts_only_what_it_saw_whole() {
    let mut l = Ledger::new(10_000);
    l.look(&Look { hits: &[71_000..72_000, 80_000..90_000], ..LOOK }, |r| (r.start / 1000) as i16);
    let seen: Vec<i64> = (0..20).map(|k| k * 10_000).filter(|hz| l.at(*hz).visits > 0).collect();
    assert_eq!(seen, [50_000, 60_000, 70_000, 80_000, 110_000, 120_000, 130_000, 140_000], "not the pieces the hole touches");
    assert_eq!(l.at(75_000), Evidence { visits: 1, hits: 1, time: 20, last: 7, top: 70 });
    assert_eq!((l.at(69_999).hits, l.at(80_000).hits, l.at(110_000).hits), (0, 1, 0));
    l.look(&Look { centre: -100_000, ..LOOK }, |_| 0);
    assert_eq!((l.at(-60_001).visits, l.at(-150_001).visits), (1, 0));
}
#[test]
fn quiet_is_only_said_with_its_bound() {
    let of = |visits, hits| Evidence { visits, hits, ..Evidence::default() }.usage();
    assert_eq!([of(0, 0), of(ENOUGH - 1, 0), of(ENOUGH, 0), of(1_000, 0)], [Use::Unseen, Use::TooFewLooks(29), Use::Quiet { under: 100 }, Use::Quiet { under: 3 }]);
    assert_eq!(of(3, 1), Use::Heard { hits: 1, visits: 3 });
}
#[test]
fn a_survey_at_any_zoom_says_how_much_was_looked_at() {
    let (mut a, mut b) = (Ledger::new(10_000), Ledger::new(10_000));
    a.look(&LOOK, |_| -900);
    b.look(&Look { at: 9, hits: &[120_000..121_000], ..LOOK }, |_| -300);
    assert!(a.merge(&b) && !a.merge(&Ledger::new(5)));
    let s = a.survey(0, 200_000, 4);
    assert_eq!(s.iter().map(|p| (p.from, p.pieces, p.seen, p.visits, p.hits)).collect::<Vec<_>>(), [(0, 5, 0, 0, 0), (50_000, 5, 4, 2, 0), (100_000, 5, 4, 2, 1), (150_000, 5, 0, 0, 0)]);
    assert_eq!((s[2].last, s[2].top, s[0].last, s[0].top), (9, -300, i64::MIN, NO_LEVEL));
    let fine = a.survey(100_000, 129_999, 1_000);
    assert_eq!(fine.iter().map(|p| (p.from, p.pieces, p.seen)).collect::<Vec<_>>(), [(100_000, 1, 0), (110_000, 1, 1), (120_000, 1, 1)]);
    assert!(a.survey(5, 5, 9).is_empty() || a.survey(10_000, 10_000, 9).is_empty());
    assert!(a.survey(0, 1, 0).is_empty());
}
