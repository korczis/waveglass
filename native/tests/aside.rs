//! The queue beside the radio, and the two that use it off the simulated air.
use std::sync::mpsc::channel;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};
use spectrum_core::block::{Block, Format};
use waveglass_dsp::aside::Aside;
use waveglass_dsp::devices::Devices;
use waveglass_dsp::sim::Sim;

const LONG: Duration = Duration::from_secs(20);

#[test]
fn what_finds_no_room_is_lost_and_counted_and_the_rest_comes_in_order() {
    let (gate, wait) = channel::<()>();
    let (said, hear) = channel();
    let mut once = Some((wait, said));
    let mut a = Aside::new(3, LONG, move || {
        let (wait, said) = once.take().expect("one thread");
        Box::new(move |n: u32| { said.send(n).unwrap(); wait.recv().unwrap() })
    });
    assert!(a.offer(0));
    assert_eq!(hear.recv_timeout(LONG), Ok(0)); // it holds the first, and three may wait
    let taken: Vec<bool> = (1..6).map(|n| a.offer(n)).collect();
    assert_eq!((taken, a.lost()), (vec![true, true, true, false, false], 2));
    for _ in 0..4 { gate.send(()).unwrap(); }
    assert_eq!((1..4).map(|_| hear.recv_timeout(LONG).unwrap()).collect::<Vec<_>>(), [1, 2, 3]);
}
#[test]
fn fewer_may_wait_than_there_is_room_for() {
    let (gate, wait) = channel::<()>();
    let (said, hear) = channel();
    let mut once = Some((wait, said));
    let mut a = Aside::new(8, LONG, move || {
        let (wait, said) = once.take().expect("one thread");
        Box::new(move |n: u32| { said.send(n).unwrap(); wait.recv().unwrap() })
    });
    assert!(a.offer_within(1, 0));
    assert_eq!(hear.recv_timeout(LONG), Ok(0));
    assert_eq!([(2, 1), (2, 2), (2, 3), (3, 4), (3, 5)].map(|(most, n)| a.offer_within(most, n)), [true, true, false, true, false]);
    assert_eq!(a.lost(), 2);
    for _ in 0..4 { gate.send(()).unwrap(); }
    assert_eq!([1, 2, 4].map(|_| hear.recv_timeout(LONG).unwrap()), [1, 2, 4]);
}
#[test]
fn a_thread_that_broke_with_items_waiting_is_started_again() {
    let (gate, wait) = channel::<()>();
    let (said, hear) = channel();
    let wait = Arc::new(Mutex::new(wait));
    let mut a = Aside::new(8, LONG, move || {
        let (wait, said) = (wait.clone(), said.clone());
        Box::new(move |n: u32| { said.send(n).unwrap(); let go = wait.lock().unwrap().recv(); drop(go); assert!(n > 0, "the first one breaks it") })
    });
    assert!(a.offer_within(2, 0));
    assert_eq!(hear.recv_timeout(LONG), Ok(0));
    assert!(a.offer_within(2, 1) && a.offer_within(2, 2) && !a.offer_within(2, 3));
    gate.send(()).unwrap();
    let from = std::time::Instant::now();
    let mut refused = 1;
    while !a.offer_within(2, 4) { refused += 1; assert!(from.elapsed() < LONG); std::thread::sleep(Duration::from_millis(5)); }
    assert_eq!(hear.recv_timeout(LONG), Ok(4), "what waited for the broken one is gone");
    assert_eq!(a.lost(), refused + 2, "and counted");
}
#[test]
fn it_ends_when_nothing_comes_and_starts_again_with_nothing_kept() {
    let (said, hear) = channel();
    let mut a = Aside::new(4, Duration::from_millis(5), move || {
        let (said, mut n) = (said.clone(), 0);
        Box::new(move |_: ()| { n += 1; said.send(n).unwrap() })
    });
    for _ in 0..3 {
        assert!(a.offer(()));
        assert_eq!(hear.recv_timeout(LONG), Ok(1));
        std::thread::sleep(Duration::from_millis(100));
    }
    assert_eq!(a.lost(), 0);
}

fn protocols() -> Value { serde_json::from_str(include_str!("../../server/protocols.json")).unwrap() }
fn records() -> Vec<Value> { protocols()["protocols"].as_array().unwrap().clone() }
/// The devices read off `blocks` blocks of the simulated air, in a thread beside this one.
fn heard(rate: u32, freq: i64, blocks: usize, len: usize) -> Value {
    let stations = serde_json::from_str(include_str!("../../sim/stations.json")).unwrap();
    let mut air = Sim::new(&stations, &protocols(), 1).unwrap();
    air.tune(freq, rate);
    let report = Arc::new(Mutex::new(Value::Null));
    let told = report.clone();
    let mut a = Aside::new(blocks, LONG, move || {
        let (mut d, told) = (Devices::new(rate, records()).unwrap(), told.clone());
        Box::new(move |(end, iq): (usize, Vec<C32>)| {
            let block = Block { source: 0, epoch: 0, first: (end - iq.len()) as u64, count: iq.len() as u32, rate, centre: freq, format: Format::F32 };
            d.process(&block, &iq, end as f64 / f64::from(rate)); *told.lock().unwrap() = d.report(); })
    });
    for n in 1..=blocks {
        let mut iq = vec![C32::new(0.0, 0.0); len];
        air.read(&mut iq);
        assert!(a.offer((n * len, iq)));
    }
    let end = std::time::Instant::now() + LONG;
    let last = |v: &Value| v["devices"].as_array().map_or(0, Vec::len);
    while std::time::Instant::now() < end && Arc::strong_count(&report) > 1 && last(&report.lock().unwrap()) < 2 { std::thread::sleep(Duration::from_millis(5)); }
    drop(a); // no more comes: it finishes what waits, and ends
    while Arc::strong_count(&report) > 1 && std::time::Instant::now() < end { std::thread::sleep(Duration::from_millis(5)); }
    let v = report.lock().unwrap().clone();
    v
}
#[test]
fn the_simulated_devices_are_read_as_their_records_say_without_their_numbers() {
    let told = heard(2_000_000, 434_000_000, 40, 65_536);
    let devices = told["devices"].as_array().unwrap();
    assert_eq!(devices.len(), 2, "{told}");
    for d in devices {
        let mut want = records().iter().find(|r| r["id"] == d["protocol"]).unwrap()["example"]["values"].clone();
        let id = want.as_object_mut().unwrap().remove("id").unwrap();
        assert_eq!(d["values"], want);
        // a whole number: a time may hold its digits
        assert!(!d.to_string().split(|c: char| !c.is_ascii_digit() && c != '.').any(|n| n == id.to_string()), "{d}");
    }
}
#[test]
fn the_simulated_aircraft_are_put_together_from_their_messages() {
    let told = heard(8_000_000, 1_092_000_000, 10, 262_144);
    let devices = told["devices"].as_array().unwrap();
    assert_eq!(devices.iter().filter(|d| d["values"].get("latitude").is_some()).count(), 3, "{told}");
    let one = devices.iter().find(|d| d["values"]["callsign"] == "SIM101").unwrap();
    let mut want = records().iter().find(|r| r["id"] == "mode-s").unwrap()["example"]["values"].clone();
    want.as_object_mut().unwrap().remove("id");
    assert_eq!((&one["values"], &one["snr_db"]), (&want, &Value::Null));
}
#[test]
fn only_a_band_with_such_devices_is_worth_listening_to() {
    let r = records();
    let in_band = |rate, freq| Devices::receives(&r, rate, freq);
    assert!(in_band(2_000_000, 434e6) && in_band(8_000_000, 1_092e6));
    assert!(!in_band(2_000_000, 98e6) && !in_band(20_000_000, 434e6));
    assert!(!Devices::receives(&[json!({})], 2_000_000, 434e6));
}
