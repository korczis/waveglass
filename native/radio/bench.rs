//! What a shared radio costs: one line a figure, by the module it is of. `--check` refuses a figure past
//! its bound; the bounds leave a loaded CI runner room and still catch a tenfold loss.
#[path = "tests/no_radio/mod.rs"]
mod no_radio;

use std::collections::VecDeque;
use std::hint::black_box;
use std::process::Command;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass_dsp::C32;
use waveglass_radio::crystal;
use waveglass_radio::engine::{Kind, Radio, Settings, Times};
use waveglass_radio::fan::push;
use waveglass_radio::soapy::Soapy;
use waveglass_radio::source::{configure, Air, Got, Source};
use waveglass_radio::tuning::Record;

/// Microseconds a call, the fastest of seven runs: the others measure the machine's other work.
fn micros(n: usize, mut run: impl FnMut()) -> f64 {
    (0..7).map(|_| {
        let t = Instant::now();
        (0..n).for_each(|_| run());
        t.elapsed().as_secs_f64() * 1e6 / n as f64
    }).fold(f64::INFINITY, f64::min)
}

/// A second of the simulated air, given as fast as it is taken.
struct Kept(Vec<C32>, usize, std::sync::mpsc::Sender<Instant>);
impl Source for Kept {
    fn rate(&mut self, _: u32, _: f64) -> Result<(), String> { Ok(()) }
    fn freq(&mut self, _: i64) -> Result<(), String> { Ok(()) }
    fn manual(&mut self) -> Result<(), String> { Ok(()) }
    fn gain(&mut self, _: &str, _: i64) -> Result<(), String> { Ok(()) }
    fn setting(&mut self, _: &str, _: &str) -> Result<(), String> { Ok(()) }
    fn start(&mut self) -> Result<(), String> { Ok(()) }
    fn stop(&mut self) -> Result<(), String> { Ok(()) }
    fn read(&mut self, into: &mut [C32]) -> Got {
        let _ = self.2.send(Instant::now());
        if self.1 + into.len() > self.0.len() {
            std::thread::sleep(Duration::from_millis(5));
            return Got::Nothing;
        }
        into.copy_from_slice(&self.0[self.1..self.1 + into.len()]);
        self.1 += into.len();
        Got::Samples(into.len())
    }
}

fn main() {
    let check = std::env::args().any(|a| a == "--check");
    let mut wrong = 0;
    let mut figure = |name: &str, value: f64, unit: &str, bound: f64| {
        println!("{name}: {value:.2} {unit}{}", if value <= bound { "" } else { "  <- past its bound" });
        wrong += i32::from(value > bound);
    };
    let read = |text: &str| -> Value { serde_json::from_str(text).expect("a record") };
    let record = Record::read(&read(include_str!("../../drivers/sim.json"))).expect("a record");
    let ask = json!({ "freq": 98_500_000, "listen": 99_100_000, "gains": { "lna": 16 } });
    // The engine holds one registry for a request. Construction has its own gate in profile/bench.rs.
    let profiles = waveglass_profile::Registry::shipped();
    figure("native/radio/tuning.rs: a request checked", micros(2000, || {
        black_box(record.tune(&record.defaults(&profiles), black_box(&ask), &profiles)
            .expect("it is taken"));
    }), "us", 50.0);
    let mut queue = VecDeque::new();
    figure("native/radio/fan.rs: an item into a full queue", micros(100_000, || push(black_box(&mut queue), 64, 1)), "us", 1.0);

    figure("native/radio/crystal.rs: a centre corrected", micros(100_000, || { black_box(crystal::hardware(black_box(1_090_000_000), black_box(-37_250))); }), "us", 1.0);

    let mut air = Air::shipped().expect("the air");
    let t = record.tune(&record.defaults(&profiles), &ask, &profiles).expect("a tuning");
    configure(&mut air, &record, &t, None).expect("it is set");
    figure("native/radio/source.rs: a tuning set", micros(200, || configure(&mut air, &record, &t, None).expect("it is set")), "us", 500.0);

    // everything at once: frames, names, audio with RDS and the channel's IQ, off a second at 8 MS/s
    let mut iq = vec![C32::new(0.0, 0.0); 8_000_000];
    iq.chunks_mut(80_000).for_each(|b| { air.read(b); });
    let (sent, came) = std::sync::mpsc::channel();
    let samples = std::sync::Mutex::new(Some((iq, sent)));
    let radio = Radio::new(Settings { id: "b".into(), name: String::new(), record, profiles: waveglass_profile::Registry::shipped(), find: Box::new(|| Ok(json!([]))), crystals: Box::new(crystal::Nowhere), scout: true, keep: 48_000_000, times: Times::default(),
        rules: |_| None,
        protocols: read(include_str!("../../server/protocols.json"))["protocols"].as_array().cloned().unwrap_or_default(),
        open: Box::new(move || { let (iq, sent) = samples.lock().ok().and_then(|mut s| s.take()).ok_or("once")?; Ok(Box::new(Kept(iq, 0, sent)) as Box<dyn Source>) }) });
    radio.tune(&ask).expect("it is taken");
    let readers = [Kind::Smooth, Kind::Audio, Kind::Iq].map(|k| radio.read(k));
    let reads: Vec<Instant> = came.iter().take(8_000_000 / 32_768 + 1).collect();
    figure("native/radio/engine.rs: a second of 8 MS/s for every kind of reader", (reads[reads.len() - 1] - reads[0]).as_secs_f64() * 1e3, "ms", 800.0);
    drop(readers);
    radio.end(Duration::from_secs(5));

    let lib = std::env::temp_dir().join(format!("waveglass-bench-soapy-{}.so", std::process::id()));
    let made = Command::new("cc").args(["-shared", "-fPIC", "-w", "-O2", "-o"]).arg(&lib).arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/soapy.c")).arg("-lm").status();
    assert!(made.is_ok_and(|s| s.success()), "cc makes the library");
    let mut dev = Soapy::load(&lib.display().to_string()).and_then(|s| s.open("driver=fake")).expect("it opens");
    dev.start().expect("it starts");
    let mut few = vec![C32::new(0.0, 0.0); 512];
    figure("native/radio/soapy.rs: a read over the C interface", micros(20_000, || { dev.read(&mut few); }), "us", 100.0);
    let _ = std::fs::remove_file(lib);
    // lib.rs only names the modules: native/radio/lib.rs has nothing to measure
    std::process::exit(if check { wrong } else { 0 });
}
