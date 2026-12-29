//! The job `scan` on a radio that moves: it answers a tuning like a real one, with a few frames of the old band
//! still in its buffers, and carries the signals that stand in the band it is on.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use waveglass::hub::{Bounds, Hub, Reader};
use waveglass::jobs::scan::{held, LOOK_LEAST_MS, LOOK_MOST_MS, TOP_HZ};
use waveglass::jobs::{Frame, Job, Keep};
use waveglass::registry::Radio;
use waveglass::runner::{Reach, Runner, Times, Tuned};
use waveglass::supervisor::{Device, Process, View, Way};

const RATE: f64 = 2_000_000.0;
/// On the air: two inside the range that is scanned, one far from it.
const SIGNALS: [f64; 3] = [101_300_000.0, 104_700_000.0, 200_000_000.0];
const FROM: f64 = 100_000_000.0;
const TO: f64 = 106_000_000.0;

const fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}
fn job(v: Value) -> Job {
    serde_json::from_value(v).unwrap()
}
fn scan(more: &Value) -> Value {
    let mut whole = json!({ "kind": "scan", "tuning": { "rate": 2_000_000 }, "from": 100_000_000, "to": 106_000_000, "look_ms": 200 });
    whole.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    whole
}

/// Ten minutes ago, so its fast clock stays behind ours.
fn beginning() -> f64 {
    static AT: LazyLock<f64> = LazyLock::new(|| SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs_f64() - 600.0);
    *AT
}
/// The spectrum of a band `t` seconds after the beginning.
fn frame(t: f64, freq: f64, rate: f64) -> Value {
    let bins = 256;
    let at = |hz: f64| ((hz - freq + rate / 2.0) / rate * f64::from(bins)) as usize;
    let mut db = vec![-90.0; bins as usize];
    let here: Vec<f64> = SIGNALS.into_iter().filter(|s| (s - freq).abs() < rate * 0.45).collect();
    here.iter().for_each(|s| db[at(*s)] = -50.0);
    json!({ "t": beginning() + t, "freq": freq, "rate": rate, "floor": -90.0, "db": db,
        "peaks": here.iter().map(|s| json!({ "hz": s, "db": -50.0, "name": if *s < 102e6 { json!("Test FM") } else { json!(null) } })).collect::<Vec<_>>() })
}

struct Tuner { freq: f64, rate: f64, stale: Vec<(f64, f64, u64)>, viewers: usize, listeners: usize, asked: Vec<Value>, answers: Vec<Tuned>, highest: f64, back: bool, number: u64, first: Option<f64>, lost: bool, unread: usize }
struct Air { tuner: Arc<Mutex<Tuner>>, hub: Hub }
impl Air {
    fn new(rate: f64) -> Arc<Self> {
        let tuner = Arc::new(Mutex::new(Tuner { freq: 50e6, rate, stale: vec![], viewers: 0, listeners: 0, asked: vec![], answers: vec![], highest: f64::INFINITY, back: false, number: 0, first: None, lost: false, unread: 0 }));
        let (of, sent) = (tuner.clone(), AtomicU32::new(0));
        let hub = Hub::new(Bounds { readers: 4, queue: 64, patience: 64 }, move |feed| {
            while feed.wanted() {
                let (freq, rate, number) = { let mut t = of.lock().unwrap(); t.stale.pop().unwrap_or((t.freq, t.rate, t.number)) };
                let n = f64::from(sent.fetch_add(1, Relaxed)) * 0.05; // its clock runs twenty-five times as fast as ours
                let mut said = frame(n, freq, rate);
                said["configuration"] = json!(number);
                let _ = feed.put(format!("data: {said}\n\n").into_bytes());
                std::thread::sleep(ms(2));
            }
        });
        Arc::new(Self { tuner, hub })
    }
    fn with<T>(&self, what: impl FnOnce(&mut Tuner) -> T) -> T {
        what(&mut self.tuner.lock().unwrap())
    }
    fn centres(&self) -> Vec<f64> {
        self.with(|t| t.asked.iter().map(|a| a["freq"].as_f64().unwrap()).collect())
    }
}
impl Reach for Air {
    fn view(&self, _: &str) -> Option<View> {
        let way = Way { base: "http://127.0.0.1:1".into(), secret: "the worker's secret".into() };
        Some(View { process: Process::Up, device: Device::Idle, error: None, starts: 1, way: Some(way) })
    }
    fn record(&self, _: &Radio) -> Result<Value, String> {
        self.with(|t| {
            if t.unread > 0 {
                t.unread -= 1;
                return Err("it is being written".into());
            }
            Ok(json!({ "switches": [{ "id": "biastee", "label": "Bias tee", "powers_antenna": true }] }))
        })
    }
    fn readers(&self, _: &str) -> usize {
        self.hub.readers() + self.with(|t| t.viewers + t.listeners)
    }
    fn listeners(&self, _: &str) -> usize {
        self.with(|t| t.listeners)
    }
    fn read(&self, _: &str) -> Option<Reader> {
        self.hub.join()
    }
    fn step(&self, radio: &Radio, step: &Value) -> Tuned {
        assert!(step.as_object().unwrap().keys().all(|k| k == "freq" || k == "expect"), "a step moves the band and nothing else: {step}");
        self.tune(radio, step)
    }
    fn tune(&self, _: &Radio, tuning: &Value) -> Tuned {
        self.with(|t| {
            t.asked.push(tuning.clone());
            if let Some(answer) = t.answers.pop() { return answer; }
            if let Some(first) = t.first.take() {
                (t.freq, t.number) = (first, t.number + 1); // somebody was faster
            }
            if tuning.get("expect").is_some_and(|seen| *seen != json!(t.number)) { return Tuned::Since; }
            let freq = tuning["freq"].as_f64().unwrap();
            if freq > t.highest { return Tuned::Refused(format!("the radio reaches {} Hz", t.highest)); }
            t.stale = vec![(t.freq, t.rate, t.number); 3]; // and they say which tuning they are of
            t.number += 1;
            if !t.back { t.freq = freq; } // else somebody tunes it back at once
            if std::mem::take(&mut t.lost) { return Tuned::Again("not a word".into()); }
            Tuned::Band(freq, t.rate, Value::Null)
        })
    }
}

struct Stage { air: Arc<Air>, runner: Runner }
impl Stage {
    fn new(rate: f64, set: impl FnOnce(&mut Tuner)) -> Self {
        let air = Air::new(rate);
        air.with(set);
        let runner = Runner::new(air.clone(), Times { look: ms(5), left: ms(20), late: ms(3000), stale: ms(300), gone: ms(200), hold: ms(60_000) });
        let radio: Radio = serde_json::from_value(json!({ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": scan(&json!({})) })).unwrap();
        runner.apply(&[radio], Some("a"));
        Self { air, runner }
    }
    fn until(&self, what: &str, holds: impl Fn(&Value) -> bool) -> Value {
        let end = Instant::now() + Duration::from_secs(30);
        loop {
            let told = self.runner.told("a").unwrap();
            if holds(&told) { return told; }
            assert!(Instant::now() < end, "{what}: it stays {told}");
            std::thread::sleep(ms(2));
        }
    }
    fn pass(&self, n: u64) -> Value {
        self.until("a pass", |t| t["last"]["passes"].as_u64() >= Some(n))
    }
}

#[test]
fn it_goes_through_the_range_and_says_what_it_found_and_how_much_it_saw() {
    let s = Stage::new(RATE, |_| {});
    let first = s.until("its first frame", |t| t["last"].is_object());
    assert_eq!((&first["last"]["hz"], &first["last"]["windows"]), (&json!([100_000_000, 106_000_000]), &json!(9)), "four windows, and five moved by half of one");
    assert!(first["last"]["seen"].as_f64().unwrap() < 0.9, "what it did not look at yet is not said to be seen: {first}");
    let told = s.pass(1);
    assert_eq!((&told["state"], &told["last"]["found"]), (&json!("running"), &json!(2)));
    assert!(told["last"]["seen"].as_f64().unwrap() > 0.98, "{told}");
    let names: Vec<&Value> = told["last"]["strongest"].as_array().unwrap().iter().map(|e| &e["name"]).collect();
    assert!(names.contains(&&json!("Test FM")), "{names:?}");

    // the same four questions as of one band, of its whole range unless another is named
    let ask = |question: &str, asked: Value| s.runner.ask("a", question, asked.as_object().unwrap()).unwrap();
    let one = ask("emissions", json!({ "limit": 1 })).unwrap();
    assert_eq!((one["emissions"].as_array().unwrap().len(), &one["more"]), (1, &json!(1)));
    let part = ask("survey", json!({ "from_mhz": "101", "to_mhz": "102", "points": "10" })).unwrap();
    assert_eq!((&part["schema"], &part["from_mhz"], &part["seen"]), (&json!("waveglass-survey/1"), &json!(101.0), &json!(1.0)));
    assert_eq!(ask("changes", json!({})).unwrap()["new"].as_array().unwrap().len(), 2);
    assert_eq!(ask("explain", json!({ "mhz": 101.3 })).unwrap()["emission"]["name"], "Test FM");
    assert_eq!(ask("explain", json!({ "mhz": "far" })).unwrap_err(), "mhz must be a number from 0.001 to 10000");
    assert!(s.runner.readings("a", 1).is_none(), "it keeps no readings of devices");
    assert!(s.runner.ask("nobody", "survey", &serde_json::Map::new()).is_none());
    for e in ask("emissions", json!({})).unwrap()["emissions"].as_array().unwrap() {
        let hz = e["mhz"].as_f64().unwrap() * 1e6;
        assert!(SIGNALS.iter().any(|x| (x - hz).abs() < 1e4), "nothing is found where nothing stands: {e}");
    }
    // it asks for a middle and its rate, and never leaves the range
    let asked = s.air.with(|t| t.asked.clone());
    for a in &asked {
        assert!(a.as_object().unwrap().keys().all(|k| ["rate", "freq", "expect"].contains(&k.as_str())), "{a}");
        assert!((FROM..=TO).contains(&a["freq"].as_f64().unwrap()), "{a}");
    }
}

#[test]
fn another_job_never_shows_what_the_scan_found() {
    let s = Stage::new(RATE, |_| {});
    s.pass(1);
    let radio: Radio = serde_json::from_value(json!({ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": { "kind": "watch", "tuning": { "freq": 98_000_000 } } })).unwrap();
    s.runner.apply(&[radio], Some("a"));
    assert_eq!(s.runner.told("a").unwrap()["last"]["passes"], Value::Null, "from the moment it is given");
    assert!(s.runner.ask("a", "survey", &serde_json::Map::new()).is_none());
}

#[test]
fn it_stands_still_while_somebody_listens_and_moves_on_before_who_only_looks() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(3));
    s.air.with(|t| t.listeners = 1);
    s.until("held", |t| t["code"] == "in-use");
    let before = s.air.centres();
    std::thread::sleep(ms(300)); // some forty looks of its clock
    assert_eq!(s.air.centres(), before, "nobody who listens is moved");
    let told = s.runner.told("a").unwrap();
    assert_eq!((&told["state"], &told["why"]), (&json!("running"), &json!("somebody listens: it goes on when they stop")));
    s.air.with(|t| (t.listeners, t.viewers) = (0, 1));
    assert_eq!(s.pass(1).get("why"), None, "and nothing holds it any more");
}

#[test]
fn a_page_that_loads_again_loses_no_window() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(2));
    s.air.with(|t| t.listeners = 1);
    s.until("held", |t| t["code"] == "in-use");
    s.air.with(|t| t.listeners = 0);
    let (gone, before) = (Instant::now(), s.air.centres().len());
    s.until("on again", |_| s.air.centres().len() > before);
    assert!(gone.elapsed() >= ms(15), "it waits as long as a page needs to load: {:?}", gone.elapsed());
}

#[test]
fn a_step_never_undoes_a_tuning_it_did_not_see() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(2));
    s.air.with(|t| t.first = Some(433_920_000.0));
    s.until("elsewhere", |t| t["state"] == "elsewhere");
    assert_eq!(s.air.with(|t| t.freq), 433_920_000.0, "whoever was faster has the radio");

    // the same band with another gain: the step is decided anew, on what the next frame says
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(2));
    s.air.with(|t| t.first = Some(t.freq));
    s.pass(1);
}

#[test]
fn a_step_the_radio_took_without_a_word_is_a_step() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(2));
    s.air.with(|t| t.lost = true);
    s.pass(1);
    assert!(!s.air.with(|t| t.lost), "an answer was lost on the way");
}

#[test]
fn a_driver_that_is_being_written_stops_no_scan() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(2));
    s.air.with(|t| t.unread = 40);
    let told = s.until("said", |t| t["code"] == "no-driver");
    assert_eq!((&told["state"], &told["why"]), (&json!("running"), &json!("it is being written")));
    s.pass(1);
}

#[test]
fn a_channel_of_a_band_it_is_about_to_leave_is_a_wish_for_the_radio() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(2));
    let listen = |hz: u64, by| s.runner.tuned("a", &json!({ "listen": hz }), false, by, || (true, ()));
    assert_eq!(listen(101_300_000, None), Err("scan".into()));
    assert_eq!(listen(0, None), Ok(()), "to stop listening takes nothing");
    assert_eq!(listen(101_300_000, Some("page")), Ok(()));
    let told = s.until("taken over", |t| t["state"] == "paused");
    assert!(told["last"]["seen"].as_f64().unwrap() > 0.0, "what it found stays");
    let before = s.air.centres().len();
    assert_eq!(listen(104_700_000, None), Ok(()), "whoever has it chooses");
    assert_eq!(s.air.centres().len(), before);
    assert!(s.runner.give("a"));
    s.pass(1);
}

#[test]
fn a_radio_somebody_tuned_is_theirs() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(3));
    s.air.with(|t| { t.viewers = 1; t.number += 1; t.stale.clear(); t.freq = 433_920_000.0; });
    let told = s.until("elsewhere", |t| t["state"] == "elsewhere");
    assert!(told["last"]["seen"].as_f64().unwrap() > 0.0, "what it found stays");
    let before = s.air.centres();
    s.air.with(|t| t.viewers = 0);
    std::thread::sleep(ms(200));
    assert_eq!(s.air.centres(), before, "it does not come back by itself");
}

#[test]
fn a_radio_somebody_tuned_back_to_the_band_just_left_is_theirs_too() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(3));
    s.air.with(|t| t.back = true);
    s.until("elsewhere", |t| t["state"] == "elsewhere");
    let before = s.air.centres();
    std::thread::sleep(ms(200));
    assert_eq!(s.air.centres(), before, "frames of the old band are late only for a while");
}

#[test]
fn a_middle_the_radio_does_not_reach_ends_it_with_the_radios_words() {
    let s = Stage::new(RATE, |t| t.highest = 103e6);
    let told = s.until("refused", |t| t["state"] == "failed");
    assert_eq!((&told["code"], &told["why"]), (&json!("tuning-refused"), &json!("the radio reaches 103000000 Hz")));
    let before = s.air.centres().len();
    std::thread::sleep(ms(100));
    assert_eq!(s.air.centres().len(), before, "it is not asked again");
}

#[test]
fn a_step_the_radio_did_not_answer_is_asked_again() {
    let s = Stage::new(RATE, |_| {});
    s.until("some windows", |t| t["last"]["window"].as_u64() >= Some(2));
    s.air.with(|t| t.answers = vec![Tuned::Again("not now".into()), Tuned::Again("not now".into())]);
    s.pass(1);
    let all = s.air.centres();
    assert!(all.windows(3).any(|w| w[0] == w[1] && w[1] == w[2]), "the same middle until it is there: {all:?}");
}

#[test]
fn a_radio_that_gives_a_narrower_window_leaves_no_holes() {
    let s = Stage::new(1_000_000.0, |_| {});
    let told = s.pass(1);
    assert_eq!(told["last"]["windows"], 17, "laid for the width it gives, not the one it was asked for");
    assert!(told["last"]["seen"].as_f64().unwrap() > 0.98, "{told}");
}

#[test]
fn what_cannot_be_scanned_is_said_before_it_is_saved() {
    let no = |more: Value| job(scan(&more)).check().unwrap_err().why;
    assert_eq!(job(scan(&json!({}))).check(), Ok(()));
    let rate = "a job of the kind scan needs tuning.rate, the width of one window, from 250000 to 20000000 Hz";
    let ends = "from must be over 0 and under to, and to at most 10000000000 Hz";
    let look = format!("look_ms takes a whole number from {LOOK_LEAST_MS} to {LOOK_MOST_MS}");
    for (more, why) in [
        (json!({ "tuning": {} }), rate),
        (json!({ "tuning": { "rate": 100_000 } }), rate),
        (json!({ "tuning": { "rate": "wide" } }), "tuning.rate takes a whole number"),
        (json!({ "tuning": { "rate": 2_000_000, "freq": 98_000_000 } }), "the tuning of a job of the kind scan takes no freq"),
        (json!({ "from": null }), "a job of the kind scan needs from and to, the ends of its range in whole Hz"),
        (json!({ "from": 0 }), ends),
        (json!({ "from": 106_000_000 }), ends),
        (json!({ "to": TOP_HZ + 1 }), ends),
        (json!({ "look_ms": LOOK_LEAST_MS - 1 }), look.as_str()),
        (json!({ "look_ms": "long" }), look.as_str()),
        (json!({ "to": 6_000_000_000_u64, "tuning": { "rate": 250_000 } }), "this range takes more than 7200 windows of 250000 Hz: a wider rate or a narrower range"),
        (json!({ "transmit": true }), "a job of the kind scan has no transmit"),
    ] {
        assert_eq!(no(more), why);
    }
}

#[test]
fn a_running_scan_is_what_its_example_says() {
    let file: Value = serde_json::from_str(include_str!("../../../test/job-states.json")).unwrap();
    let example = &file["scan"]["running"];
    let given: serde_json::Map<String, Value> = ["kind", "tuning", "from", "to", "look_ms"].iter().map(|k| ((*k).to_owned(), example[*k].clone())).collect();
    let job = job(Value::Object(given));
    assert_eq!(job.check(), Ok(()));
    let mut kept: Box<dyn Keep> = (job.kind().unwrap().keeper)(&job);
    // two windows of the four, and the first look at a third: a look is a second, and the way there another
    let mut t = 1_766_700_000.0;
    for n in 0..5 {
        let hz = kept.centre().unwrap() as f64;
        let mut frame: Frame = serde_json::from_value(frame(0.0, hz, RATE)).unwrap();
        frame.t = t;
        kept.take(frame);
        t += if n < 4 { 1.0 } else { 0.0 };
    }
    let told = kept.last(t).unwrap();
    assert_eq!(told, example["last"], "{told}");
}

#[test]
fn a_clock_set_back_does_not_stop_it_and_a_pass_is_told_as_long_as_it_takes() {
    let job = job(scan(&json!({ "look_ms": 1000 })));
    let mut kept: Box<dyn Keep> = (job.kind().unwrap().keeper)(&job);
    let first = kept.centre().unwrap();
    let at = |kept: &mut Box<dyn Keep>, t: f64, freq: u64| kept.take(Frame { t, freq: freq as f64, rate: RATE, ..Frame::default() });
    at(&mut kept, 5000.0, first);
    assert_eq!(kept.last(5000.0).unwrap()["pass_s"], 9.0, "nine looks, until it knows better");
    at(&mut kept, 5000.6, first);
    at(&mut kept, 1400.0, first); // an hour back
    assert_eq!(kept.centre(), Some(first));
    at(&mut kept, 1400.5, first);
    let second = kept.centre().unwrap();
    assert_ne!(second, first, "a second was looked at, whatever the clock says");
    // half a second on the way, then a second there
    for (t, freq) in [(1401.0, second), (1401.5, second), (1402.0, second)] {
        at(&mut kept, t, freq);
    }
    assert_ne!(kept.centre(), Some(second));
    let told = kept.last(1402.0).unwrap();
    assert_eq!(told["pass_s"], 12.0, "1.1 s and 1.5 s for two of nine: {told}");
}

#[test]
fn how_far_a_signal_stands_out_is_the_radios_word_where_it_has_one() {
    let job = job(scan(&json!({ "look_ms": 200 })));
    let mut kept: Box<dyn Keep> = (job.kind().unwrap().keeper)(&job);
    let first = kept.centre().unwrap();
    // one stands on a hill of the floor, the other comes from a radio that does not say it
    for t in [1.0, 1.1, 1.2, 1.3] {
        let (hill, plain) = (first as f64 - 5e5, first as f64 + 5e5);
        let said = json!({ "t": t, "freq": first, "rate": RATE, "floor": -90.0, "db": vec![-90.0; 256], "peaks": [{ "hz": hill, "db": -50.0, "above": 12.0 }, { "hz": plain, "db": -50.0 }] });
        kept.take(Frame::read(format!("data: {said}\n\n").as_bytes()).unwrap());
    }
    assert_ne!(kept.centre(), Some(first));
    let told = kept.ask("emissions", &serde_json::Map::new(), 1.3).unwrap().unwrap();
    let mut out: Vec<f64> = told["emissions"].as_array().unwrap().iter().map(|e| e["best_snr_db"].as_f64().unwrap()).collect();
    out.sort_by(f64::total_cmp);
    assert_eq!(out, [12.0, 40.0], "{told}");
}

#[test]
fn it_says_nothing_before_a_frame_and_takes_no_spectrum_for_silence() {
    let job = job(scan(&json!({})));
    let mut kept: Box<dyn Keep> = (job.kind().unwrap().keeper)(&job);
    assert_eq!(kept.last(0.0), None);
    let first = kept.centre();
    kept.take(Frame { t: 1.0, freq: first.unwrap() as f64, rate: RATE, ..Frame::default() });
    assert_eq!((&kept.last(1.0).unwrap()["seen"], &kept.last(1.0).unwrap()["found"]), (&json!(0.0), &json!(0)), "a frame without a noise floor shows nothing");
    assert_eq!((held(5, 10, 20), held(15, 10, 20), held(25, 10, 20)), (10, 15, 20));
}
