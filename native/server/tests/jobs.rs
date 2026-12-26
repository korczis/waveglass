//! A radio's job: what may be saved, what happens to it (proofs/Waveglass/Jobs.lean, and test/job-states.json
//! for the page), and the same over a real server with simulated radios in tests/front.rs.
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::hub::{Bounds, Hub, Reader};
use waveglass::jobs::watch::{row, strongest, ROW};
use waveglass::jobs::{guard, powers, At, Event, Frame, Job, Peak, Reason, KINDS};
use waveglass::registry::Radio;
use waveglass::runner::{Reach, Runner, Times, Tuned};
use waveglass::supervisor::{Device, Process, View, Way};

const fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}
const QUICK: Times = Times { look: ms(5), left: ms(60), late: ms(400) };
const BAND: (f64, f64) = (433_920_000.0, 2_000_000.0);

fn job(v: Value) -> Job {
    serde_json::from_value(v).unwrap()
}
fn tee() -> Value {
    json!({ "switches": [{ "id": "amp", "label": "Amplifier" }, { "id": "biastee", "label": "Bias tee", "powers_antenna": true }] })
}

#[test]
fn the_states_are_the_proven_ones() {
    let all_at = [At::Off, At::Due, At::Stranded, At::Waiting, At::Tuning, At::Running, At::Elsewhere, At::Deaf, At::Refused];
    let events = [Event::Save, Event::Start, Event::Stop, Event::Up, Event::Down, Event::Lose, Event::Free, Event::Own, Event::Other, Event::Late, Event::Break, Event::Refuse, Event::Again];
    let mut seen = [0; 4];
    for line in include_str!("data/proven.jsonl").lines() {
        let case: Vec<Value> = serde_json::from_str(line).unwrap();
        match case[0].as_str().unwrap() {
            "job" => {
                let at = all_at.iter().find(|a| case[1] == format!("{a:?}")).unwrap();
                let to = at.after(*events.iter().find(|e| case[2] == format!("{e:?}")).unwrap());
                assert_eq!(json!([format!("{to:?}"), to.word(), to.reads()]), json!(case[3..]), "{line}");
                seen[0] += 1;
            }
            "power" => {
                let record = json!({ "switches": [{ "id": "x", "label": "X", "powers_antenna": case[1] }] });
                let said = match case[2].as_str().unwrap() { "unsaid" => json!({}), "off" => json!({ "x": false }), "on" => json!({ "x": true }), _ => json!({ "x": "yes" }) };
                assert_eq!((powers(&record, &said).is_some(), powers(&record, &json!({ "switches": said })).is_some()), (case[3] == true, case[3] == true), "{line}");
                seen[1] += 1;
            }
            "row" => {
                let db: Vec<f64> = serde_json::from_value(case[1].clone()).unwrap();
                assert_eq!(json!(row(&db, case[2].as_u64().unwrap() as usize)), case[3], "{line}");
                seen[3] += 1;
            }
            _ => {
                let peaks: Vec<Peak> = case[1].as_array().unwrap().iter().map(|db| Peak { hz: 1.0, db: db.as_f64().unwrap() }).collect();
                assert_eq!(strongest(&peaks).map(|p| p.db), case[2].as_f64(), "{line}");
                seen[2] += 1;
            }
        }
    }
    assert_eq!(seen, [117, 8, 6, 21]);
}

#[test]
fn a_job_is_read_back_as_it_was_and_what_it_may_not_say_is_named() {
    let whole = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000, "fft": 4096, "gains": { "lna": 16 }, "switches": { "amp": true } }, "on": true });
    assert_eq!((job(whole.clone()).check(), json!(job(whole.clone()))), (Ok(()), whole));
    let no = |v: Value| job(v).check().unwrap_err();
    let band = json!({ "freq": 433_920_000 });
    assert_eq!(no(json!({ "kind": "watch", "tuning": band, "count": 1, "token": "opensesame" })), "a job of the kind watch has no count, token");
    // nothing that transmits or powers an antenna has a name here
    assert_eq!(no(json!({ "kind": "watch", "tuning": { "freq": 1, "tx": true, "biastee": true } })), "the tuning of a job of the kind watch takes no tx, biastee");
    let secret = no(json!({ "kind": "opensesame", "tuning": band }));
    assert_eq!(secret, "there is no such kind of job; there is watch");
    for (tuning, why) in [
        (json!({}), "a job of the kind watch needs tuning.freq, the middle of its band in whole Hz"),
        (json!({ "freq": "433920000" }), "a job of the kind watch needs tuning.freq, the middle of its band in whole Hz"),
        (json!({ "freq": 1, "rate": 0.5 }), "tuning.rate takes a whole number"),
        (json!({ "freq": 1, "gains": { "lna": "all" } }), "tuning.gains takes numbers in dB by the gain's name"),
        (json!({ "freq": 1, "switches": { "amp": 1 } }), "tuning.switches takes true or false by the switch's name"),
        (json!({ "freq": 1, "switches": [] }), "tuning.switches takes true or false by the switch's name"),
    ] {
        assert_eq!(no(json!({ "kind": "watch", "tuning": tuning })), why);
    }
    assert!(serde_json::from_value::<Job>(json!({ "tuning": band })).unwrap_err().to_string().contains("kind"));
    let ids: Vec<_> = KINDS.iter().map(|k| (k.id, k.about.is_empty())).collect();
    assert_eq!(ids, [("watch", false)]);
}

#[test]
fn no_job_powers_an_antenna() {
    let with = |switches: Value| guard(&job(json!({ "kind": "watch", "tuning": { "freq": 1, "switches": switches } })), &tee());
    assert_eq!((with(json!({ "amp": true })), with(json!({ "biastee": false }))), (Ok(()), Ok(())));
    assert_eq!(with(json!({ "biastee": true })), Err("Bias tee: no job switches this on, it can damage what is connected".into()));
}

/// A radio that says what the test tells it.
struct Fake {
    view: Mutex<Option<View>>,
    record: Mutex<Result<Value, String>>,
    /// The drivers whose record was read.
    asked: Mutex<Vec<String>>,
    others: Mutex<usize>,
    answer: Mutex<Box<dyn Fn() -> Tuned + Send>>,
    tuned: Mutex<Vec<Value>>,
    hub: Mutex<Option<Hub>>,
    say: Mutex<Sender<Option<Value>>>,
}
fn hub(frames: Receiver<Option<Value>>) -> Hub {
    let frames = Mutex::new(frames);
    Hub::new(Bounds { readers: 1, queue: 64, patience: 64 }, move |feed| {
        let frames = frames.lock().unwrap();
        while feed.wanted() {
            match frames.recv_timeout(ms(2)) {
                Ok(Some(f)) => drop(feed.put(format!("data: {f}\n\n").into_bytes())),
                Ok(None) => return,
                Err(_) => {}
            }
        }
    })
}
fn running(n: u16) -> Option<View> {
    let way = Way { base: format!("http://127.0.0.1:{n}"), secret: "the worker's secret".into() };
    Some(View { process: Process::Up, device: Device::Idle, error: None, starts: 1, way: Some(way) })
}
impl Fake {
    fn new() -> Arc<Self> {
        let (say, frames) = channel();
        Arc::new(Self { view: Mutex::new(running(1)), record: Mutex::new(Ok(tee())), asked: Mutex::default(), others: Mutex::new(0), answer: Mutex::new(Box::new(|| Tuned::Band(BAND.0, BAND.1))),
            tuned: Mutex::default(), hub: Mutex::new(Some(hub(frames))), say: Mutex::new(say) })
    }
    fn reads(&self) -> bool {
        self.hub.lock().unwrap().as_ref().is_some_and(|h| h.readers() > 0)
    }
    fn tunes(&self) -> usize {
        self.tuned.lock().unwrap().len()
    }
    fn frame(&self, freq: f64) {
        self.send(json!({ "t": 1_766_700_000.5, "freq": freq, "rate": BAND.1, "floor": -81.2, "peaks": [{ "hz": 433_920_000, "db": -60.0, "name": null }, { "hz": 433_950_000, "db": -40.5 }], "db": [-80.4, -60.0, -40.5, -81.2] }));
    }
    fn send(&self, f: Value) {
        self.say.lock().unwrap().send(Some(f)).unwrap();
    }
}
impl Reach for Fake {
    fn view(&self, _: &str) -> Option<View> {
        self.view.lock().unwrap().clone()
    }
    fn record(&self, radio: &Radio) -> Result<Value, String> {
        self.asked.lock().unwrap().push(radio.driver.clone());
        self.record.lock().unwrap().clone()
    }
    fn readers(&self, _: &str) -> usize {
        *self.others.lock().unwrap() + usize::from(self.reads())
    }
    fn read(&self, _: &str) -> Option<Reader> {
        self.hub.lock().unwrap().as_ref()?.join()
    }
    fn tune(&self, _: &str, tuning: &Value) -> Tuned {
        self.tuned.lock().unwrap().push(tuning.clone());
        (self.answer.lock().unwrap())()
    }
}

struct Stage { fake: Arc<Fake>, runner: Runner, radio: Radio }
impl Stage {
    /// A radio with the job of test/job-states.json, saved now.
    fn new() -> Self {
        let fake = Fake::new();
        let radio = json!({ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": { "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } } });
        Self { runner: Runner::new(fake.clone(), QUICK), fake, radio: serde_json::from_value(radio).unwrap() }
    }
    fn save(&self) {
        self.runner.apply(std::slice::from_ref(&self.radio), None);
    }
    fn start(&self) {
        self.runner.apply(std::slice::from_ref(&self.radio), Some("a"));
    }
    fn told(&self) -> Value {
        self.runner.told("a").unwrap()
    }
    fn until(&self, what: &str, holds: impl Fn(&Value) -> bool) -> Value {
        let end = Instant::now() + ms(8000);
        loop {
            let told = self.told();
            if holds(&told) { return told; }
            assert!(Instant::now() < end, "{what}: it stays {told}");
            std::thread::sleep(ms(2));
        }
    }
    fn is(&self, state: &str) -> Value {
        self.until(state, |t| t["state"] == state)
    }
    /// Its job on its band, with one frame received.
    fn runs() -> Self {
        let s = Self::new();
        s.save();
        s.fake.frame(BAND.0);
        s.is("running");
        s
    }
    /// Its job as the server says it, at the time of test/job-states.json.
    fn shown(&self) -> Value {
        let mut shown = self.runner.shown(&self.radio).unwrap();
        assert_eq!(shown.get("code").is_some(), shown.get("why").is_some(), "a reason has a code, and a code a reason");
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64();
        assert!((0.0..60.0).contains(&(now - shown["since"].as_f64().unwrap())), "{shown}");
        shown["since"] = json!(1_766_700_000.25);
        shown
    }
}

#[test]
fn the_example_of_each_state_is_what_the_server_says() {
    let file: Value = serde_json::from_str(include_str!("../../../test/job-states.json")).unwrap();
    let mut said = serde_json::Map::new();
    let mut s = Stage::runs();
    said.insert("running".into(), s.shown());
    s.fake.frame(98e6);
    s.is("elsewhere");
    said.insert("elsewhere".into(), s.shown());
    s.radio.job.as_mut().unwrap().on = Some(false);
    s.save();
    said.insert("off".into(), s.shown());
    let s = Stage::new();
    *s.fake.others.lock().unwrap() = 1;
    s.save();
    s.until("it says why it waits", |t| t["why"].is_string());
    said.insert("starting".into(), s.shown());
    let s = Stage::new();
    s.save();
    s.fake.send(json!({ "schema": "frame/1", "error": "no device found" }));
    s.is("failed");
    said.insert("failed".into(), s.shown());
    assert_eq!(Value::Object(said), file["states"]);
}

#[test]
fn a_state_began_when_it_changed_and_not_when_its_reason_did() {
    let s = Stage::new();
    *s.fake.view.lock().unwrap() = None;
    *s.fake.others.lock().unwrap() = 1;
    s.save();
    let since = |t: &Value| t["since"].as_f64().unwrap();
    let first = s.until("no process yet", |t| t["code"] == "radio-starting");
    std::thread::sleep(ms(20));
    *s.fake.view.lock().unwrap() = running(1); // due, then tuning: it is still starting
    s.until("tuned", |_| s.fake.tunes() == 1);
    assert_eq!((since(&s.told()), &s.told()["state"]), (since(&first), &json!("starting")));
    s.fake.frame(BAND.0);
    let runs = s.is("running");
    assert!(since(&runs) >= since(&first) + 0.02);
    std::thread::sleep(ms(20));
    s.fake.frame(BAND.0);
    std::thread::sleep(ms(20));
    assert_eq!(since(&s.told()), since(&runs));
}

#[test]
fn a_result_is_small_whatever_a_frame_holds() {
    let frame = |db: Vec<f64>| Frame { freq: 433_920_000.0, rate: 2_000_000.0, db, ..Frame::default() };
    let mut db = vec![-90.4; 1024];
    db[700] = -31.6; // one narrow signal
    let told = (KINDS[0].result)(&frame(db));
    let mut row = vec![-90; ROW];
    row[700 / 16] = -32;
    assert_eq!((&told["row"], &told["hz"]), (&json!(row), &json!([432_920_000, 434_920_000])));
    for (level, most) in [(-120.3, 420), (f64::MIN, 1600)] {
        let size = (KINDS[0].result)(&frame(vec![level; 65_536])).to_string().len();
        assert!(size <= most, "{size} bytes of a frame at {level}");
    }
}

#[test]
fn each_reason_has_one_word_and_the_api_document_names_them_all() {
    let words: Vec<_> = Reason::ALL.iter().map(|r| r.word()).collect();
    let api: Value = serde_json::from_str(include_str!("../../../server/openapi.json")).unwrap();
    assert_eq!(api["components"]["schemas"]["JobState"]["properties"]["code"]["enum"], json!(words));
}

#[test]
fn a_job_saved_beside_a_reader_waits_until_they_left_and_starts_at_once_when_asked() {
    let s = Stage::new();
    *s.fake.others.lock().unwrap() = 1;
    s.save();
    std::thread::sleep(ms(150));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (0, &json!("starting")));
    // a page that loads again is gone for a moment only
    *s.fake.others.lock().unwrap() = 0;
    std::thread::sleep(ms(15));
    *s.fake.others.lock().unwrap() = 1;
    std::thread::sleep(ms(150));
    assert_eq!(s.fake.tunes(), 0);
    *s.fake.others.lock().unwrap() = 0;
    s.until("they left", |_| s.fake.tunes() == 1);
    assert_eq!(s.fake.tuned.lock().unwrap()[0], json!({ "freq": 433_920_000, "rate": 2_000_000 }));

    let s = Stage::new();
    *s.fake.others.lock().unwrap() = 1;
    s.start();
    s.until("whoever reads", |_| s.fake.tunes() == 1);
}

#[test]
fn a_job_that_is_elsewhere_or_stopped_lets_the_device_go_and_never_returns_by_itself() {
    let mut s = Stage::runs();
    assert!(s.fake.reads());
    s.fake.frame(98e6);
    s.is("elsewhere");
    s.until("the device is let go", |_| !s.fake.reads() && s.runner.readers("a") == 0);
    std::thread::sleep(ms(200));
    s.save(); // nothing changed
    std::thread::sleep(ms(50));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (1, &json!("elsewhere")));
    s.start();
    s.until("asked, it returns", |_| s.fake.tunes() == 2);
    s.fake.frame(BAND.0);
    s.is("running");

    s.radio.job.as_mut().unwrap().on = Some(false);
    s.save();
    assert_eq!(s.told()["state"], "off", "at once");
    s.until("the device is let go", |_| !s.fake.reads());
    *s.fake.view.lock().unwrap() = running(2);
    std::thread::sleep(ms(100));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (2, &json!("off")));

    // a radio that is switched off says so of its job, and one without a job says nothing
    s.radio.job.as_mut().unwrap().on = None;
    s.radio.enabled = false;
    s.save();
    assert_eq!((&s.told()["state"], &s.told()["code"], &s.told()["why"]), (&json!("off"), &json!("switched-off"), &json!("its radio is switched off")));
    s.radio.enabled = true;
    s.save();
    s.until("on again, it runs again", |_| s.fake.tunes() == 3);
    s.radio.job = None;
    s.save();
    assert!(s.runner.told("a").is_none() && s.runner.shown(&s.radio).is_none() && !s.fake.reads());
}

#[test]
fn a_new_driver_is_the_one_asked_while_the_job_goes_on() {
    let mut s = Stage::runs();
    s.radio.driver = "other".into();
    s.save();
    s.fake.frame(BAND.0);
    std::thread::sleep(ms(30));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (1, &json!("running")), "nothing of the job changed");
    *s.fake.view.lock().unwrap() = running(2); // the supervisor starts it anew for its driver
    s.is("failed");
    assert_eq!(*s.fake.asked.lock().unwrap(), ["sim", "other"]);
}

#[test]
fn it_starts_again_with_its_radios_process() {
    let s = Stage::new();
    *s.fake.view.lock().unwrap() = None;
    *s.fake.others.lock().unwrap() = 1; // a page that is open asks for the radio before the job does
    s.save();
    s.until("no process yet", |t| t["why"] == "its radio is starting" && t["state"] == "starting");
    let mut dead = running(1).unwrap();
    (dead.process, dead.error, dead.way) = (Process::Failed, Some("the worker ended".into()), None);
    *s.fake.view.lock().unwrap() = Some(dead);
    let failed = s.is("failed");
    assert_eq!((&failed["code"], &failed["why"]), (&json!("process-failed"), &json!("the worker ended")));
    *s.fake.view.lock().unwrap() = running(1);
    s.fake.frame(BAND.0);
    s.is("running");
    assert_eq!(s.fake.tunes(), 1);
    // another process between two looks, and one after somebody had tuned elsewhere
    for n in [2, 3] {
        *s.fake.view.lock().unwrap() = running(n);
        s.until("tuned anew", |_| s.fake.tunes() == usize::from(n));
        s.fake.frame(BAND.0);
        s.is("running");
        s.fake.frame(98e6);
        s.is("elsewhere");
    }
}

#[test]
fn a_radio_that_gives_nothing_is_said_and_heard_when_it_is_back() {
    let s = Stage::runs();
    assert_eq!((s.runner.readers("a"), s.runner.readers("b")), (1, 0));
    let failed = s.is("failed");
    assert_eq!((&failed["code"], &failed["why"]), (&json!("silent"), &json!("its radio sends nothing")));
    assert!(s.fake.reads(), "it goes on asking");
    s.fake.frame(BAND.0);
    assert!(s.is("running").get("why").is_none());
    s.fake.send(json!({ "freq": "no number" }));
    let failed = s.is("failed");
    assert!(failed["code"] == "unreadable" && failed["why"].as_str().unwrap().starts_with("the radio sent a frame nobody can read"), "{failed}");
    // its stream ends, and another one is asked for
    s.fake.say.lock().unwrap().send(None).unwrap();
    std::thread::sleep(ms(30));
    s.fake.frame(BAND.0);
    s.is("running");
    assert_eq!(s.fake.tunes(), 1, "it was never tuned again");

    // after its tuning only another band comes: somebody was faster
    let s = Stage::new();
    s.save();
    s.until("tuned", |_| s.fake.tunes() == 1);
    s.fake.frame(98e6);
    s.is("elsewhere");
    // there is no room for one more reader
    let s = Stage::new();
    *s.fake.hub.lock().unwrap() = None;
    s.save();
    assert_eq!(s.is("failed")["why"], "its radio sends nothing");
}

#[test]
fn a_tuning_the_radio_or_its_driver_refuses_is_not_asked_again() {
    let s = Stage::new();
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Refused("freq must be within 1..2 Hz".into()));
    s.save();
    let failed = s.is("failed");
    assert_eq!((&failed["code"], &failed["why"]), (&json!("tuning-refused"), &json!("freq must be within 1..2 Hz")));
    std::thread::sleep(ms(50));
    assert_eq!((s.fake.tunes(), s.fake.reads()), (1, false));
    // one that does not answer is asked again, and so is one that is asked too often
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Again("its radio does not answer".into()));
    s.start();
    s.until("asked again", |t| s.fake.tunes() > 3 && t["code"] == "no-answer");
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Band(BAND.0, BAND.1));
    s.fake.frame(BAND.0);
    s.is("running");

    // the driver changed since the job was saved: its switch powers the antenna now
    let mut s = Stage::new();
    s.radio.job.as_mut().unwrap().tuning.insert("switches".into(), json!({ "biastee": true }));
    s.start();
    assert_eq!(s.is("failed")["code"], "not-allowed");
    assert_eq!(s.is("failed")["why"], "Bias tee: no job switches this on, it can damage what is connected");
    *s.fake.record.lock().unwrap() = Err("the driver of Attic is not readable: gone".into());
    s.start();
    s.until("nobody can say which switch is guarded", |t| t["code"] == "no-driver" && t["why"] == "the driver of Attic is not readable: gone");
    assert_eq!((s.fake.tunes(), s.fake.reads()), (0, false));
    assert!(!s.shown().to_string().contains("the worker's secret"));
}

#[test]
fn another_job_forgets_what_the_last_one_received_and_a_frame_may_hold_no_signal() {
    let mut s = Stage::runs();
    s.radio.job.as_mut().unwrap().tuning.insert("rate".into(), json!(4_000_000));
    s.save();
    s.until("forgotten", |t| t.get("last").is_none());
    let f = Frame::read(b"data: {\"t\":1.5,\"freq\":2,\"rate\":3,\"floor\":null,\"peaks\":[],\"db\":[-1,-2]}\n\n").unwrap();
    assert_eq!((KINDS[0].result)(&f), json!({ "hz": [1, 4], "row": [-1, -2], "at": 1.5, "floor_dbfs": null, "strongest": null }));
}
