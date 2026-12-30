//! The simulated air as a device, and queues that lose their oldest.
mod no_radio;

use std::time::{Duration, Instant};

use serde_json::json;
use waveglass_dsp::C32;
use waveglass_radio::crystal::hardware;
use waveglass_radio::fan::{push, Fan};
use waveglass_radio::source::{configure, Air, Got, Source};
use waveglass_radio::tuning::{Gain, Record};

#[test]
fn the_air_comes_at_its_own_rate_and_does_not_race_after_a_pause() {
    let record = Record::read(&serde_json::from_str(include_str!("../../../drivers/sim.json")).unwrap()).unwrap();
    let mut air = Air::shipped().unwrap();
    let t = record.tune(&record.defaults(&waveglass_profile::Registry::shipped()), &json!({ "rate": 2_000_000, "freq": 98_500_000, "amp": true }), &waveglass_profile::Registry::shipped()).unwrap();
    configure(&mut air, &record, &t, None).unwrap();
    air.manual().unwrap();
    air.setting("biastee", "true").unwrap();
    air.start().unwrap();
    let mut iq = vec![C32::new(0.0, 0.0); 20_000]; // 10 ms
    let power = |iq: &[C32]| iq.iter().map(|z| z.norm_sqr()).sum::<f32>();
    let began = Instant::now();
    for _ in 0..30 { assert_eq!(air.read(&mut iq), Got::Samples(20_000)); }
    assert!(began.elapsed() >= Duration::from_millis(299), "{:?}", began.elapsed());
    let loud = power(&iq);
    configure(&mut air, &record, &record.tune(&t, &json!({ "lna": 0, "amp": false }), &waveglass_profile::Registry::shipped()).unwrap(), Some(&t)).unwrap();
    air.read(&mut iq);
    assert!(power(&iq) < loud / 10.0);
    std::thread::sleep(Duration::from_millis(1100));
    let began = Instant::now();
    for _ in 0..10 { air.read(&mut iq); }
    assert!(began.elapsed() >= Duration::from_millis(95), "a pause is not made up for");
    air.stop().unwrap();
    assert!(Air::new(&json!({}), &json!({})).is_err());
}

#[test]
fn a_slow_reader_loses_its_oldest_and_nobody_elses() {
    let (a, b, now) = (Fan::default(), Fan::default(), Duration::ZERO);
    let (slow, both) = (a.join(2), a.join(8).and(&b));
    for x in 1..=4u8 { a.put(vec![x]); }
    b.put(vec![9]);
    let rest = |r: &waveglass_radio::fan::Reader| std::iter::from_fn(|| r.next(now)).map(|i| i[0]).collect::<Vec<_>>();
    assert_eq!((rest(&slow), rest(&both), a.readers(), b.readers()), (vec![3, 4], vec![1, 2, 3, 4, 9], 2, 1));
    drop(both);
    assert_eq!((a.readers(), b.readers()), (1, 0));
    let waits = std::thread::spawn(move || slow.next(Duration::from_secs(20)).map(|i| i[0]));
    std::thread::sleep(Duration::from_millis(20));
    a.put(vec![7]);
    assert_eq!(waits.join().unwrap(), Some(7));
}

/// The cases of proofs/Cases.lean (`node scripts/proven.mjs --write`).
#[test]
fn a_queue_and_a_step_are_what_the_proofs_say() {
    let mut seen = [0, 0, 0];
    for line in include_str!("data/proven.jsonl").lines() {
        let case: serde_json::Value = serde_json::from_str(line).unwrap();
        let n = |i: usize| case[i].as_i64().unwrap();
        if case[0] == "fan" {
            let mut queue = Default::default();
            case[2].as_array().unwrap().iter().for_each(|x| push(&mut queue, n(1) as usize, x.clone()));
            assert_eq!(Vec::from(queue), *case[3].as_array().unwrap(), "{line}");
            seen[0] += 1;
        } else if case[0] == "crystal" {
            assert_eq!(hardware(n(1), n(2)), n(3), "{line}");
            seen[2] += 1;
        } else {
            let g = Gain { id: String::new(), label: String::new(), element: String::new(), default: 0, min: n(1), max: n(2), step: n(3) };
            assert_eq!(g.takes(n(4)), case[5], "{line}");
            seen[1] += 1;
        }
    }
    assert_eq!(seen, [45, 360, 70]);
}
