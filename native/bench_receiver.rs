//! What the receiver gives and costs: a stereo broadcast made from known parts, beside a neighbour
//! a hundred times stronger, and what is left of it in the audio (ADR 0002). `--check` fails under
//! the floors; a share of a core must stay under one, or a live radio is not kept up with.
//!
//! The station: four tones on the left and four others on the right, pre-emphasised; (L+R), the
//! 19 kHz pilot at 9 %, (L-R) on 38 kHz, 75 kHz of deviation. Every tone is a whole number of
//! periods in what is measured, so its bin holds all of it.
use std::f64::consts::TAU;
use std::time::Instant;

use algoglyph_kernels::dsp::rds::RdsState;
use algoglyph_kernels::dsp::C32;
use waveglass_dsp::aside::Aside;
use waveglass_dsp::look;
use waveglass_dsp::receiver::{live_blocks, Channel, How, Receiver, AUDIO_RATE, Voice};
use waveglass_dsp::spectrum::Analyzer;
use waveglass_dsp::stations::Stations;
use waveglass_dsp::symbols::{add, Message, MOST};

const RATE: u32 = 8_000_000;
const OFFSET: i64 = 300_000;
const LEFT: [i64; 4] = [100, 1_000, 5_000, 12_000];
const RIGHT: [i64; 4] = [400, 3_000, 8_000, 14_000];
const NEIGHBOUR: [i64; 2] = [2_200, 6_600];
const SKIP: usize = AUDIO_RATE as usize / 5; // the filters settle

/// The multiplex as (Hz, amplitude, phase): the pre-emphasis is 1 + s tau.
fn station(left: &[i64], right: &[i64]) -> Vec<(i64, f64, f64)> {
    let mut out = vec![(19_000, 0.09, 0.0)];
    for (tones, side) in [(left, 1.0), (right, -1.0)] {
        for (i, &f) in tones.iter().enumerate() {
            let w = TAU * f as f64 * 50e-6;
            let (a, p) = (0.45 * 0.08 * w.hypot(1.0), i as f64 + w.atan());
            out.push((f, a, p));
            // sin(x) sin(38k) = (cos(38k - x) - cos(38k + x)) / 2
            out.push((38_000 - f, side * a / 2.0, TAU / 4.0 - p));
            out.push((38_000 + f, -side * a / 2.0, TAU / 4.0 + p));
        }
    }
    out
}
/// Adds the station to `iq`, `offset` Hz from the centre.
fn send(iq: &mut [C32], of: &[(i64, f64, f64)], offset: i64, db: f64) {
    // each tone a phasor turned once a sample, set right again every block
    let level = 10f64.powf(db / 20.0);
    for (b, block) in iq.chunks_mut(4096).enumerate() {
        let from = (b * 4096) as i64;
        let turns = |hz: i64| TAU * (hz * from % i64::from(RATE)) as f64 / f64::from(RATE);
        // the integral of a sin(2 pi f t + p) is -a cos(..) / (2 pi f)
        let mut z: Vec<[f64; 4]> = of.iter().map(|&(f, a, p)| {
            let (index, step) = (75_000.0 * a / f as f64, TAU * f as f64 / f64::from(RATE));
            [-index * (turns(f) + p).cos(), -index * (turns(f) + p).sin(), step.cos(), step.sin()]
        }).collect();
        let (start, step) = (turns(offset), TAU * offset as f64 / f64::from(RATE));
        for (n, o) in block.iter_mut().enumerate() {
            let mut phase = start + step * n as f64;
            for z in &mut z {
                phase += z[0];
                (z[0], z[1]) = (z[0] * z[2] - z[1] * z[3], z[0] * z[3] + z[1] * z[2]);
            }
            let (s, c) = phase.sin_cos();
            o.re += (level * c) as f32;
            o.im += (level * s) as f32;
        }
    }
}
/// The power of `x` at `hz`.
fn power(x: &[f32], hz: f64) -> f64 {
    let (c, s) = { let (s, c) = (TAU * hz / f64::from(AUDIO_RATE)).sin_cos(); (c, s) };
    let (mut re, mut im, mut zr, mut zi) = (0.0, 0.0, 1.0, 0.0);
    for v in x {
        re += f64::from(*v) * zr;
        im += f64::from(*v) * zi;
        (zr, zi) = (zr * c - zi * s, zr * s + zi * c);
    }
    2.0 * (re * re + im * im) / (x.len() as f64).powi(2)
}

fn main() {
    let check = std::env::args().any(|a| a == "--check");
    let mut low = 0;
    let mut figure = |what: &str, value: f64, unit: &str, good: bool| {
        println!("{what}: {value:.2} {unit}{}", if good { "" } else { "  BELOW THE FLOOR" });
        low += usize::from(!good);
    };
    let mut clean = vec![C32::new(0.0, 0.0); RATE as usize];
    send(&mut clean, &station(&LEFT, &RIGHT), OFFSET, -30.0);
    let mut seed = 1u32;
    let mut noise = || { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; (f64::from(seed) / f64::from(u32::MAX) - 0.5) as f32 };
    let each = 10f32.powf(-75.0 / 20.0) * 6f32.sqrt(); // even noise of -75 dBFS in the whole band
    for z in &mut clean { z.re += each * noise(); z.im += each * noise(); }
    let mut crowded = clean.clone();
    send(&mut crowded, &station(&NEIGHBOUR, &NEIGHBOUR), OFFSET + 1_900_000, -10.0);

    for (scene, iq, floor) in [("alone", &clean, 60.0), ("beside a neighbour 20 dB stronger", &crowded, 55.0)] {
        let mut r = Receiver::new(RATE, OFFSET as f64, How::BROADCAST).expect("a receiver");
        let mut x = Vec::new();
        let t = Instant::now();
        iq.chunks(65_536).for_each(|b| r.process(b, &mut x));
        let share = t.elapsed().as_secs_f64();
        let x = &x[SKIP..SKIP + 38_400]; // 0.8 s: a bin is 1.25 Hz
        let tones: Vec<f64> = LEFT.iter().chain(&RIGHT).map(|f| power(x, *f as f64)).collect();
        let all: f64 = (41..12_000).map(|k| power(x, 1.25 * f64::from(k))).sum();
        let sum: f64 = tones.iter().sum();
        let sinad = 10.0 * (sum / (all - sum).max(1e-30)).log10();
        figure(&format!("a stereo broadcast {scene}, signal to all else"), sinad, "dB", sinad > floor);
        let uneven = tones.iter().map(|p| (10.0 * (p / tones[1]).log10()).abs()).fold(0.0, f64::max);
        figure(&format!("a stereo broadcast {scene}, its tones uneven by"), uneven, "dB", uneven < 1.0);
        figure("native/receiver.rs: WFM at 8 MS/s, share of one core", 100.0 * share, "%", share < 1.0);
    }
    let message = Message::new("qam-64", 40_000, 0.5).expect("a message");
    let mut air = vec![C32::new(0.0, 0.0); RATE as usize];
    let t = Instant::now();
    air.chunks_mut(65_536).enumerate().for_each(|(k, b)| add(&message, OFFSET, 0.1, (k * 65_536) as i64, b, i64::from(RATE), |_| 1.0));
    let share = t.elapsed().as_secs_f64();
    figure("native/symbols.rs: a station of 40000 symbols a second sent at 8 MS/s, share of one core", 100.0 * share, "%", share < 1.0);
    let fastest = |id: &str| Some(match id { "symbol-rate" => 40_000.0, "rolloff" => 0.5, _ => 1.0 });
    let mut r = Receiver::new(RATE, OFFSET as f64, How::live("qam-64", fastest).expect("a row")).expect("a receiver");
    let t = Instant::now();
    air.chunks(65_536).for_each(|b| r.process(b, &mut Vec::new()));
    let share = t.elapsed().as_secs_f64();
    figure("native/receiver.rs: 40000 symbols a second of 64-QAM at 8 MS/s, share of one core", 100.0 * share, "%", share < 1.0 && r.symbols().is_some_and(|s| s.points.len() == 2 * MOST));
    let mut r = Receiver::new(RATE, OFFSET as f64, How::live("usb", |_| None).expect("a row")).expect("a receiver");
    let mut x = Vec::new();
    let t = Instant::now();
    clean.chunks(65_536).for_each(|b| r.process(b, &mut x));
    let share = t.elapsed().as_secs_f64();
    figure("native/receiver.rs: one sideband at 8 MS/s, share of one core", 100.0 * share, "%", share < 1.0 && x.len() > 47_000);
    // native/voice.rs beside the bare receiver: a voice with its squelch, its AFC and its tone
    let voice = Voice { squelch: 6, hang: 250, afc: 2_000, ctcss: true };
    for (what, voice) in [("bare", Voice::default()), ("with squelch, AFC and CTCSS", voice)] {
        let mut r = Receiver::new(RATE, OFFSET as f64, How::FmVoice { width: 12_000, deviation: 5_000, audio_cut: 3_500, voice }).expect("a receiver");
        let mut x = Vec::new();
        let t = Instant::now();
        clean.chunks(65_536).for_each(|b| r.process(b, &mut x));
        let share = t.elapsed().as_secs_f64();
        figure(&format!("native/voice.rs: a voice at 8 MS/s {what}, share of one core"), 100.0 * share, "%", share < 1.0 && x.len() > 47_000);
    }
    let t = Instant::now();
    let wrote: usize = (0..100).map(|_| live_blocks().len()).sum();
    let us = t.elapsed().as_secs_f64() * 1e6 / 100.0;
    figure("native/examples/blocks.rs: the live blocks written", us, "us", us < 20_000.0 && wrote > 0);
    let mut c = Channel::new(RATE, OFFSET as f64).expect("a channel");
    let mut out = Vec::new();
    let t = Instant::now();
    clean.chunks(65_536).for_each(|b| { out.clear(); c.process(b, &mut out) });
    let share = t.elapsed().as_secs_f64();
    figure("native/receiver.rs: a browser's channel at 8 MS/s, share of one core", 100.0 * share, "%", share < 1.0);
    let mut a = Analyzer::new(4096, false).expect("an analyser");
    let t = Instant::now();
    let peaks: usize = (0..200).map(|i| a.look(&clean[i * 32_768..][..32_768], 1e8, 8e6).map_or(0, |l| l.peaks.len())).sum();
    let us = t.elapsed().as_secs_f64() * 1e6 / 200.0;
    figure("native/spectrum.rs: a look at 32768 samples", us, "us", us < 2_000.0 && peaks >= 200);
    // the same for a page: a HackRF's bytes in, a frame's JSON out
    let page = look::wg_look_new(4096, 0);
    let room = look::wg_look_input_i8(page, 32_768);
    for (i, z) in clean[..32_768].iter().enumerate() {
        // SAFETY: the room is for 32768 pairs, and nothing else has it.
        unsafe { room.add(2 * i).write((z.re * 127.0) as i8); room.add(2 * i + 1).write((z.im * 127.0) as i8); }
    }
    let t = Instant::now();
    let wrote: usize = (0..200).map(|_| { look::wg_look_run(page); look::wg_look_take(page, 1e8, 8e6) }).sum();
    let us = t.elapsed().as_secs_f64() * 1e6 / 200.0;
    look::wg_look_free(page);
    figure("native/look.rs: a look at 32768 samples, as the page reads it", us, "us", us < 6_000.0 && wrote > 200 * 4096);
    let mut s = Stations::default();
    let said: Vec<RdsState> = (0..16).map(|i| RdsState { pi: Some(i), ps: Some(format!("STATION{i}")), rt: Some("x".repeat(64)), ..RdsState::default() }).collect();
    let t = Instant::now();
    for n in 0..100_000 { s.hear(99_100_000 + 100_000 * (n % 16) as i64, &said[n % 16], n as f64 * 0.03); }
    let ns = t.elapsed().as_secs_f64() * 1e4;
    figure("native/stations.rs: a reading", ns, "ns", ns < 5_000.0 && s.within(0, i64::MAX).iter().all(|s| s.name.is_some()));
    let mut beside = Aside::new(32, std::time::Duration::from_secs(1), || Box::new(|_: [u8; 64]| {}));
    let t = Instant::now();
    let taken = (0..200_000).filter(|_| beside.offer([0; 64])).count() as u64;
    let ns = t.elapsed().as_secs_f64() * 1e9 / 2e5;
    figure("native/aside.rs: an offer, taken or not", ns, "ns", ns < 20_000.0 && taken + beside.lost() == 200_000);
    if check && low > 0 {
        eprintln!("{low} figure(s) below the floor");
        std::process::exit(1);
    }
}
