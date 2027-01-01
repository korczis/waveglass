//! The shared radio: on the simulated air for what it says, on a device made up here for how it fails.
mod no_radio;

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use spectrum_core::block::Join;
use spectrum_core::sound::{holes, split, step, Head, Piece, HEAD};
use waveglass_dsp::C32;
use waveglass_radio::crystal::{self, Nowhere};
use waveglass_radio::engine::{wrong, Kind, No, Radio, Settings, Times};
use waveglass_radio::fan::Reader;
use waveglass_radio::source::{Air, Got, Source};
use waveglass_radio::tuning::Record;

const WAIT: Duration = Duration::from_secs(20);
fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}
fn quick() -> Times {
    Times { idle: ms(150), retry: ms(60), silent: ms(100), look: ms(50), ..Times::default() }
}
fn set(name: &str, times: Times, open: impl Fn() -> Result<Box<dyn Source>, String> + Send + Sync + 'static) -> Settings {
    let record = std::fs::read_to_string(format!("{}/../../drivers/{name}.json", env!("CARGO_MANIFEST_DIR"))).unwrap();
    let protocols: Value = serde_json::from_str(include_str!("../../../server/protocols.json")).unwrap();
    Settings { id: "t".into(), name: String::new(), record: Record::read(&serde_json::from_str(&record).unwrap()).unwrap(), profiles: waveglass_profile::Registry::shipped(), open: Box::new(open),
        find: Box::new(|| Ok(json!([{ "driver": "fake" }]))), crystals: Box::new(Nowhere), scout: true, rules: |_| None, protocols: protocols["protocols"].as_array().unwrap().clone(), keep: 16_000_000, times }
}
fn air(times: Times) -> Radio {
    Radio::new(set("sim", times, || Ok(Box::new(Air::shipped()?))))
}
fn frame(r: &Reader) -> Value {
    let item = r.next(WAIT).expect("a frame");
    serde_json::from_str(std::str::from_utf8(&item).unwrap().strip_prefix("data: ").unwrap()).unwrap()
}
fn until(r: &Reader, what: &str, ok: impl Fn(&Value) -> bool) -> Value {
    let end = Instant::now() + WAIT;
    std::iter::from_fn(|| Some(frame(r))).take_while(|_| Instant::now() < end).find(|f| ok(f)).unwrap_or_else(|| panic!("no frame with {what}"))
}
fn soon(what: &str, ok: impl Fn() -> bool) {
    let end = Instant::now() + WAIT;
    while !ok() { assert!(Instant::now() < end, "{what}"); std::thread::sleep(ms(5)); }
}
fn tune(r: &Radio, update: Value) -> Value {
    r.tune(&update).unwrap()
}

#[test]
fn a_band_is_shown_heard_and_named() {
    let radio = air(Times::default());
    tune(&radio, json!({ "freq": 98_500_000, "rate": 2_000_000, "listen": 99_100_000 }));
    let (frames, audio, iq) = (radio.read(Kind::Frames), radio.read(Kind::Audio), radio.read(Kind::Iq));
    let f = until(&frames, "the name of the station listened to", |f| f["channel"]["rds"]["ps"] == "SIM FM 3" && f["stations"][0]["name"] == "SIM FM 3");
    assert_eq!((&f["schema"], &f["bins"], &f["rbw"], &f["gain"]["lna"]), (&json!("frame/1"), &json!(1024), &json!(2e6 / 4096.0), &json!(24)));
    assert_eq!((f["db"].as_array().unwrap().len(), &f["stations"][0]["pi"], &f["devices"]), (1024, &json!("C0DE"), &Value::Null));
    let floors: Vec<f64> = f["floors"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
    assert!(floors.len() == 33 && floors.contains(&f["floor"].as_f64().unwrap()), "{floors:?}");
    assert!(f["peaks"].as_array().unwrap().iter().all(|p| p["above"].as_f64().unwrap() >= 5.9), "{}", f["peaks"]);
    assert!(f["peaks"].as_array().unwrap().iter().any(|p| p["name"] == "SIM FM 3" && (p["hz"].as_f64().unwrap() - 99.1e6).abs() < 1e5), "{}", f["peaks"]);
    assert!(f["between"].is_null() && f["channel"]["bandwidth"] == 220_000 && f["simulated"] == true);
    let (raw, sound) = (iq.next(WAIT).unwrap(), audio.next(WAIT).unwrap());
    assert_eq!((raw.len(), split(&raw).unwrap().0.count), (HEAD + 32_000, 8_000));
    assert!(split(&sound).unwrap().1.iter().any(|b| *b != 0));

    // a width goes to the running receiver, which keeps its RDS; another mode is another receiver
    tune(&radio, json!({ "width": 150_000 }));
    let f = until(&frames, "the new width", |f| f["channel"]["bandwidth"] == 150_000);
    assert_eq!(f["channel"]["rds"]["ps"], "SIM FM 3");
    tune(&radio, json!({ "mode": "am" }));
    assert!(until(&frames, "the new mode", |f| f["mode"] == "am" && f["channel"]["bandwidth"] == 10_000)["channel"]["rds"].is_null());
    let s = radio.state();
    assert!(s["audio_seconds"].as_f64() > Some(0.1) && s["iq_seconds"].as_f64() > Some(0.1), "{s}");
    assert_eq!((&s["viewers"], &s["listeners"], &s["iq_listeners"]), (&json!(1), &json!(1), &json!(1)));
    drop((audio, iq));
    assert!(until(&frames, "no channel", |f| f["channel"].is_null())["listen"] == 99_100_000);
}

#[test]
fn a_station_nobody_listens_to_is_named_and_a_smooth_reader_gets_more_to_draw() {
    let radio = air(Times::default());
    tune(&radio, json!({ "freq": 98_500_000, "rate": 2_000_000 }));
    let smooth = radio.read(Kind::Smooth);
    until(&smooth, "a name read beside", |f| f["stations"].as_array().is_some_and(|s| s.iter().any(|s| s["name"] == "SIM FM 3" && s["rt"] == "RDS by algoglyph")));
    let some: Vec<Value> = (0..30).map(|_| frame(&smooth)).collect();
    let between: Vec<_> = some.iter().filter(|f| f["between"] == true).collect();
    assert!((18..=22).contains(&between.len()), "two of three are only to draw: {}", between.len());
    assert!(between[0]["peaks"] == json!([]) && between[0]["fft"].is_null() && between[0]["db"].as_array().unwrap().len() == 1024);

    // another rate and size start the stream again
    tune(&radio, json!({ "rate": 4_000_000, "fft": 1024 }));
    let f = until(&smooth, "the new rate", |f| f["rate"] == 4_000_000 && f["fft"] == 1024);
    assert_eq!(f["rbw"], 4e6 / 1024.0);
}

#[test]
fn a_device_heard_is_in_the_frames_of_its_band_and_stays_over_a_retune() {
    let radio = air(Times::default());
    tune(&radio, json!({ "freq": 433_800_000, "rate": 2_000_000 }));
    let frames = radio.read(Kind::Frames);
    assert_eq!(frame(&frames)["devices"]["schema"], "waveglass-devices/1");
    until(&frames, "a device", |f| f["devices"]["devices"].as_array().is_some_and(|d| !d.is_empty()));
    tune(&radio, json!({ "freq": 433_900_000 }));
    let f = until(&frames, "the new centre", |f| f["freq"] == 433_900_000);
    assert!(!f["devices"]["devices"].as_array().unwrap().is_empty() && f["devices"]["lost"].is_u64());
    tune(&radio, json!({ "rate": 4_000_000 }));
    until(&frames, "the new rate", |f| f["rate"] == 4_000_000 && f["devices"].is_object());
}

/// A profile's own floor is what the frame stands on, and a rule that is not followed is said with its reason.
#[test]
fn the_rules_of_a_profile_decide_and_a_wrong_one_is_said() {
    use waveglass_profile::{shipped, Package, Registry};
    let own = json!({ "schema": 1, "host": 1, "id": "local.profile.ruled", "version": "1.0.0", "label": "Ruled voice", "short": "R", "about": "Voice.", "group": [],
        "compose": { "receiver": { "block": "waveglass.block.receiver.fm-voice" } }, "parameters": { "squelch": { "default": 4 } }, "rules": { "floor": "-20", "squelch": "broken" }, "presentation": { "step": 6250, "stay": 30, "occupied": 12500, "dc_guard": 0 } });
    let all = shipped().into_iter().map(|(file, v)| Package { origin: "shipped".into(), file, record: Ok(v) })
        .chain([Package { origin: "test".into(), file: "own".into(), record: Ok(own) }]).collect();
    let mut how = set("sim", Times::default(), || Ok(Box::new(Air::shipped()?)));
    how.profiles = Registry::new("test", all).unwrap();
    how.rules = |texts| {
        let floor: f64 = texts.get("floor")?.parse().ok()?;
        Some(Box::new(move |name, given| match name {
            "floor" => Some((json!(vec![floor; given["usual"].as_array()?.len()]), None)),
            "squelch" => Some((json!(true), Some("nobody knows broken".into()))),
            _ => None,
        }))
    };
    let radio = Radio::new(how);
    let (frames, _audio) = (radio.read(Kind::Frames), radio.read(Kind::Audio));
    tune(&radio, json!({ "freq": 446_000_000, "rate": 2_000_000, "listen": 446_056_250, "mode": "nfm" }));
    let f = until(&frames, "the shipped one", |f| f["mode"] == "nfm" && f["channel"].is_object());
    assert!(f["rules"].is_null() && f["floor"].as_f64() < Some(-30.0), "{}", f["floor"]);
    tune(&radio, json!({ "profile": "local.profile.ruled" }));
    let f = until(&frames, "the reason", |f| f["rules"]["wrong"] == "nobody knows broken");
    assert_eq!((&f["rules"]["for"], &f["floor"], &f["floors"]), (&json!(["floor", "squelch"]), &json!(-20.0), &json!(vec![-20.0; 33])));
}

#[test]
fn a_frame_says_what_the_band_lacks_for_its_aircraft_to_be_read() {
    let radio = air(Times::default());
    tune(&radio, json!({ "freq": 1_090_500_000, "rate": 2_000_000 }));
    let frames = radio.read(Kind::Frames);
    let f = frame(&frames);
    assert_eq!((&f["devices"], &f["devices_need"]), (&Value::Null, &json!({ "hz": 1_090_000_000, "rates": [2_000_000, 10_000_000], "centre": [1_090_000_000, 1_090_000_000] })));
    tune(&radio, json!({ "freq": 1_090_000_000 }));
    until(&frames, "an aircraft", |f| f["devices_need"].is_null() && f["devices"]["devices"].as_array().is_some_and(|d| !d.is_empty()));
}

/// What a made-up device does at each read, and what was done to it.
#[derive(Clone, Default)]
struct Fake {
    opened: Arc<AtomicUsize>,
    closed: Arc<AtomicUsize>,
    did: Arc<Mutex<Vec<String>>>,
    /// Samples a read gives; 0: nothing comes; more than a thousand and one: it says some were lost.
    gives: Arc<AtomicUsize>,
    refuses: Arc<AtomicUsize>,
    /// It waits for nothing, as a driver that has lost count of its buffers.
    races: Arc<AtomicBool>,
}
impl Fake {
    fn did(&self, what: String) -> Result<(), String> {
        self.did.lock().unwrap().push(what);
        Ok(())
    }
}
impl Source for Fake {
    fn rate(&mut self, rate: u32, _: f64) -> Result<(), String> { self.did(format!("rate {rate}")) }
    fn freq(&mut self, hz: i64) -> Result<(), String> {
        if self.refuses.load(SeqCst) > 0 { return Err("the device refused".into()); }
        self.did(format!("freq {hz}"))
    }
    fn manual(&mut self) -> Result<(), String> { self.did("manual".into()) }
    fn gain(&mut self, e: &str, db: i64) -> Result<(), String> { self.did(format!("{e} {db}")) }
    fn setting(&mut self, k: &str, v: &str) -> Result<(), String> { self.did(format!("{k} {v}")) }
    fn start(&mut self) -> Result<(), String> { self.did("start".into()) }
    fn stop(&mut self) -> Result<(), String> { self.did("stop".into()) }
    fn read(&mut self, into: &mut [C32]) -> Got {
        if !self.races.load(SeqCst) { std::thread::sleep(ms(4)); } // 8192 samples take 3.4 ms at 2.4 MS/s
        match self.gives.load(SeqCst) {
            0 => Got::Nothing,
            usize::MAX => Got::Lost(-4),
            n => Got::Samples(n.min(into.len())),
        }
    }
}
impl Drop for Fake {
    fn drop(&mut self) { self.closed.fetch_add(1, SeqCst); }
}
fn fake() -> (Radio, Fake) {
    let f = Fake::default();
    f.gives.store(8192, SeqCst);
    let mut made = f.clone();
    made.closed = Arc::default(); // it is never open itself
    let closed = f.closed.clone();
    let radio = Radio::new(set("rtlsdr", quick(), move || {
        if made.opened.fetch_add(1, SeqCst) == 100 { return Err("busy".into()); }
        let mut one = made.clone();
        one.closed = closed.clone();
        Ok(Box::new(one))
    }));
    (radio, f)
}

#[test]
fn the_device_is_open_only_while_somebody_reads() {
    let (radio, dev) = fake();
    assert_eq!((radio.health(), dev.opened.load(SeqCst)), (json!({ "ok": true, "streaming": false, "error": null }), 0));
    let (a, b) = (radio.read(Kind::Frames), radio.read(Kind::Iq));
    frame(&a);
    assert_eq!((radio.health()["streaming"].clone(), dev.opened.load(SeqCst)), (json!(true), 1), "one device for both");
    drop((a, b));
    std::thread::sleep(ms(50));
    let c = radio.read(Kind::Frames);
    frame(&c);
    assert_eq!(dev.opened.load(SeqCst), 1, "who comes back at once finds it open");
    drop(c);
    soon("it is let go of", || dev.closed.load(SeqCst) == 1 && radio.health()["streaming"] == false);
    assert_eq!(dev.did.lock().unwrap().join(", "), "rate 2400000, freq 98000000, manual, TUNER 30, biastee false, start, stop");
    frame(&radio.read(Kind::Frames));
    assert_eq!(dev.opened.load(SeqCst), 2);
}

/// The heads of the next blocks of a reader.
fn heads(r: &Reader, count: usize) -> Vec<Head> {
    (0..count).map(|_| split(&r.next(WAIT).expect("a block")).unwrap().0).collect()
}

#[test]
fn every_sample_of_sound_has_its_number_and_a_retune_begins_another_run() {
    let (radio, dev) = fake();
    tune(&radio, json!({ "listen": 98_100_000 }));
    let (frames, audio, iq) = (radio.read(Kind::Frames), radio.read(Kind::Audio), radio.read(Kind::Iq));
    let follow = |heads: &[Head], rate: u32| heads.windows(2).all(|w| w[0].run == w[1].run && step(&w[0], &w[1], rate).gap == 0 && w[0].at <= w[1].at);
    let before = heads(&audio, 5);
    assert!(follow(&before, 48_000) && follow(&heads(&iq, 3), 400_000), "{before:?}");
    // another station, another centre, another receiver: whatever was heard under the one is over, and the numbers begin again
    let mut runs = vec![before[0]];
    for update in [json!({ "freq": 98_200_000 }), json!({ "listen": 98_150_000 }), json!({ "mode": "nfm" }), json!({ "fft": 4096 })] {
        tune(&radio, update.clone());
        let was = runs[runs.len() - 1];
        let first = std::iter::repeat_with(|| heads(&audio, 1)[0]).find(|h| h.run != was.run).unwrap();
        assert!(first.run > was.run && first.first == 0 && first.at >= was.at, "{update}: {first:?}");
        runs.push(first);
    }
    let channel = std::iter::repeat_with(|| heads(&iq, 1)[0]).find(|h| h.run > runs[3].run).unwrap();
    assert_eq!(channel.first, 0, "and so do those of the channel's IQ");
    until(&frames, "the new centre", |f| f["freq"] == 98_200_000);
    // what changes neither leaves them as they are
    tune(&radio, json!({ "width": 12_500 }));
    let over = heads(&audio, 10);
    assert!(follow(&over, 48_000) && over[0].run == runs[4].run, "{over:?}");

    // a device that lost samples does not say how many: the numbers begin again, and the clock tells how long it was
    dev.gives.store(usize::MAX, SeqCst);
    soon("a loss is counted", || radio.state()["overflows"].as_u64() > Some(0));
    dev.gives.store(8192, SeqCst);
    let after = std::iter::repeat_with(|| heads(&audio, 1)[0]).find(|h| h.run != before[0].run).unwrap();
    assert!(after.run > before[0].run && after.first == 0 && after.at >= over[9].at, "{after:?}");
}

#[test]
fn a_radio_started_again_at_once_gives_another_run() {
    // the program ends and is there again within the same second: its first sample is not the one that is there already
    let runs: Vec<u64> = (0..3).map(|_| {
        let (radio, _dev) = fake();
        tune(&radio, json!({ "listen": 98_100_000 }));
        let first = heads(&radio.read(Kind::Audio), 1)[0];
        assert_eq!(first.first, 0);
        first.run
    }).collect();
    assert!(runs.windows(2).all(|w| w[0] < w[1]), "{runs:?}");
}

#[test]
fn a_piece_of_the_sound_is_given_again_until_nobody_listens() {
    let (radio, _dev) = fake();
    tune(&radio, json!({ "listen": 98_100_000 }));
    let (frames, audio) = (radio.read(Kind::Frames), radio.read(Kind::Audio));
    let blocks: Vec<Vec<u8>> = (0..5).map(|_| audio.next(WAIT).unwrap().to_vec()).collect();
    let (from, lost) = (split(&blocks[0]).unwrap().0, holes(&[blocks[0].clone(), blocks[4].clone()], 9));
    assert_eq!(lost.len(), 1);
    // the blocks, and where the numbers stand
    let given = |piece| { let mut there = radio.again(piece); let now = Head::read(&there.split_off(there.len() - HEAD)).unwrap(); (there, now) };
    let (there, now) = given(lost[0]);
    assert!(there == blocks[1..4].concat(), "the same blocks, bit for bit");
    assert!(now.run == from.run && now.count == 0 && now.first >= split(&blocks[4]).unwrap().0.end(), "{now:?}");
    assert!(given(Piece { run: from.run + 1, ..lost[0] }).0.is_empty(), "of another run it knows nothing");
    // nobody listens and the radio is still watched: the sound goes, and what nobody made has its numbers
    drop(audio);
    soon("the sound is let go of", || { frame(&frames); given(lost[0]).0.is_empty() });
    let back = heads(&radio.read(Kind::Audio), 1)[0];
    let away = step(&split(&blocks[4]).unwrap().0, &back, 48_000);
    // how many passed is the device's doing: on a busy machine this one gives fewer than the clock would have
    assert!(back.run == from.run && away.gap >= 48_000 / 50 && !away.about, "{away:?}");
}

#[test]
fn samples_the_radio_lost_are_a_gap_for_the_devices_heard() {
    let (radio, dev) = fake();
    tune(&radio, json!({ "freq": 433_900_000 }));
    let r = radio.read(Kind::Frames);
    let whole = until(&r, "the band read", |f| f["devices"]["gaps"].is_u64());
    assert_eq!((&whole["devices"]["gaps"], &whole["devices"]["missing_s"]), (&json!(0), &json!(0.0)));
    dev.gives.store(usize::MAX, SeqCst);
    soon("a loss is counted", || radio.state()["overflows"].as_u64() > Some(0));
    dev.gives.store(8192, SeqCst);
    let f = until(&r, "the gap", |f| f["devices"]["gaps"].as_u64() > Some(0));
    assert_eq!((&f["devices"]["gaps"], &f["devices"]["missing_s"]), (&json!(1), &json!(0.0)), "nobody knows how many are missing");
}

#[test]
fn a_radio_that_fails_says_so_and_is_tried_again() {
    let (radio, dev) = fake();
    let r = radio.read(Kind::Frames);
    frame(&r);
    dev.gives.store(usize::MAX, SeqCst);
    let f = until(&r, "the failure", |f| f["error"].is_string());
    assert_eq!(f, serde_json::from_str::<Value>(&wrong("the radio stopped sending samples")).unwrap());
    dev.gives.store(8192, SeqCst);
    until(&r, "a frame again", |f| f["db"].is_array());
    assert_eq!((radio.health()["error"].clone(), dev.opened.load(SeqCst) >= 2), (Value::Null, true));

    dev.refuses.store(1, SeqCst);
    tune(&radio, json!({ "freq": 99_000_000 }));
    until(&r, "the refusal", |f| f["error"] == "the device refused");
    soon("tries are counted", || radio.state()["retries"].as_u64() > Some(0));
    dev.refuses.store(0, SeqCst);
    until(&r, "the new frequency", |f| f["freq"] == 99_000_000);

    dev.opened.store(100, SeqCst);
    dev.gives.store(0, SeqCst);
    until(&r, "a device that does not open", |f| f["error"] == "busy");
    drop(r);
    soon("nobody waits for it", || radio.end(ms(1)));
}

#[test]
fn a_radio_that_gives_the_same_samples_again_is_opened_anew() {
    let (radio, dev) = fake();
    let r = radio.read(Kind::Frames);
    frame(&r);
    dev.races.store(true, SeqCst);
    until(&r, "it is noticed", |f| f["error"] == "the radio gave the same samples again: it is opened anew");
    dev.races.store(false, SeqCst);
    until(&r, "a frame again", |f| f["db"].is_array());
    assert!(dev.opened.load(SeqCst) >= 2 && dev.closed.load(SeqCst) >= 1);
}

#[test]
fn a_short_read_is_heard_and_not_shown() {
    let (radio, dev) = fake();
    dev.gives.store(1000, SeqCst);
    let r = radio.read(Kind::Frames);
    assert!(r.next(ms(300)).is_none(), "a spectrum needs a whole block");
    assert!(radio.health()["streaming"] == true && !radio.ready(WAIT).0, "it streams and shows nothing");
    dev.gives.store(8192, SeqCst);
    frame(&r);
    soon("ready", || radio.ready(WAIT).0);
}

#[test]
fn it_ends_when_told_even_while_somebody_reads() {
    let (radio, dev) = fake();
    let r = radio.read(Kind::Frames);
    frame(&r);
    assert!(radio.end(WAIT) && dev.closed.load(SeqCst) == 1);
    while r.next(Duration::ZERO).is_some() {}
    let late = radio.read(Kind::Frames);
    assert!(late.next(ms(50)).is_none() && dev.opened.load(SeqCst) == 1, "over is over");
}

#[test]
fn a_knob_turned_too_fast_is_told_and_nothing_of_it_is_kept() {
    let (radio, _) = fake();
    for n in 0..20 { tune(&radio, json!({ "freq": 98_000_000 + n })); }
    assert_eq!(radio.tune(&json!({ "freq": 99_000_000 })), Err(No::Often));
    assert!(matches!(radio.tune(&json!({ "freq": 0 })), Err(No::Wrong(_))));
    assert_eq!(radio.tuning()["freq"], 98_000_019);
    std::thread::sleep(ms(1010));
    tune(&radio, json!({ "freq": 99_000_000 }));
}

#[test]
fn it_says_who_it_is_and_what_is_plugged_in() {
    let times = Arc::new(AtomicUsize::new(0));
    let n = times.clone();
    let mut s = set("rtlsdr", quick(), || Err("never".into()));
    s.find = Box::new(move || { n.fetch_add(1, SeqCst); std::thread::sleep(ms(40)); if n.load(SeqCst) == 1 { Err("no library".into()) } else { Ok(json!([{ "driver": "rtlsdr" }])) } });
    s.scout = false;
    let radio = Radio::new(s);
    assert_eq!(radio.about(), json!({ "id": "t", "name": "RTL-SDR", "driver": "rtlsdr", "device": "RTL-SDR", "simulated": false, "frame": "frame/1", "tune_needs_token": false }));
    assert_eq!(radio.plugged(Duration::ZERO), json!([]), "it does not wait for a slow look");
    assert_eq!(radio.ready(WAIT), (false, json!({ "ok": false, "device": { "error": "no library" }, "streaming": false })));
    assert_eq!((radio.plugged(WAIT), times.load(SeqCst)), (json!([{ "error": "no library" }]), 1), "one look serves for a while");
    std::thread::sleep(ms(60));
    assert!(radio.ready(WAIT).0);
    let status = radio.status();
    assert_eq!((&status["driver"], &status["params"]["freq"], &status["limits"]["iq_rate"]), (&json!({ "id": "rtlsdr", "label": "RTL-SDR", "tested": true }), &json!(98_000_000), &json!(400_000)));
    let mut named = set("sim", quick(), || Err("never".into()));
    named.name = "Attic".into();
    assert_eq!(Radio::new(named).about()["name"], "Attic");
}

/// A tuning asks this first, so it must not wait for the look at what is plugged in, which a status does.
#[test]
fn the_switches_are_said_without_looking_anything_up() {
    let looks = Arc::new(AtomicUsize::new(0));
    let n = looks.clone();
    let mut s = set("rtlsdr", quick(), || Err("never".into()));
    s.find = Box::new(move || { n.fetch_add(1, SeqCst); Ok(json!([{ "driver": "rtlsdr" }])) });
    let radio = Radio::new(s);
    let said = radio.switches();
    assert_eq!((looks.load(SeqCst), &said["driver"]["id"]), (0, &json!("rtlsdr")));
    assert!(said["limits"]["switches"].as_array().is_some_and(|all| !all.is_empty()), "{said}");
    // and the settings it describes itself: a gate refuses one that stands in the status alone
    let status = radio.status();
    for at in ["/limits/switches", "/limits/params", "/params/switches", "/params/settings"] {
        assert_eq!(said.pointer(at), status.pointer(at), "{at}: the same as the status says");
    }
}

#[test]
fn without_the_scout_only_the_station_listened_to_is_named() {
    let mut s = set("sim", Times::default(), || Ok(Box::new(Air::shipped()?)));
    s.scout = false;
    let radio = Radio::new(s);
    tune(&radio, json!({ "freq": 98_500_000, "rate": 2_000_000 }));
    let frames = radio.read(Kind::Frames);
    let f = until(&frames, "a second of the band", |f| f["seq"].as_u64() > Some(12));
    assert_eq!(f["stations"], json!([]));
}

/// A device that is elsewhere 100 ms after it was told, and whose samples come 70 ms after they were
/// asked for: a carrier 200 kHz above the first frequency, silence at any other.
struct Late {
    hz: i64,
    was: i64,
    told: Instant,
}
impl Source for Late {
    fn rate(&mut self, _: u32, _: f64) -> Result<(), String> { Ok(()) }
    fn freq(&mut self, hz: i64) -> Result<(), String> {
        (self.was, self.hz, self.told) = (self.hz, hz, Instant::now());
        Ok(())
    }
    fn manual(&mut self) -> Result<(), String> { Ok(()) }
    fn gain(&mut self, _: &str, _: i64) -> Result<(), String> { Ok(()) }
    fn setting(&mut self, _: &str, _: &str) -> Result<(), String> { Ok(()) }
    fn start(&mut self) -> Result<(), String> { Ok(()) }
    fn stop(&mut self) -> Result<(), String> { Ok(()) }
    fn read(&mut self, into: &mut [C32]) -> Got {
        let on = if self.told.elapsed() < ms(100) { self.was } else { self.hz };
        let level = if on == 98_000_000 { 0.5 } else { 0.0 };
        for (n, s) in into.iter_mut().enumerate() {
            let at = std::f32::consts::TAU * 0.1 * (n % 10) as f32;
            *s = C32::new(level * at.cos(), level * at.sin());
        }
        std::thread::sleep(ms(70));
        Got::Samples(into.len())
    }
}
/// A job goes on only from the tuning its newest frame names (`expect`): a frame that named a later one would let it
/// undo what somebody has just tuned.
#[test]
fn a_job_begins_from_what_the_radio_starts_with_and_without_a_voltage() {
    let radio = Radio::new(set("rtlsdr", quick(), || Err("never".into())));
    tune(&radio, json!({ "freq": 98_000_000, "switches": { "biastee": true } }));
    assert_eq!(radio.status()["params"]["switches"]["biastee"], true);
    let now = radio.begin(&json!({ "gains": { "tuner": 20 }, "switches": { "biastee": true } }), &json!({ "freq": 433_920_000 })).unwrap();
    assert_eq!((&now["freq"], &now["switches"]["biastee"]), (&json!(433_920_000), &json!(false)), "{now}");
    assert!(matches!(radio.begin(&json!({}), &json!({ "switches": { "biastee": true } })), Err(No::Wrong(_))));
    assert_eq!(radio.status()["params"], now, "and what is refused changes nothing");
}

#[test]
fn a_frame_names_the_tuning_it_was_made_by_and_no_later_one() {
    let radio = Radio::new(set("sim", Times::default(), || Ok(Box::new(Late { hz: 0, was: 0, told: Instant::now() }))));
    let mut asked = std::collections::BTreeMap::new();
    let mut to = |hz: i64| {
        tune(&radio, json!({ "freq": hz, "rate": 2_000_000 }));
        asked.insert(radio.plan()["configuration"].as_u64().unwrap(), hz);
    };
    to(98_000_000);
    let frames = radio.read(Kind::Frames);
    let mut seen = vec![frame(&frames)];
    for n in 1..=8 {
        std::thread::sleep(ms(30)); // this radio reads for 70 ms, so the tuning comes in the middle of a read
        to(98_000_000 + n * 1_000_000);
        seen.push(frame(&frames));
    }
    seen.push(until(&frames, "the last band", |f| f["freq"] == 106_000_000));
    for f in seen {
        assert_eq!(f["freq"].as_i64(), asked.get(&f["configuration"].as_u64().unwrap()).copied(), "{asked:?}");
    }
}

#[test]
fn no_frame_shows_the_old_frequency_under_the_new_ones_name() {
    let radio = Radio::new(set("sim", Times::default(), || Ok(Box::new(Late { hz: 0, was: 0, told: Instant::now() }))));
    tune(&radio, json!({ "freq": 98_000_000, "rate": 2_000_000 }));
    let frames = radio.read(Kind::Frames);
    let carrier = |f: &Value| f["peaks"].as_array().unwrap().iter().any(|p| p["db"].as_f64() > Some(-20.0));
    until(&frames, "the carrier", |f| f["freq"] == 98_000_000 && carrier(f));
    tune(&radio, json!({ "freq": 100_000_000 }));
    let f = until(&frames, "the new frequency", |f| f["freq"] == 100_000_000);
    assert!(!carrier(&f), "{}", f["peaks"]);
}

/// The largest number in the samples of a piece.
fn loudest(bytes: &[u8]) -> i16 {
    bytes.chunks(2).map(|b| i16::from_le_bytes([b[0], b[1]]).saturating_abs()).max().unwrap()
}
#[test]
fn what_is_over_is_cut_out_and_a_retune_is_a_gap_in_it() {
    let radio = Radio::new(set("sim", Times::default(), || Ok(Box::new(Late { hz: 0, was: 0, told: Instant::now() }))));
    assert_eq!(radio.last(1.0).0.len(), 0);
    tune(&radio, json!({ "freq": 98_000_000, "rate": 2_000_000, "listen": 98_200_000 }));
    let _frames = radio.read(Kind::Frames);
    let held = |centre| radio.last(60.0).0.iter().filter(|p| p.block.centre == centre).count();
    soon("the carrier is kept", || held(98_200_000) >= 3);
    tune(&radio, json!({ "freq": 100_000_000, "listen": 100_200_000 }));
    soon("the new channel is kept", || held(100_200_000) >= 3);
    let (cut, at) = radio.last(60.0);
    assert!(waveglass_radio::engine::unix() - at < 5.0, "{at}");
    let of = |centre| cut.iter().filter(move |p| p.block.centre == centre);
    assert!(of(98_200_000).skip(1).all(|p| loudest(p.bytes()) > 10_000), "the carrier");
    assert!(of(100_200_000).all(|p| loudest(p.bytes()) < 50), "nothing of the old frequency is under the new one");
    let missing = of(100_200_000).next().unwrap().join;
    assert!(matches!(missing, Join::Retuned(n) if n > 0), "{missing:?}");
    assert!(cut.iter().skip(1).filter(|p| p.join != missing).all(|p| p.join == Join::Next));
    // a cut is as long as asked for, to the sample
    let samples = |s| radio.last(s).0.iter().map(|p| p.block.count).sum::<u32>();
    assert_eq!((samples(0.0125), samples(0.0), samples(-1.0)), (5_000, 0, 0));
}

/// A receiver of symbols runs for whoever sees the frames, its points go with them, and a listener gets nothing.
#[test]
fn points_go_with_the_frames_and_make_no_sound() {
    let radio = air(Times::default());
    tune(&radio, json!({ "freq": 1_296_500_000_i64, "rate": 2_000_000, "listen": 1_296_200_000_i64, "mode": "qpsk" }));
    let frames = radio.read(Kind::Frames);
    let f = until(&frames, "a receiver that holds: the first frame that says locked is still finding the points", |f| f["channel"]["symbols"]["locked"] == true && f["channel"]["symbols"]["evm"].as_f64().is_some_and(|e| e < 0.15) && f["channel"]["symbols"]["points"].as_array().unwrap().len() == 512);
    let s = &f["channel"]["symbols"];
    assert!((s["rate"].as_f64().unwrap() - 4_800.0).abs() < 5.0 && s["carrier"].as_f64().unwrap().abs() < 20.0, "{s}");
    assert_eq!((&f["mode"], &f["channel"]["bandwidth"]), (&json!("qpsk"), &json!(6_480)));
    let audio = radio.read(Kind::Audio);
    assert!(audio.next(ms(400)).is_none(), "points are not sound");
    let told = tune(&radio, json!({ "parameters": { "symbol-rate": 9_600 } }));
    assert_eq!((&told["parameters"]["symbol-rate"], &told["width"]), (&json!(9_600), &Value::Null));
    until(&frames, "another receiver, which finds no 9600 there", |f| f["channel"]["bandwidth"] == 12_960 && f["channel"]["symbols"]["locked"] == false);
    tune(&radio, json!({ "mode": "nfm" }));
    until(&frames, "no symbols", |f| f["mode"] == "nfm" && f["channel"]["symbols"].is_null() && !f["channel"].is_null());
}

/// A driver with buffers of its own, as SoapyHackRF and SoapyRTLSDR have them: the radio fills one after another
/// whether or not anybody reads, 15 full ones wait, another frequency empties none, and one that is not read in
/// time takes the place of the oldest and is told as a loss. A carrier 200 kHz above 98 MHz, silence elsewhere;
/// for 50 ms after it was told the radio is where it was.
struct Buffered(Arc<Mutex<Ring>>);
struct Ring {
    rate: u64,
    began: Instant,
    /// How long its reader is held up as it asks for another frequency, once.
    stall: Duration,
    /// The same as it reads the first time after that.
    again: Duration,
    /// From which sample it stood at which frequency.
    stood: Vec<(u64, i64)>,
    /// The next sample to be read, and how many a reader got; told once that some were lost.
    next: u64,
    lost: u64,
    said: u64,
    /// It never says that it has none left, as where the reader is slower than the radio.
    endless: bool,
}
const BUFFER: u64 = 131_072;
impl Ring {
    fn new(rate: u64) -> Arc<Mutex<Self>> {
        Arc::new(Mutex::new(Self { rate, began: Instant::now(), stall: ms(0), again: ms(0), stood: Vec::new(), next: 0, lost: 0, said: 0, endless: false }))
    }
    fn made(&self) -> u64 {
        (self.began.elapsed().as_nanos() * u128::from(self.rate) / 1_000_000_000) as u64
    }
    /// Up to `into.len()` samples of the buffer that is read; None while it is not full.
    fn give(&mut self, into: &mut [C32]) -> Option<Got> {
        let full = self.made() / BUFFER;
        let oldest = full.saturating_sub(15) * BUFFER;
        if self.next < oldest {
            self.lost += oldest - self.next;
            self.next = oldest;
            self.said += 1;
            return Some(Got::Lost(-4));
        }
        let end = (self.next / BUFFER + 1) * BUFFER;
        if end > full * BUFFER { return None; }
        let n = into.len().min((end - self.next) as usize);
        for (s, at) in into[..n].iter_mut().zip(self.next..) {
            let hz = self.stood.iter().rev().find(|(from, _)| *from <= at).map_or(0, |(_, hz)| *hz);
            let turn = std::f32::consts::TAU * 0.1 * (at % 10) as f32;
            *s = if hz == 98_000_000 { C32::new(0.5 * turn.cos(), 0.5 * turn.sin()) } else { C32::new(0.0, 0.0) };
        }
        self.next += n as u64;
        Some(Got::Samples(n))
    }
}
impl Source for Buffered {
    fn rate(&mut self, _: u32, _: f64) -> Result<(), String> { Ok(()) }
    fn freq(&mut self, hz: i64) -> Result<(), String> {
        let stall = std::mem::take(&mut self.0.lock().unwrap().stall);
        std::thread::sleep(stall);
        let mut r = self.0.lock().unwrap();
        let from = if r.stood.is_empty() { 0 } else { r.made() + r.rate / 20 };
        r.stood.push((from, hz));
        Ok(())
    }
    fn manual(&mut self) -> Result<(), String> { Ok(()) }
    fn gain(&mut self, _: &str, _: i64) -> Result<(), String> { Ok(()) }
    fn setting(&mut self, _: &str, _: &str) -> Result<(), String> { Ok(()) }
    fn start(&mut self) -> Result<(), String> {
        let mut r = self.0.lock().unwrap();
        (r.began, r.next) = (Instant::now(), 0);
        Ok(())
    }
    fn stop(&mut self) -> Result<(), String> { Ok(()) }
    fn read(&mut self, into: &mut [C32]) -> Got {
        let again = { let mut r = self.0.lock().unwrap(); if r.stood.len() > 1 { std::mem::take(&mut r.again) } else { ms(0) } };
        std::thread::sleep(again);
        loop {
            if let Some(got) = self.0.lock().unwrap().give(into) { return got; }
            std::thread::sleep(ms(1));
        }
    }
    fn held(&mut self, into: &mut [C32]) -> Got {
        let mut r = self.0.lock().unwrap();
        r.give(into).unwrap_or(if r.endless { Got::Samples(into.len()) } else { Got::Nothing })
    }
    fn buffer(&self) -> usize { BUFFER as usize }
}
/// The page's radio on USB had it first: a thread that was held up found the driver's buffers full of the frequency
/// before, and gave them out as the new one.
#[test]
fn what_the_driver_still_holds_of_the_old_frequency_is_not_given_out_as_the_new_one() {
    // at 1.2 MS/s one buffer lasts nearly as long as the radio settles; 1300 ms are more than 15 buffers at 2 MS/s
    for (rate, stall, again) in [(2_000_000, 0, 0), (2_000_000, 500, 0), (2_000_000, 0, 400), (2_000_000, 500, 400), (2_000_000, 1300, 0), (8_000_000, 200, 0), (1_200_000, 0, 0)] {
        let ring = Ring::new(rate);
        let dev = ring.clone();
        let radio = Radio::new(set(if rate == 1_200_000 { "rtlsdr" } else { "sim" }, Times::default(), move || Ok(Box::new(Buffered(dev.clone())))));
        tune(&radio, json!({ "freq": 98_000_000, "rate": rate, "listen": 98_200_000 }));
        let frames = radio.read(Kind::Frames);
        let carrier = |f: &Value| f["peaks"].as_array().unwrap().iter().any(|p| p["db"].as_f64() > Some(-20.0));
        until(&frames, "the carrier", |f| carrier(f) && f["seq"].as_u64() > Some(3));
        { let mut r = ring.lock().unwrap(); (r.stall, r.again) = (ms(stall), ms(again)); }
        tune(&radio, json!({ "freq": 100_000_000, "listen": 100_200_000 }));
        let what = format!("{rate} samples a second, held up {stall} ms before it and {again} ms after");
        let f = until(&frames, "the new frequency", |f| f["freq"] == 100_000_000);
        assert!(!carrier(&f), "{what}: a frame of the old frequency, {}", f["peaks"]);
        let held = || radio.last(60.0).0.into_iter().filter(|p| p.block.centre == 100_200_000).collect::<Vec<_>>();
        soon("the new channel is kept", || held().len() >= 10);
        let cut = held();
        let loud: Vec<_> = cut.iter().map(|p| loudest(p.bytes())).filter(|l| *l > 50).collect();
        assert!(loud.is_empty(), "{what}: {} of {} pieces hold the old frequency", loud.len(), cut.len());

        // and what was passed over is counted: the pieces are numbered as the radio made them
        let was = ring.lock().unwrap().next;
        let end = held().last().unwrap().block.end() * (rate / 400_000);
        let r = ring.lock().unwrap();
        assert_eq!(radio.state()["overflows"], r.said, "{what}");
        assert_eq!(r.said > 0, stall > 1000, "{what}");
        if r.said == 0 {
            assert!(end <= r.next && end + 65_536 + 8_000 * rate / 400_000 >= was, "{what}: {end} of {was} to {}", r.next);
        }
    }
}

#[test]
fn a_gain_alone_passes_over_nothing() {
    let ring = Ring::new(2_000_000);
    let radio = Radio::new(set("sim", Times::default(), move || Ok(Box::new(Buffered(ring.clone())))));
    tune(&radio, json!({ "freq": 98_000_000, "rate": 2_000_000, "listen": 98_200_000 }));
    let _frames = radio.read(Kind::Frames);
    let pieces = || radio.last(60.0).0;
    soon("the channel is kept", || pieces().len() >= 5);
    tune(&radio, json!({ "gains": { "lna": 8 } }));
    let n = pieces().len();
    soon("it goes on", || pieces().len() >= n + 20);
    assert!(pieces().iter().skip(1).all(|p| p.join == Join::Next));
}

#[test]
fn a_driver_that_never_runs_empty_holds_a_retune_up_no_longer_than_it_can_hold_samples() {
    let ring = Ring::new(2_000_000);
    ring.lock().unwrap().endless = true;
    let dev = ring.clone();
    let radio = Radio::new(set("sim", Times::default(), move || Ok(Box::new(Buffered(dev.clone())))));
    tune(&radio, json!({ "freq": 98_000_000, "rate": 2_000_000 }));
    let frames = radio.read(Kind::Frames);
    frame(&frames);
    tune(&radio, json!({ "freq": 100_000_000 }));
    until(&frames, "the new frequency", |f| f["freq"] == 100_000_000);
}

/// A package installed while the radio runs is received at the next tuning, and what is refused changes nothing.
#[test]
fn a_profile_installed_while_it_runs_is_received() {
    use waveglass_profile::{shipped, Package, Registry};
    let with = |own: Vec<Value>| {
        let ours = shipped().into_iter().map(|(file, v)| Package { origin: "shipped".into(), file, record: Ok(v) });
        Registry::new("test", ours.chain(own.into_iter().map(|v| Package { origin: "test".into(), file: "own".into(), record: Ok(v) })).collect()).unwrap()
    };
    let narrow = json!({ "schema": 1, "host": 1, "id": "local.profile.narrow", "version": "1.0.0", "label": "Narrow voice", "short": "N", "about": "Voice.", "group": [],
        "compose": { "receiver": { "block": "waveglass.block.receiver.fm-voice" } }, "parameters": { "width": { "default": 6000 }, "deviation": { "default": 2500 } }, "presentation": { "step": 6250, "stay": 30, "occupied": 12500, "dc_guard": 0 } });
    let radio = Radio::new(set("sim", Times::default(), || Ok(Box::new(Air::shipped()?))));
    let (frames, audio) = (radio.read(Kind::Frames), radio.read(Kind::Audio));
    tune(&radio, json!({ "freq": 446_000_000, "rate": 2_000_000, "listen": 446_056_250, "mode": "nfm" }));
    until(&frames, "the shipped one", |f| f["mode"] == "nfm" && f["channel"]["bandwidth"] == 12_000);
    let before = radio.profiles().revision().to_owned();
    assert!(matches!(radio.tune(&json!({ "profile": "local.profile.narrow" })), Err(No::Wrong(w)) if w.refusals[0].code == "unknown_profile"));
    radio.install(with(vec![narrow])).unwrap();
    assert_ne!(radio.profiles().revision(), before);
    let old = radio.plan();
    assert_eq!((&old["plan"]["registry"], &old["plan"]["profile"]), (&json!(before), &json!("waveglass.profile.analog.fm.voice")), "what runs stays as it was built");
    let at = old["configuration"].as_u64().unwrap();
    // what a request would come to is said, and nothing is tuned
    let next = |update: Value| radio.preview(&update);
    assert_eq!(next(json!({})).unwrap()["restarts"], false);
    let would = next(json!({ "profile": "local.profile.narrow" })).unwrap();
    assert_eq!((&would["restarts"], &would["plan"]["parameters"]["width"]["value"]), (&json!(true), &json!(6000)), "{would}");
    assert!(matches!(next(json!({ "mode": "ssb" })), Err(No::Wrong(_))));
    assert_eq!(radio.plan(), old);
    assert!(matches!(radio.tune(&json!({ "mode": "am", "expect": at - 1 })), Err(No::Stale(now)) if now == at));
    let said = radio.tune(&json!({ "profile": "local.profile.narrow", "expect": at })).unwrap();
    assert_eq!((radio.plan()["configuration"].as_u64(), &said["parameters"]["deviation"]), (Some(at + 1), &json!(2500)));
    assert_eq!(radio.tune(&said).unwrap(), said, "what a radio answers can be sent back to it");
    let f = until(&frames, "the new one", |f| f["profile"] == "local.profile.narrow" && f["channel"]["bandwidth"] == 6_000);
    assert_eq!((&f["mode"], f["configuration"].as_u64()), (&json!("local.profile.narrow"), Some(at + 2)));
    assert!(audio.next(WAIT).is_some(), "the new one is heard");
    // its package cannot go while it is what runs
    assert_eq!(radio.install(with(vec![])).unwrap_err().refusals[0].code, "unknown_profile");
    assert!(radio.profiles().profile("local.profile.narrow").is_ok());
    // a band only looked at: the audio stops, the picture goes on
    tune(&radio, json!({ "profile": "waveglass.profile.analysis.spectrum" }));
    until(&frames, "only a look", |f| f["profile"] == "waveglass.profile.analysis.spectrum");
    soon("what was already received is played out, then nothing", || audio.next(ms(200)).is_none());
    frame(&frames);
    assert!(audio.next(ms(200)).is_none(), "the audio stays silent while the picture goes on");
    radio.install(with(vec![])).unwrap();
}

/// A supply of eight lines 141 kHz apart, a lone carrier and a voice: only the lines are a row, and not at once.
#[test]
fn channels_of_a_band_are_told_by_its_own_raster() {
    // CB, 10 kHz apart by the plan and received as NFM, whose own step is 12.5 kHz: every ninth channel, always on
    let stations: Vec<Value> = (0..8).map(|k| json!({ "name": format!("channel {k}"), "kind": "carrier", "mhz": 26.565 + f64::from(k) * 0.09, "dbfs": -50.0 })).collect();
    let radio = Radio::new(set("sim", Times::default(), move || Ok(Box::new(Air::new(&json!({ "stations": stations }), &json!({}))?))));
    tune(&radio, json!({ "freq": 26_985_000, "rate": 2_000_000, "mode": "nfm" }));
    let frames = radio.read(Kind::Frames);
    let f = until(&frames, "judged", |f| f["freq"] == 26_985_000 && !f["interference"].is_null());
    assert_eq!(f["interference"], json!([]));
    assert!(f["peaks"].as_array().unwrap().len() >= 8, "{}", f["peaks"]);
}
#[test]
fn a_row_of_bare_lines_is_told_from_stations() {
    let mut stations: Vec<Value> = (0..8).map(|k| json!({ "name": format!("line {k}"), "kind": "carrier", "mhz": 144.607 + f64::from(k) * 0.141, "dbfs": -50.0 })).collect();
    stations.push(json!({ "name": "a carrier", "kind": "carrier", "mhz": 145.7, "dbfs": -45.0 }));
    stations.push(json!({ "name": "a voice", "kind": "nfm", "mhz": 145.8, "dbfs": -40.0, "tone_hz": 700 }));
    let radio = Radio::new(set("sim", Times::default(), move || Ok(Box::new(Air::new(&json!({ "stations": stations }), &json!({}))?))));
    tune(&radio, json!({ "freq": 145_100_000, "rate": 2_000_000, "mode": "nfm" }));
    let frames = radio.read(Kind::Frames);
    let first = until(&frames, "the first peaks", |f| f["freq"] == 145_100_000 && f["peaks"].as_array().is_some_and(|p| !p.is_empty()));
    assert!(first["interference"].is_null() && first["peaks"][0]["interference"].is_null(), "it has not looked long enough: {}", first["peaks"]);
    let f = until(&frames, "the row", |f| f["interference"][0]["at"].as_array().is_some_and(|at| at.len() == 8));
    let row = &f["interference"][0];
    assert!((row["spacing"].as_i64().unwrap() - 141_000).abs() < 600 && row["coarse"] == false && row["why"].as_str().unwrap().ends_with("looks like interference"), "{row}");
    let said = |mhz: f64| f["peaks"].as_array().unwrap().iter().find(|p| (p["hz"].as_f64().unwrap() - mhz * 1e6).abs() < 5e3).unwrap_or_else(|| panic!("no peak at {mhz}"))["interference"].clone();
    assert_eq!((said(145.03), said(145.7), said(145.8)), (json!(true), json!(false), json!(false)));
    // twice the span and more: a channel is no wider than a bin, and it says that it cannot tell
    tune(&radio, json!({ "rate": 8_000_000 }));
    let f = until(&frames, "a new band, not judged", |f| f["rate"] == 8_000_000);
    assert!(f["interference"].is_null());
}

/// What a test keeps: the correction by the device, and what is plugged in now; `Err` refuses to keep or to read.
#[derive(Clone, Default)]
struct Drawer(Arc<Mutex<(String, std::collections::BTreeMap<String, i64>, Option<String>)>>);
impl crystal::Kept for Drawer {
    fn which(&self, look: &dyn Fn() -> Value) -> String {
        assert_eq!(look()[0]["driver"], "fake");
        self.0.lock().unwrap().0.clone()
    }
    fn read(&self, which: &str) -> Result<i64, String> {
        let d = self.0.lock().unwrap();
        d.2.clone().map_or_else(|| Ok(d.1.get(which).copied().unwrap_or(0)), Err)
    }
    fn write(&self, which: &str, by: i64) -> Result<(), String> {
        let mut d = self.0.lock().unwrap();
        d.1.insert(which.to_owned(), by);
        d.2.clone().map_or(Ok(()), Err)
    }
}
/// A radio of the made up device whose corrections are kept in the drawer, and what the device was asked for.
fn corrected(drawer: &Drawer) -> (Radio, Fake) {
    let f = Fake::default();
    f.gives.store(8192, SeqCst);
    let one = f.clone();
    let made = set("rtlsdr", quick(), move || {
        one.opened.fetch_add(1, SeqCst);
        let own = Fake { opened: one.opened.clone(), closed: one.closed.clone(), did: one.did.clone(), gives: one.gives.clone(), refuses: one.refuses.clone(), races: one.races.clone() };
        Ok(Box::new(own))
    });
    (Radio::new(Settings { crystals: Box::new(drawer.clone()), ..made }), f)
}
fn centres(f: &Fake) -> Vec<String> {
    f.did.lock().unwrap().iter().filter_map(|d| d.strip_prefix("freq ").map(str::to_owned)).collect()
}

#[test]
fn the_correction_is_the_devices_and_only_what_the_device_is_asked_for_has_it() {
    let drawer = Drawer::default();
    { let mut d = drawer.0.lock().unwrap(); d.0 = "a".into(); d.1.insert("b".into(), -1_500); }
    let (radio, dev) = corrected(&drawer);
    assert_eq!((&radio.tuning()["ppm"], &radio.status()["limits"]["ppm"]["by"]), (&json!(0.0), &json!("waveglass")));
    let frames = radio.read(Kind::Frames);
    frame(&frames);
    let said = tune(&radio, json!({ "ppm": 20 }));
    assert_eq!((&said["ppm"], &said["freq"]), (&json!(20.0), &json!(98_000_000)));
    soon("the device is asked anew", || centres(&dev) == ["98000000", "98001960"]);
    soon("it is kept", || radio.state()["crystal"] == json!({ "kept": true, "error": null }));
    assert_eq!(drawer.0.lock().unwrap().1["a"], 20_000);
    // another centre is corrected too, once, and everything that is told has the true one
    tune(&radio, json!({ "freq": 100_000_000 }));
    let f = until(&frames, "the new centre", |f| f["freq"] == 100_000_000);
    assert_eq!((centres(&dev).last().unwrap().as_str(), f["rate"].as_i64()), ("100002000", Some(2_400_000)));
    // a gain asks for no centre; a job, which starts from the driver's defaults, leaves the device its correction
    tune(&radio, json!({ "gains": { "tuner": 8 } }));
    let job = radio.begin(&json!({}), &json!({ "freq": 200_000_000 })).unwrap();
    assert_eq!(job["ppm"], json!(20.0));
    until(&frames, "the job's centre", |f| f["freq"] == 200_000_000);
    assert_eq!(centres(&dev), ["98000000", "98001960", "100002000", "200004000"]);
    // a job may not bring one, and none that is no crystal's is taken
    assert!(matches!(radio.begin(&json!({}), &json!({ "ppm": 3 })), Err(No::Wrong(_))));
    for bad in [json!(201), json!(-200.6), json!("much"), json!(null)] {
        assert!(matches!(radio.tune(&json!({ "ppm": bad })), Err(No::Wrong(no)) if no.field == "ppm"), "{bad}");
        assert!(matches!(radio.preview(&json!({ "ppm": bad })), Err(No::Wrong(_))));
    }
    assert_eq!(radio.preview(&json!({ "ppm": 3 })).unwrap()["restarts"], false);
    assert_eq!(radio.tuning()["ppm"], 20.0, "a look changes nothing");
    drop(frames);
    soon("it is let go of", || radio.health()["streaming"] == false && dev.closed.load(SeqCst) == 1);

    // another device in its place has its own; the first has kept its
    drawer.0.lock().unwrap().0 = "b".into();
    frame(&radio.read(Kind::Frames));
    assert_eq!((&radio.tuning()["ppm"], centres(&dev).last().unwrap().as_str()), (&json!(-1.5), "199999700"));
    soon("it is let go of again", || radio.health()["streaming"] == false && dev.closed.load(SeqCst) == 2);
    drawer.0.lock().unwrap().0 = "a".into();
    frame(&radio.read(Kind::Frames));
    assert_eq!(radio.tuning()["ppm"], 20.0);
}

#[test]
fn a_correction_said_while_nobody_listens_is_kept_and_one_that_cannot_be_is_told() {
    let drawer = Drawer::default();
    let (radio, dev) = corrected(&drawer);
    drawer.0.lock().unwrap().1.insert(String::new(), 7_000);
    assert_eq!(radio.status()["params"]["ppm"], 7.0, "what is kept is told before the device is opened");
    assert_eq!(dev.opened.load(SeqCst), 0);
    tune(&radio, json!({ "ppm": -3.25 }));
    soon("it is kept", || drawer.0.lock().unwrap().1[""] == -3_250);
    soon("and the device let go of", || dev.closed.load(SeqCst) == 1 && radio.health()["streaming"] == false);
    drawer.0.lock().unwrap().2 = Some("the disk is full".into());
    tune(&radio, json!({ "ppm": 1 }));
    soon("why it is not kept", || radio.state()["crystal"] == json!({ "kept": false, "error": "the disk is full" }));
    assert_eq!(radio.tuning()["ppm"], 1.0, "it holds all the same");

    // nobody knows what is kept of a new device: it goes uncorrected, and that is told
    let (new, _dev) = corrected(&drawer);
    let status = new.status();
    assert_eq!((&status["params"]["ppm"], &status["radio"]["crystal"]["error"]), (&json!(0.0), &json!("the disk is full")));
    // one said before anything was opened stands before the one kept
    let (other, _dev) = corrected(&Drawer(Arc::new(Mutex::new((String::new(), [(String::new(), 9_000)].into(), None)))));
    tune(&other, json!({ "ppm": 2 }));
    soon("it is kept", || other.state()["crystal"]["kept"] == true);
    assert_eq!(other.tuning()["ppm"], 2.0);
}

#[test]
fn a_station_stands_beside_its_place_by_the_correction_of_a_radio_that_needs_none() {
    let radio = air(quick());
    let frames = radio.read(Kind::Frames);
    // the beacon of 144.8 MHz, a carrier alone; the simulated air has a true crystal, so 50 ppm move it by 7240 Hz
    let shown = |f: &Value, off: f64| f["freq"] == 144_500_000 && f["peaks"].as_array().unwrap().iter().any(|p| (p["hz"].as_f64().unwrap() - 144.8e6 - off).abs() < 2_000.0);
    tune(&radio, json!({ "freq": 144_500_000, "rate": 2_000_000 }));
    until(&frames, "the beacon in its place", |f| shown(f, 0.0));
    tune(&radio, json!({ "ppm": 50 }));
    until(&frames, "the beacon lower, as the device stands higher", |f| shown(f, -7_240.0) && !shown(f, 0.0));
    tune(&radio, json!({ "ppm": -50 }));
    until(&frames, "and higher the other way", |f| shown(f, 7_240.0));
}
