//! Signals over time, by hand: who comes, stays, goes, comes back, and who was only not looked at.
use spectrum_core::ledger::Use;
use spectrum_core::signals::{Hit, Signals, State, KEPT, MISSES, STALE_MS};
use spectrum_core::watch::{used, Frame, Watch};

fn hit(hz: i64, snr: f32) -> Hit { Hit { hz, db: snr - 80.0, snr, name: None } }
const NEAR: fn(i64) -> i64 = |_| 6_250;
const ALL: fn(i64) -> bool = |_| true;

#[test]
fn one_that_comes_and_goes_and_comes_back_is_one_signal() {
    let mut s = Signals::default();
    s.look(1, ALL, &[hit(446_006_000, 9.0)], NEAR);
    assert!(s.all().is_empty(), "too weak to open");
    s.look(2, ALL, &[hit(446_006_000, 20.0), hit(446_010_000, 12.0)], NEAR);
    s.look(3, ALL, &[hit(446_008_000, 8.0)], NEAR);
    let one = s.all()[0].clone();
    assert_eq!((s.all().len(), one.id, one.first, one.last, one.visits, one.hits, one.best), (1, 1, 2, 3, 2, 2, 20.0));
    for t in 4..4 + i64::from(MISSES) { assert_eq!(s.all()[0].state(t), State::Active); s.look(t, ALL, &[hit(446_006_000, 6.0)], NEAR); }
    assert_eq!((s.all()[0].state(7), s.all()[0].ended, s.all()[0].last), (State::Gone, Some(6), 3));
    s.look(8, ALL, &[hit(446_006_000, 8.0)], NEAR);
    assert_eq!(s.all()[0].state(8), State::Gone, "it must open again");
    s.look(9, ALL, &[Hit { name: Some("A".into()), ..hit(446_006_000, 15.0) }], NEAR);
    s.look(10, ALL, &[hit(446_006_000, 15.0)], NEAR);
    let one = &s.all()[0];
    assert_eq!((one.state(10), one.id, one.first, one.hits, one.visits, one.name.as_deref()), (State::Active, 1, 2, 4, 8, Some("A")));
}
#[test]
fn what_was_not_looked_at_is_unknown_and_never_gone() {
    let mut s = Signals::default();
    s.look(0, ALL, &[hit(100, 20.0)], NEAR);
    for t in 1..1_000 { s.look(t, |hz| hz > 50_000, &[hit(100, 30.0)], NEAR); }
    assert_eq!((s.all()[0].visits, s.all()[0].state(STALE_MS), s.all()[0].state(STALE_MS + 1)), (1, State::Active, State::Unknown));
}
#[test]
fn the_list_is_bounded_and_forgets_who_is_gone_first() {
    let mut s = Signals::default();
    s.look(0, ALL, &(0..KEPT as i64).map(|k| hit(k * 100_000, 20.0)).collect::<Vec<_>>(), NEAR);
    for t in 1..4 { s.look(t, |hz| hz == 700_000, &[], NEAR); }
    s.look(9, ALL, &[hit(50_000, 20.0)], NEAR);
    assert_eq!(s.all().len(), KEPT);
    assert!(s.all().iter().all(|s| s.hz != 700_000) && s.all()[1].hz == 50_000 && s.all()[1].id == KEPT as u64 + 1);
    assert!(s.all().windows(2).all(|w| w[0].hz < w[1].hz));
}

const RATE: i64 = 2_000_000;
#[test]
fn a_second_of_one_tuning_is_one_look() {
    let mut w = Watch::new(10_000, NEAR);
    let mut db = vec![-90.0; 1024];
    db[768] = -40.0; // 500 kHz above the centre
    let see = |w: &mut Watch, at, freq, db: &[f32], hits: &[Hit]| w.see(&Frame { at, freq, rate: RATE, db, hits });
    for t in 0..10 { see(&mut w, t * 100, 100_000_000, &db, &[hit(100_500_000, 50.0)]); }
    assert_eq!(w.ledger.at(100_500_000).visits, 0, "the look is still open");
    see(&mut w, 1_000, 100_000_000, &db, &[]);
    let e = w.ledger.at(100_500_000);
    assert_eq!((e.visits, e.hits, e.time, e.last, e.top), (1, 1, 900, 900, -400));
    assert_eq!((w.ledger.at(100_400_000).top, w.ledger.at(100_400_000).hits), (-900, 0));
    see(&mut w, 1_100, 104_000_000, &db, &[]); // a retune ends it
    assert_eq!(w.ledger.at(100_500_000).visits, 2);
    see(&mut w, 500, 104_000_000, &db, &[]); // and so does a clock set back
    w.close();
    w.close();
    assert_eq!((w.ledger.at(104_500_000).visits, w.ledger.at(104_500_000).time), (2, 0));
    assert_eq!(w.signals.all().len(), 1);
    assert_eq!((w.ledger.at(100_000_000).usage(), w.ledger.at(100_999_000).usage()), (Use::Unseen, Use::Unseen), "the spike and the edge");
    let (half, hole) = used(RATE);
    assert!(w.ledger.looked(0) <= 2 * 2 * (half - hole) && w.ledger.looked(1_000) < w.ledger.looked(0) && w.ledger.looked(9_999) == 0);
    see(&mut w, 0, 1, &[], &[hit(1, 99.0)]);
    w.see(&Frame { at: 0, freq: 1, rate: 0, db: &db, hits: &[] });
    w.close();
    assert_eq!(w.signals.all().len(), 1, "a frame without a spectrum says nothing");
}
