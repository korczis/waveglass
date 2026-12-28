//! What the devices cost and how many are read: one line a figure. `--check` refuses a figure past
//! its bound (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss.
use std::time::Instant;

use algoglyph_kernels::dsp::synth::{Aircraft, Keyer, Keyers, Squitters};
use algoglyph_kernels::dsp::C32;
use serde_json::Value;
use spectrum_core::block::{Block, Format};
use waveglass_dsp::devices::{protocol, Devices};
use waveglass_dsp::recording::{self, Given};
use waveglass_dsp::{rds_code, sim::Sim};

const RATE: u32 = 2_000_000;
const CENTRE: f64 = 434_000_000.0;
/// A burst every so often, for this long.
const EVERY_S: f64 = 1.5;
const SECONDS: usize = 30;

/// A block of a stream that lost nothing: its last sample is the `end`th.
fn part(rate: u32, centre: f64, end: usize, iq: &[C32]) -> Block {
    Block { source: 0, epoch: 0, first: (end - iq.len()) as u64, count: iq.len() as u32, rate, centre: centre as i64, format: Format::F32 }
}

fn main() {
    let all: Value = serde_json::from_str(include_str!("../server/protocols.json")).expect("the records are JSON");
    let records = all["protocols"].as_array().expect("a list of records").clone();
    let mut wrong = 0;
    let mut figure = |name: &str, value: f64, unit: &str, holds: bool| {
        println!("{name}: {value:.2} {unit}{}", if holds { "" } else { "  <- past its bound" });
        wrong += usize::from(!holds);
    };
    for r in records.iter().filter(|r| r["radio"]["kind"] == "ook") {
        let id = r["id"].as_str().expect("a record has a name");
        let runs: Vec<f32> = protocol::encode(r, &r["example"]["values"]).expect("an example encodes")["runs"]
            .as_array().expect("runs").iter().filter_map(Value::as_f64).map(|x| x as f32).collect();
        // 12 dB over the noise of the 200 kHz about it, the receiver's own floor for a weak device; and for the chip
        // with the longest press 3 dB, where noise breaks many bursts: one splinter took its clock and the whole press
        for (db, least) in [(12, 0.9), (3, 0.8)].into_iter().take(if id == "ht6p20" { 2 } else { 1 }) {
            let mut band = Keyers::new(f64::from(RATE));
            assert!(band.add(Keyer { hz: -80_000.0, level_db: -40.0, runs: runs.clone(), first_s: 0.05, every_s: EVERY_S }));
            band.set_noise(-30.0 - f64::from(db), 5);
            let mut d = Devices::new(RATE, records.clone()).expect("the rate is taken");
            let (mut took, mut read, mut heard, mut iq) = (0.0, 0, 0, Vec::new());
            for _ in 0..SECONDS {
                iq.clear();
                band.process(RATE as usize, &mut iq);
                let t = Instant::now();
                for b in iq.chunks(65_536) {
                    heard += b.len(); // the clock of the samples
                    read += d.process(&part(RATE, CENTRE, heard, b), b, heard as f64 / f64::from(RATE));
                }
                took += t.elapsed().as_secs_f64();
            }
            // the frame a WH2 and a WH5 share is heard and left open: that is what is right to do with it
            read += d.report()["ambiguous"].as_u64().unwrap_or(0) as usize;
            let sent = (SECONDS as f64 / EVERY_S).floor();
            figure(&format!("{id}, read at {db} dB"), 100.0 * read as f64 / sent, "%", read as f64 >= least * sent);
            figure(&format!("{id}, share of one core at 2 MS/s, {db} dB"), 100.0 * took / SECONDS as f64, "%", took < 0.6 * SECONDS as f64);
        }
    }
    // a file of ten seconds of a radio's quiet, and a Flipper's of twenty thousand pulses
    let quiet: Vec<u8> = (0..20_000_000u32).map(|i| 126 + (i.wrapping_mul(2_654_435_761) >> 30) as u8).collect();
    let given = Given { rate: Some(1_000_000), centre: Some(433_920_000.0), ..Given::default() };
    let t = Instant::now();
    let is = recording::read(&quiet, "a.cu8", given, &records);
    let share = t.elapsed().as_secs_f64() / 10.0;
    figure("native/recording.rs: a file of samples at 1 MS/s, share of its length", 100.0 * share, "%", share < 0.6 && is["status"] == "no_match");
    let flipper = format!("Filetype: Flipper SubGhz RAW File\nFrequency: 433920000\nPreset: FuriHalSubGhzPresetOok650Async\nProtocol: RAW\nRAW_Data: {}\n", "500 -980 510 -1990 490 -30000 ".repeat(40) + &"470 -980 ".repeat(9_880));
    let t = Instant::now();
    let is = recording::read(flipper.as_bytes(), "a.sub", Given::default(), &records);
    let took = t.elapsed().as_secs_f64() * 1e3;
    figure("native/recording.rs: a Flipper's file of 20 000 pulses", took, "ms", took < 500.0 && is["bursts"].as_u64() > Some(4));
    // the simulated FM band, five stations of which one is stereo with RDS
    let band: Value = serde_json::from_str(include_str!("../sim/stations.json")).expect("the stations are JSON");
    let mut air = Sim::new(&band, &all, 7).expect("the stations are read");
    air.tune(98_800_000, 8_000_000);
    let mut block = vec![algoglyph_kernels::dsp::C32::new(0.0, 0.0); 32_768];
    let t = Instant::now();
    for _ in 0..500 { air.read(&mut block); }
    let share = t.elapsed().as_secs_f64() / (500.0 * 32_768.0 / 8e6);
    figure("native/sim.rs: the FM band at 8 MS/s, share of one core", 100.0 * share, "%", share < 1.0);
    let t = Instant::now();
    let sum = (0..1_000_000u32).fold(0, |s, d| s ^ rds_code::block(d as u16, rds_code::OFFSETS[(d % 4) as usize]));
    let ns = t.elapsed().as_secs_f64() * 1e3;
    figure("native/rds_code.rs: a block", ns, "ns", ns < 200.0 && sum < 1 << 26);
    // the half minute a radio keeps, saved and heard again
    let mut ring = spectrum_core::ring::Ring::new(48_000_000);
    let bytes: std::sync::Arc<[u8]> = (0..32_000u32).map(|n| (n.wrapping_mul(2_654_435_761) >> 27) as u8).collect::<Vec<_>>().into();
    for n in 0..1_500 {
        ring.put(Block { source: 0, epoch: 0, first: n * 8_000, count: 8_000, rate: 400_000, centre: 433_920_000, format: Format::I16 }, bytes.clone()).expect("taken");
    }
    let mut cut = Vec::new();
    sigmf::write(&mut cut, &ring.last(u64::MAX), &sigmf::About { name: "cut", ..Default::default() }).expect("written");
    let t = Instant::now();
    let said = waveglass_dsp::replay::replay(&cut, records.clone()).expect("it is heard");
    let took = t.elapsed().as_secs_f64();
    figure("native/replay.rs: a saved half minute heard again", took * 1e3, "ms", took < 6.0 && said["recording"]["seconds"] == 30.0);
    let mut quiet = Keyers::new(f64::from(RATE));
    quiet.set_noise(-42.0, 9);
    let mut d = Devices::new(RATE, records).expect("the rate is taken");
    let mut iq = Vec::new();
    let read: usize = (1..=SECONDS).map(|s| {
        iq.clear();
        quiet.process(RATE as usize, &mut iq);
        d.process(&part(RATE, CENTRE, s * iq.len(), &iq), &iq, s as f64)
    }).sum();
    figure("false readings in noise alone", read as f64, "", read == 0);
    // a crowded sky at the widest rate the server gives the receiver
    const WIDE: u32 = 10_000_000;
    let mut sky = Squitters::new(f64::from(WIDE), -2e6);
    for k in 0..50 {
        sky.add(Aircraft { icao: 0xF0_0100 + k, category: 0xA3, callsign: *b"SIM404  ", lat: 45.0 + 0.02 * f64::from(k), lon: -30.0, altitude_ft: 20_000.0,
            speed_kt: 400.0, track_deg: f64::from(7 * k), vertical_fpm: 0.0, level_db: -30.0, carrier_hz: 0.0 });
    }
    sky.set_noise(-45.0, 11);
    let mut d = Devices::new(WIDE, all["protocols"].as_array().expect("a list").clone()).expect("the rate is taken");
    // the fastest fifth of a second of five: what it costs, not what else the machine was doing
    let mut took = f64::INFINITY;
    for s in 1..=25 {
        iq.clear();
        sky.process(WIDE as usize / 5, &mut iq);
        let t = Instant::now();
        d.process(&part(WIDE, 1_092_000_000.0, s as usize * iq.len(), &iq), &iq, f64::from(s) / 5.0);
        took = took.min(t.elapsed().as_secs_f64());
    }
    let report = d.report();
    let (heard, aircraft) = (report["bursts"].as_f64().unwrap_or(0.0), report["devices"].as_array().map_or(0, Vec::len));
    figure("50 aircraft at 15 dB, their messages read", 100.0 * heard / sky.sent() as f64, "%", heard >= 0.9 * sky.sent() as f64);
    figure("50 aircraft, those in the table", aircraft as f64, "", aircraft == 50);
    figure("50 aircraft, share of one core at 10 MS/s", 100.0 * took * 5.0, "%", took * 5.0 < 0.6);
    if wrong > 0 && std::env::args().any(|a| a == "--check") {
        std::process::exit(1);
    }
}
