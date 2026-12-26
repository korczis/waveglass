//! The stations heard and the scout, on readings given by hand and on the simulated radio.
use algoglyph_kernels::dsp::rds::RdsState;
use algoglyph_kernels::dsp::C32;
use serde_json::Value;
use waveglass_dsp::sim::Sim;
use waveglass_dsp::spectrum::Peak;
use waveglass_dsp::stations::{candidates, Scout, Seen, Station, Stations, Target};

const HZ: i64 = 99_100_000;
fn rds(ps: &str, pi: u16, rt: &str) -> RdsState {
    RdsState { pi: Some(pi), ps: Some(ps.into()), rt: Some(rt.into()), pty: 10, ..RdsState::default() }
}
fn peak(mhz: f64, db: f32) -> Peak { Peak { bin: 0, hz: mhz * 1e6, db } }
fn peaks() -> Vec<Peak> { vec![peak(124.4, -20.0), peak(99.099, -22.0), peak(97.703_906, -26.0), peak(99.21, -30.0), peak(96.3, -52.0)] }
fn seen(peaks: &[Peak], rate: u32, freq: i64) -> Seen<'_> { Seen { peaks, floor: -66.0, rate, freq, listening: None } }

#[test]
fn a_name_counts_once_it_has_stood() {
    let mut s = Stations::default();
    assert!(!s.hear(HZ, &RdsState::default(), 0.0) && s.at(HZ).is_none());
    assert!(!s.hear(HZ, &rds("SIM FM 3", 0xC0DE, " Hello "), 100.0));
    assert_eq!(s.at(HZ).unwrap().name, None);
    assert!(!s.hear(HZ, &rds("SIM FM 3", 0xC0DE, ""), 100.4));
    assert!(s.hear(HZ, &RdsState { pty: 0, ..rds("SIM FM 3", 0xC0DE, "") }, 100.8));
    let got = s.at(HZ).unwrap();
    assert_eq!((got.pi, got.name.as_deref(), got.pty, got.text.as_str(), got.at), (0xC0DE, Some("SIM FM 3"), 10, "Hello", 100.8));
    assert_eq!(s.within(98_000_000, 100_000_000), [got]);
    assert!(s.within(100_000_000, 101_000_000).is_empty());
    assert_eq!((s.name_of(&peak(99.104, 0.0)), s.name_of(&peak(97.7, 0.0))), (Some("SIM FM 3"), None));
}
#[test]
fn a_long_silence_is_no_proof_of_a_name() {
    let mut s = Stations::default();
    s.hear(HZ, &rds("X", 1, ""), 0.0);
    assert!(!s.hear(HZ, &rds("X", 1, ""), 3600.0));
    assert!(!s.hear(HZ, &rds("X", 1, ""), 3000.0), "a clock set back adds nothing");
}
#[test]
fn a_station_that_scrolls_keeps_the_name_it_shows_most() {
    let (mut s, mut t) = (Stations::default(), 0.0);
    let text: Vec<String> = (0..12).map(|i| format!("text {i}")).collect();
    for (ps, n) in [("BEAT", 12), ("93,8 MHz", 6), ("BEAT", 6)].into_iter().chain(text.iter().map(|x| (x.as_str(), 1))) {
        for _ in 0..n { t += 0.2; s.hear(HZ, &rds(ps, 1, ""), t); }
    }
    assert_eq!(s.at(HZ).unwrap().name.as_deref(), Some("BEAT"));
}
#[test]
fn another_programme_on_the_frequency_starts_again() {
    let mut s = Stations::default();
    for t in [0.0, 0.5, 1.0] { s.hear(HZ, &rds("SIM FM 3", 0xC0DE, "a"), t); }
    s.hear(HZ, &rds("OTHER", 0x1234, ""), 1.5);
    let got = s.at(HZ).unwrap();
    assert_eq!((got.pi, got.name, got.text.as_str()), (0x1234, None, ""));
}
#[test]
fn candidates_are_strong_broadcast_channels_without_sidebands() {
    assert_eq!(candidates(&peaks(), -66.0), [99_100_000, 97_700_000]);
}
/// Keeps what the scout hears.
fn known(stations: &mut Stations, hz: i64) -> impl FnOnce(&RdsState, f64) -> Option<Station> + '_ {
    move |rds, at| { stations.hear(hz, rds, at); stations.at(hz) }
}
/// Reads `target` in blocks of silence until the scout leaves it, at `now`.
fn silence(scout: &mut Scout, stations: &mut Stations, now: f64) -> usize {
    let iq = vec![C32::new(0.0, 0.0); 400_000];
    let of = scout.target().unwrap();
    (1..=100).find(|_| { scout.read(&iq, of, now, known(stations, of.hz)).unwrap(); scout.target().is_none() }).unwrap()
}
#[test]
fn a_new_station_comes_first_and_one_left_waits() {
    let (mut scout, mut st, p) = (Scout::default(), Stations::default(), peaks());
    let s = seen(&p, 8_000_000, 98_000_000);
    let on = |scout: &Scout| scout.target().map(|t| t.hz);
    scout.look(seen(&p, 20_000_000, 98_000_000), &st, 0.0);
    assert_eq!(on(&scout), None, "a rate its receiver would cost too much at");
    scout.look(s, &st, 0.0);
    assert_eq!(on(&scout), Some(99_100_000));
    scout.look(s, &st, 1.0);
    assert_eq!(on(&scout), Some(99_100_000), "it stays while it can be read");
    scout.look(Seen { listening: Some(99_100_000), ..s }, &st, 1.0);
    assert_eq!(on(&scout), Some(97_700_000), "someone listens to the other");
    assert_eq!(silence(&mut scout, &mut st, 990.0), 100);
}
#[test]
fn silence_is_left_after_the_dwell_and_a_named_station_waits_longer() {
    let (mut scout, mut st, p) = (Scout::default(), Stations::default(), peaks());
    let s = seen(&p, 2_000_000, 98_500_000);
    let on = |scout: &Scout| scout.target().map(|t| t.hz);
    scout.look(s, &st, 1000.0);
    assert_eq!((on(&scout), silence(&mut scout, &mut st, 1000.0)), (Some(99_100_000), 25)); // 5 s
    scout.look(s, &st, 1000.0);
    assert_eq!((on(&scout), silence(&mut scout, &mut st, 1005.0)), (Some(97_700_000), 25));
    for (now, want) in [(1010.0, None), (1031.0, Some(99_100_000))] {
        scout.look(s, &st, now);
        assert_eq!(on(&scout), want);
    }
    for t in [0.0, 0.5, 1.0] { st.hear(99_100_000, &rds("A", 1, ""), t); }
    silence(&mut scout, &mut st, 1032.0);
    scout.look(s, &st, 1100.0);
    assert_eq!(on(&scout), Some(97_700_000));
    silence(&mut scout, &mut st, 1150.0);
    scout.look(s, &st, 1151.0);
    assert_eq!(on(&scout), None);
    scout.look(s, &st, 1153.0);
    assert_eq!(on(&scout), Some(99_100_000));
}
#[test]
fn it_names_a_station_nobody_listens_to() {
    let read = |t: &str| -> Value { serde_json::from_str(t).unwrap() };
    let mut air = Sim::new(&read(include_str!("../../sim/stations.json")), &read(include_str!("../../server/protocols.json")), 1).unwrap();
    air.tune(98_500_000, 2_000_000);
    let (mut scout, mut st, p) = (Scout::default(), Stations::default(), [peak(99.1, -22.0)]);
    scout.look(seen(&p, 2_000_000, 98_500_000), &st, 0.0);
    let of = scout.target().unwrap();
    let (mut iq, mut read) = (vec![C32::new(0.0, 0.0); 32_768], 0);
    while scout.target().is_some() {
        air.read(&mut iq);
        scout.read(&iq, of, 0.0, known(&mut st, of.hz)).unwrap();
        read += iq.len();
    }
    let got = st.at(HZ).unwrap();
    assert_eq!((got.name.as_deref(), got.pi, got.text.as_str()), (Some("SIM FM 3"), 0xC0DE, "RDS by algoglyph"));
    assert!(read < 10_000_000, "it went on once it knew: {read}");
    scout.look(seen(&p, 2_000_000, 98_500_000), &st, 0.0);
    assert_eq!(scout.target(), None, "just read: it waits");
}
#[test]
fn a_block_of_another_tuning_is_passed_over() {
    let (mut scout, mut st, p) = (Scout::default(), Stations::default(), peaks());
    let other = Target { rate: 2_000_000, freq: 98_500_000, hz: HZ };
    let iq = vec![C32::new(0.0, 0.0); 20_000_000];
    scout.read(&iq, other, 0.0, known(&mut st, HZ)).unwrap();
    scout.look(seen(&p, 2_000_000, 98_600_000), &st, 0.0);
    scout.read(&iq, other, 0.0, known(&mut st, HZ)).unwrap();
    assert_eq!(scout.target(), Some(Target { freq: 98_600_000, ..other }));
}
