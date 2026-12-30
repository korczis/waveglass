//! Whether a radio keeps time: one that delivers its samples faster than they last is told within a second.
use spectrum_core::pace::Pace;

const RATE: u32 = 8_000_000;
/// Reads of 32768 samples, 4.096 ms each, `times` as fast as they last; the seconds until it is told.
fn told(times: f64, seconds: f64) -> Option<f64> {
    let (mut p, step) = (Pace::default(), 0.004_096 / times);
    (1..=(seconds / step) as u32).find(|_| p.races(32_768, RATE, (step * 1e9) as u64)).map(|n| f64::from(n) * step)
}

#[test]
fn a_radio_that_keeps_time_is_never_told_and_one_that_repeats_is_within_a_second() {
    assert_eq!((told(1.0, 3600.0), told(1.0001, 3600.0), told(1.019, 3600.0)), (None, None, None));
    assert!(told(3.6, 9.0).unwrap() < 1.0, "the home radio of 2026-12-27");
    assert!(told(1.5, 9.0).unwrap() < 5.0);
}

#[test]
fn what_a_driver_held_may_come_at_once_and_a_pause_is_not_saved_up() {
    let mut p = Pace::default();
    for rate in [250_000, 1_200_000, 2_000_000, 20_000_000] {
        assert!(!Pace::default().races(15 * 131_072, rate, 0), "all of a driver's buffers at {rate}");
    }
    assert!(!p.races(0, RATE, 3_600_000_000_000));
    assert_eq!(p, Pace::default());
    assert!(!p.races(16_000_000, RATE, 0) && p.races(8, RATE, 0), "two seconds, and not a sample more");
}

#[test]
fn no_number_breaks_it() {
    let mut p = Pace::default();
    assert!(p.races(usize::MAX, 0, 0) && p.races(usize::MAX, u32::MAX, 0));
    assert!(!p.races(1, 0, u64::MAX));
}
