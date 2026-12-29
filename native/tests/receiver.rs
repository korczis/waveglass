//! The receiver on the simulated radio: every mode, the wire's forms, and what it refuses.
use std::f64::consts::TAU;

use algoglyph_kernels::dsp::synth::add_noise;
use algoglyph_kernels::dsp::C32;
use serde_json::Value;
use waveglass_dsp::receiver::{live_blocks, pcm, reach, Channel, How, Receiver, Voice, AUDIO_RATE, WIDEST};
use waveglass_dsp::sim::Sim;
use waveglass_dsp::symbols::{add, Message, Window, MOST};
use waveglass_profile::{blocks, Registry, Request};

fn air(freq: i64, rate: u32) -> Sim {
    let read = |t: &str| -> Value { serde_json::from_str(t).unwrap() };
    let mut s = Sim::new(&read(include_str!("../../sim/stations.json")), &read(include_str!("../../server/protocols.json")), 3).unwrap();
    s.tune(freq, rate);
    s
}
fn listen(r: &mut Receiver, s: &mut Sim, seconds: f64, rate: u32, block: usize) -> Vec<f32> {
    let (mut iq, mut out) = (vec![C32::new(0.0, 0.0); block], Vec::new());
    let mut left = (seconds * f64::from(rate)) as usize;
    while left > 0 {
        let n = left.min(block);
        s.read(&mut iq[..n]);
        r.process(&iq[..n], &mut out);
        left -= n;
    }
    out
}
fn rms(x: &[f32]) -> f64 { (x.iter().map(|v| f64::from(*v).powi(2)).sum::<f64>() / x.len() as f64).sqrt() }
/// The part of `x`'s power that is a tone of `hz`.
fn part(x: &[f32], hz: f64) -> f64 {
    let (re, im) = x.iter().enumerate().fold((0.0, 0.0), |(re, im), (n, v)| {
        let (s, c) = (TAU * hz * n as f64 / f64::from(AUDIO_RATE)).sin_cos();
        (re + f64::from(*v) * c, im + f64::from(*v) * s)
    });
    2.0 * (re * re + im * im) / (x.len() as f64).powi(2) / rms(x).powi(2)
}
fn wfm(blend: bool, stereo: bool) -> Receiver {
    Receiver::new(2_000_000, 300_000.0, How::Broadcast { width: 220_000, deemphasis_us: 50, blend, stereo }).unwrap()
}
/// What a profile's plan builds.
fn how(all: &Registry, profile: &str) -> How { set(all, profile, serde_json::json!({})) }
/// The same with some of its parameters set.
fn set(all: &Registry, profile: &str, parameters: Value) -> How {
    let ask: Request = serde_json::from_value(serde_json::json!({ "profile": profile, "parameters": parameters, "rate": 2_000_000, "target": "native" })).unwrap();
    How::of(&all.resolve(&ask).unwrap()).expect("a receiver")
}
/// Every receiver at the ends of its range, as its block states them.
fn ends() -> Vec<(How, How)> {
    [("wfm", "fm-broadcast"), ("nfm", "fm-voice"), ("am", "am-voice"), ("usb", "algoglyph.usb"), ("lsb", "algoglyph.lsb")].map(|(mode, block)| {
        let b = blocks().into_iter().find(|b| b.id.ends_with(block)).unwrap();
        let (min, max, _) = b.parameters["width"].range().unwrap();
        let how = how(&Registry::shipped(), mode);
        (how.at(min as u32), how.at(max as u32))
    }).to_vec()
}

#[test]
fn every_mode_gives_the_tone_its_station_sends() {
    for (mode, hz, tone) in [("wfm", 97_700_000, 660.0), ("nfm", 446_056_250, 1000.0), ("am", 124_450_000, 700.0)] {
        let mut r = Receiver::new(2_000_000, 300_000.0, how(&Registry::shipped(), mode)).unwrap();
        let x = listen(&mut r, &mut air(hz - 300_000, 2_000_000), 0.6, 2_000_000, 65_536);
        let x: Vec<f32> = x.into_iter().step_by(r.channels()).collect();
        assert!((x.len() as f64 - 0.6 * 48_000.0).abs() < 20.0, "{mode}: {}", x.len());
        let x = &x[x.len() - 14_400..]; // 0.3 s: whole periods of each tone
        assert!(rms(x) > 0.05 && part(x, tone) > 0.95, "{mode}: {} of {}", part(x, tone), rms(x));
    }
}
#[test]
fn every_rate_a_radio_offers_works_in_blocks_of_any_size() {
    for rate in [4_000_000, 10_000_000, 20_000_000] {
        let hear = |block| {
            let mut r = Receiver::new(rate, 300_000.0, How::BROADCAST).unwrap();
            listen(&mut r, &mut air(97_400_000, rate), 0.15, rate, block)
        };
        let (a, b) = (hear(40_000), hear(12_345));
        assert!(part(&a[a.len() - 4_800..], 660.0) > 0.95, "{rate}");
        assert!(a.iter().zip(&b).all(|(a, b)| (a - b).abs() < 1e-3), "{rate}");
    }
}
#[test]
fn stereo_and_rds_come_from_a_station_that_sends_them() {
    let (mut s, mut r) = (air(98_800_000, 2_000_000), wfm(true, true));
    let x = listen(&mut r, &mut s, 1.5, 2_000_000, 100_000);
    let side = |i: usize| rms(&x[x.len() / 2..].iter().skip(i).step_by(2).copied().collect::<Vec<_>>());
    assert!(r.channels() == 2 && side(0) > 0.05 && side(1) < side(0) / 10.0, "{} {}", side(0), side(1));
    let blocks = {
        let q = r.quality().unwrap();
        assert!((q.pilot - 0.09).abs() < 0.01 && q.separation > 0.9 && q.snr > 20.0 && q.cutoff > 10_000.0 && q.synced, "{q:?}");
        assert_eq!((q.rds.pi, q.rds.ps.as_deref(), q.rds.pty), (Some(0xC0DE), Some("SIM FM 3"), 10));
        q.rds.blocks
    };
    r.set_width(160_000).unwrap(); // and a new width keeps all of it
    assert_eq!(r.width(), 160_000);
    listen(&mut r, &mut s, 1.0, 2_000_000, 100_000);
    let q = r.quality().unwrap();
    assert!(q.rds.ps.as_deref() == Some("SIM FM 3") && q.rds.blocks >= blocks + 30 && q.separation > 0.9);
}
#[test]
fn a_station_without_a_pilot_has_none_and_the_blend_can_be_off() {
    let mut r = wfm(false, false);
    listen(&mut r, &mut air(97_400_000, 2_000_000), 0.3, 2_000_000, 65_536);
    let q = r.quality().unwrap();
    assert_eq!((q.pilot, q.cutoff, q.rds.pi, r.channels()), (0.0, 15_000.0, None, 1));
}
#[test]
fn the_width_decides_what_a_close_neighbour_leaves_in_the_channel() {
    for (mode, near, narrow, wide) in [("nfm", 7e3, 4_000, 16_000), ("am", 7e3, 2_000, 16_000), ("wfm", 120e3, 100_000, 260_000)] {
        let level = |hz: f64, width| {
            let mut r = Receiver::new(2_000_000, 300_000.0, how(&Registry::shipped(), mode)).unwrap();
            r.set_width(width).unwrap();
            assert!(r.quality().is_some() == (mode == "wfm"));
            assert!(r.rds().is_some() == (mode == "wfm"));
            let iq: Vec<C32> = (0..200_000).map(|n| { let (s, c) = (TAU * (300e3 + hz) * f64::from(n) / 2e6).sin_cos(); C32::new(0.1 * c as f32, 0.1 * s as f32) }).collect();
            r.process(&iq, &mut Vec::new());
            r.level_db()
        };
        assert!(level(near, wide) > -25.0 && level(near, wide) > level(near, narrow) + 40.0, "{mode}");
        assert!((level(0.0, narrow) - level(0.0, wide)).abs() < 1.0, "{mode}: its own station");
    }
}
#[test]
fn a_browsers_channel_is_the_station_at_400_ks() {
    let (mut c, mut s, mut raw) = (Channel::new(2_000_000, 300_000.0).unwrap(), air(98_800_000, 2_000_000), Vec::new());
    let mut iq = vec![C32::new(0.0, 0.0); 200_000];
    for _ in 0..5 { s.read(&mut iq); c.process(&iq, &mut raw); }
    assert_eq!(raw.len(), 4 * 200_000);
    let of = |b: &[u8]| f32::from(i16::from_le_bytes([b[0], b[1]])) / 32_767.0;
    let iq: Vec<C32> = raw.chunks(4).map(|b| C32::new(of(b), of(&b[2..]))).collect();
    let mut x = Vec::new();
    Receiver::new(400_000, 0.0, How::BROADCAST).unwrap().process(&iq, &mut x);
    assert!(part(&x[x.len() - 12_000..], 880.0) > 0.9);
}
#[test]
fn the_wire_is_always_two_channels_of_16_bits() {
    let wire = |x: &[f32], n| { let mut b = Vec::new(); pcm(x, n, &mut b); b.chunks(2).map(|b| i16::from_le_bytes([b[0], b[1]])).collect::<Vec<_>>() };
    assert_eq!(wire(&[0.0, 1.0, -3.0], 1), [0, 0, 32_767, 32_767, -32_767, -32_767]);
    assert_eq!(wire(&[0.5, -0.5], 2), [16_383, -16_383]);
}
#[test]
fn every_channel_within_reach_is_received_at_every_width() {
    assert_eq!([2_000_000, 2_400_000, 8_000_000].map(reach), [810_000, 1_010_000, 3_600_000]);
    for rate in [2_000_000, 2_400_000, 4_000_000, 10_000_000, 20_000_000] {
        for (m, side) in ends().into_iter().flat_map(|(_, m)| [(m, 1.0), (m, -1.0)]) {
            let at = side * reach(rate) as f64;
            assert!(Receiver::new(rate, at, m).is_ok(), "{m:?} at {at} of {rate}");
            assert!(Channel::new(rate, at).is_ok());
        }
    }
    assert!(Receiver::new(2_400_000, 1_080_000.0, How::BROADCAST.at(260_000)).is_err(), "the 45 % that were let through before");
}
#[test]
fn what_it_cannot_receive_it_says() {
    let no = |rate, offset, how| Receiver::new(rate, offset, how).err().unwrap_or_default();
    assert_eq!(no(2_500_000, 0.0, How::BROADCAST), "rate 2500000 is not a multiple of 400000");
    for ((least, _), name) in ends().into_iter().zip(["broadcast FM", "narrowband FM", "AM"]) {
        assert!(no(2_000_000, 995e3, least).starts_with(&format!("no {name} receiver 995000 Hz")));
    }
    assert!(Channel::new(0, 0.0).is_err() && Channel::new(2_000_000, 995e3).err().unwrap().starts_with("no channel"));
    // a wide filter that no longer fits beside the edge of the band
    let mut r = Receiver::new(2_000_000, 880e3, How::BROADCAST.at(100_000)).unwrap();
    assert!(r.set_width(260_000).err().unwrap().starts_with("the broadcast FM receiver refused a width of 260000 Hz"));
    assert_eq!(r.width(), 100_000);
}
/// The contracts promise no more than the kernels take: each parameter at both its ends builds a receiver.
#[test]
fn every_block_builds_at_the_ends_of_its_contract() {
    let widest = ends().iter().map(|(_, m)| m.width()).max();
    assert_eq!(widest, Some(WIDEST));
    for (least, most) in ends() {
        assert!(Receiver::new(2_000_000, 0.0, least).is_ok() && Receiver::new(2_000_000, 0.0, most).is_ok(), "{least:?} to {most:?}");
    }
    let voice = blocks().into_iter().find(|b| b.id.ends_with("fm-voice")).unwrap();
    let range = |name: &str| voice.parameters[name].range().unwrap();
    for (deviation, audio_cut) in [(range("deviation").0, range("audio_cut").0), (range("deviation").1, range("audio_cut").1)] {
        assert!(Receiver::new(2_000_000, 0.0, How::FmVoice { width: 12_000, deviation: deviation as u32, audio_cut: audio_cut as u32, voice: Voice::default() }).is_ok());
    }
    let most = |name: &str| range(name).1 as u32;
    let voices = Voice { squelch: most("squelch"), hang: most("hang"), afc: most("afc"), ctcss: true };
    assert!(Receiver::new(2_000_000, 0.0, How::FmVoice { width: 12_000, deviation: 5_000, audio_cut: 3_500, voice: voices }).is_ok());
    assert!(Receiver::new(2_000_000, 0.0, How::AmVoice { width: 10_000, voice: voices }).is_ok());
    let look: Request = serde_json::from_value(serde_json::json!({ "profile": "waveglass.profile.analysis.spectrum", "rate": 2_000_000, "target": "native" })).unwrap();
    assert_eq!(How::of(&Registry::shipped().resolve(&look).unwrap()), None, "what is only looked at has no receiver");
}
/// The three receivers are what they were before profiles: the kernels built by hand with the old numbers. The
/// voices with their squelch off; it is on in what is shipped, and keeps the sound back for 30 ms.
#[test]
fn the_shipped_profiles_sound_as_the_modes_did() {
    use algoglyph_kernels::dsp::{fm::WfmReceiver, narrow::{AmReceiver, NfmReceiver}};
    let mut iq = vec![C32::new(0.0, 0.0); 400_000];
    for (mode, hz) in [("wfm", 98_800_000), ("nfm", 446_056_250), ("am", 124_450_000)] {
        air(hz - 300_000, 2_000_000).read(&mut iq);
        let (mut old, mut new) = (Vec::new(), Vec::new());
        match mode {
            "wfm" => WfmReceiver::with_channel(2_000_000, 300e3, 50e-6, 110e3, 170e3).map(|mut r| { r.stereo_out = true; r.blend.enabled = true; r.process(&iq, &mut old) }),
            "nfm" => NfmReceiver::new(2_000_000, 300e3, 6e3, 5e3, 3.5e3).map(|mut r| r.process(&iq, &mut old)),
            _ => AmReceiver::new(2_000_000, 300e3, 10e3).map(|mut r| r.process(&iq, &mut old)),
        }.unwrap();
        let mut how = how(&Registry::shipped(), mode);
        // the modes had neither a squelch nor an AFC: what is left without them is their sound
        if let How::FmVoice { voice, .. } | How::AmVoice { voice, .. } = &mut how { (voice.squelch, voice.afc) = (0, 0); }
        Receiver::new(2_000_000, 300e3, how).unwrap().process(&iq, &mut new);
        assert!(!old.is_empty() && old == new, "{mode}: not one sample differs");
    }
}
/// The shipped voices are silent on an empty channel and let the simulator's stations through. How the two
/// numbers were chosen: profiles/README.md.
#[test]
fn a_shipped_voice_is_silent_in_noise_and_opens_for_a_station() {
    use algoglyph_kernels::dsp::synth::add_noise;
    for (mode, hz, squelch) in [("nfm", 446_056_250, 4), ("am", 124_450_000, 2)] {
        let how = how(&Registry::shipped(), mode);
        assert_eq!(how.voice().unwrap().squelch, squelch);
        let loudest = |iq: &[C32]| {
            let mut out = Vec::new();
            Receiver::new(2_000_000, 300e3, how).unwrap().process(iq, &mut out);
            out[out.len() / 2..].iter().fold(0.0_f32, |m, v| m.max(v.abs()))
        };
        let mut iq = vec![C32::new(0.0, 0.0); 4_000_000];
        add_noise(&mut iq, -40.0, 5);
        assert!(loudest(&iq) < 1e-3, "{mode}: noise alone, {}", loudest(&iq));
        air(hz - 300_000, 2_000_000).read(&mut iq);
        assert!(loudest(&iq) > 0.05, "{mode}: a station, {}", loudest(&iq));
    }
}
/// A fourth profile, from a package alone: half the deviation, so the same station is twice as loud, and
/// a narrower channel, so its neighbour is gone. FM sent by hand, not by the simulator.
#[test]
fn a_profile_that_no_build_knew_is_received() {
    let package = serde_json::json!({ "schema": 1, "host": 1, "id": "local.profile.analog.fm.voice-narrow", "version": "1.0.0", "label": "Narrow voice", "short": "NFM-N", "about": "PMR at 2.5 kHz.",
        "group": ["analog", "fm"], "compose": { "receiver": { "block": "waveglass.block.receiver.fm-voice" }, "listener": { "block": "waveglass.block.sink.audio", "from": "receiver.audio" } },
        "parameters": { "width": { "min": 4000, "max": 10000, "default": 6000 }, "deviation": { "default": 2500 } }, "presentation": { "step": 6250, "stay": 30, "occupied": 12500, "dc_guard": 30000 } });
    let all = Registry::new("test", vec![waveglass_profile::Package { origin: "test".into(), file: "narrow".into(), record: Ok(package) }]).unwrap();
    let narrow = how(&all, "local.profile.analog.fm.voice-narrow");
    assert_eq!(narrow, How::FmVoice { width: 6_000, deviation: 2_500, audio_cut: 3_500, voice: Voice { hang: 250, ctcss: true, ..Voice::default() } });
    // 1 kHz at 1.25 kHz of deviation is half of the narrow profile's scale and a quarter of the shipped one's
    let sent: Vec<C32> = (0..1_000_000).map(|n| {
        let t = f64::from(n) / 2e6;
        let (s, c) = (TAU * 300e3 * t + 1.25 * (TAU * 1e3 * t).sin()).sin_cos();
        C32::new(0.1 * c as f32, 0.1 * s as f32)
    }).collect();
    let heard = |h| { let mut x = Vec::new(); Receiver::new(2_000_000, 300e3, h).unwrap().process(&sent, &mut x); x.split_off(x.len() - 14_400) };
    let (x, wide) = (heard(narrow), heard(how(&Registry::shipped(), "nfm")));
    assert!(part(&x, 1_000.0) > 0.99 && (rms(&x) - 0.5 / 2f64.sqrt()).abs() < 0.01, "{} {}", part(&x, 1_000.0), rms(&x));
    assert!((rms(&x) / rms(&wide) - 2.0).abs() < 0.03, "{}", rms(&x) / rms(&wide));
}
/// The blocks native/profile reads are what algoglyph's list says today (native/examples/blocks.rs).
#[test]
fn the_live_blocks_are_current() {
    assert_eq!(live_blocks(), include_str!("../profile/live.json"), "run the example `blocks` again");
    // and the example that writes them says the same; built here, as `cargo llvm-cov` does not build it
    let me = std::env::current_exe().unwrap(); // <target>/debug/deps/receiver-<hash>
    let said = std::process::Command::new(env!("CARGO")).args(["run", "--quiet", "--locked", "--profile", "test", "--example", "blocks", "--manifest-path"])
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml")).arg("--target-dir").arg(me.ancestors().nth(3).unwrap()).output().unwrap();
    assert!(said.status.success() && said.stdout == live_blocks().as_bytes(), "{}", String::from_utf8_lossy(&said.stderr));
}
/// A carrier 1 kHz above the dial is a tone of 1 kHz in the upper sideband and nothing in the lower one,
/// also after the filter was changed as it runs.
#[test]
fn a_sideband_is_heard_and_the_other_one_is_not() {
    let sent = |side: f64| -> Vec<C32> {
        (0..600_000).map(|n| { let (s, c) = (TAU * (300e3 + side * 1e3) * f64::from(n) / 2e6).sin_cos(); C32::new(0.1 * c as f32, 0.1 * s as f32) }).collect()
    };
    for (mode, side) in [("usb", 1.0), ("lsb", -1.0)] {
        let heard = |side| {
            let mut r = Receiver::new(2_000_000, 300_000.0, how(&Registry::shipped(), mode)).unwrap();
            r.set_width(2_000).unwrap();
            assert_eq!((r.width(), r.channels(), r.quality().is_none(), r.rds()), (2_000, 1, true, None));
            let mut x = Vec::new();
            r.process(&sent(side), &mut x);
            let x = x.split_off(x.len() - 4_800);
            (rms(&x), part(&x, 1_000.0), r.level_db())
        };
        let ((own, tone, level), (other, _, beside)) = (heard(side), heard(-side));
        assert!(own > 0.05 && tone > 0.95 && level > beside + 30.0, "{mode}: {own} {tone} {level} {beside}");
        assert!(other < own * 0.01, "{mode}: the other side is heard {:.1} dB below its own", 20.0 * (own / other).log10());
        let mut r = Receiver::new(2_000_000, 300_000.0, how(&Registry::shipped(), mode)).unwrap();
        assert!(r.set_width(9_000).err().unwrap().starts_with(&format!("the {mode} receiver refused a width of 9000 Hz")));
    }
    let past = Receiver::new(2_000_000, 995e3, how(&Registry::shipped(), "usb")).err().unwrap();
    assert!(past.starts_with("no usb receiver 995000 Hz from the centre"), "{past}");
    let wide = Receiver::new(2_000_000, 0.0, How::live("usb", |_| Some(9_000.0)).unwrap()).err().unwrap();
    assert!(wide.starts_with("the usb receiver refused width 9000"), "{wide}");
    assert_eq!((How::live("nfm", |_| None), How::live("no such row", |_| None)), (None, None), "what has a receiver here, and what is none");
}

/// One station of symbols, `off` Hz beside 300 kHz, in half a percent of noise.
fn symbols(row: &str, rate: u32, rolloff: f64, off: i64, seconds: f64) -> Vec<C32> {
    let mut iq = vec![C32::new(0.0, 0.0); (2e6 * seconds) as usize];
    let m = Message::new(row, rate, rolloff).unwrap_or_else(|| panic!("{row} is not sent"));
    add(&m, 300_000 + off, 0.1, 0, &mut iq, 2_000_000, |_| 1.0);
    add_noise(&mut iq, -45.0, 5);
    iq
}
/// The mode names of the profiles that give points.
fn rows() -> Vec<String> {
    Registry::shipped().offered().iter().filter(|p| p.gives.contains(&"symbols".into())).map(|p| p.mode().to_owned()).collect()
}
/// Every row of algoglyph's that gives points, as a profile's plan builds it: locked on its own station, the
/// points beside the places its block names, and no sound. At its own settings the station stands at the dial;
/// 20 Hz beside it a table of many places is found by a wider carrier loop, as the page advises.
#[test]
fn every_row_of_symbols_locks_on_its_own_station() {
    assert_eq!(rows().len(), 15);
    let all = Registry::shipped();
    for row in rows() {
        for (off, how) in [(0, how(&all, &row)), (20, set(&all, &row, serde_json::json!({ "carrier-loop": 25 })))] {
            assert!(!how.sounds() && how.width() == 6_480 && how.at(9_000) == how, "{row}");
            let (mut r, mut sound) = (Receiver::new(2_000_000, 300_000.0, how).unwrap(), Vec::new());
            assert!(!r.symbols().unwrap().locked, "{row}: nothing was received yet");
            symbols(&row, 4_800, 0.35, off, 2.0).chunks(65_536).for_each(|b| r.process(b, &mut sound));
            let s = r.symbols().unwrap();
            assert!(s.locked && s.evm.unwrap() < 0.1 && (s.rate - 4_800.0).abs() < 5.0 && (s.carrier.unwrap() - off as f64).abs() < 5.0, "{row} {off}: {:?} {:?} {}", s.evm, s.carrier, s.rate);
            assert!(sound.is_empty() && s.points.len() == 2 * MOST && r.channels() == 1 && r.said().is_none() && r.quality().is_none(), "{row}");
            let table = all.profile(&row).unwrap().table.clone().unwrap();
            for p in s.points.chunks(2) {
                let near = table.iter().map(|t| (f64::from(p[0]) - f64::from(t[0]) / 1e3).hypot(f64::from(p[1]) - f64::from(t[1]) / 1e3)).fold(9.0, f64::min);
                assert!(near < 0.35, "{row}: a point {near} from every place");
            }
        }
    }
}
/// The page shows the symbol rate as a whole number. A second after the start that number holds, wherever in the
/// message it began and with the settings a user tries; before, the timing loop is up to three symbols a second off.
#[test]
fn the_rate_of_symbols_holds_to_a_whole_number_a_second_after_the_start() {
    let all = Registry::shipped();
    let air = symbols("qpsk", 4_800, 0.35, 0, 3.0);
    for tried in [serde_json::json!({}), serde_json::json!({ "carrier-loop": 25 }), serde_json::json!({ "carrier-loop": 25, "rolloff": 30 })] {
        for start in 0..12 {
            let mut r = Receiver::new(2_000_000, 300_000.0, set(&all, "qpsk", tried.clone())).unwrap();
            for (i, block) in air[start * 83_371..].chunks_exact(200_000).enumerate() {
                r.process(block, &mut Vec::new());
                let s = r.symbols().unwrap();
                let off = (s.rate - 4_800.0).abs();
                assert!(i < 5 || (s.locked && off < if i < 10 { 3.0 } else { 0.5 }), "{tried} from {start}, {i} tenths: {} {}", s.locked, s.rate);
            }
        }
    }
}
/// "Locked" is said only of points that lie nearer their places than chance puts them: never of what a receiver
/// begun anew has, whatever was set before, and not longer than a hundred symbols or so after samples are lost.
/// The error and the lock are one reading: at four places it holds under an error of 34 %.
#[test]
fn a_lock_is_said_only_of_points_that_hold() {
    use serde_json::json;
    let all = Registry::shipped();
    let air = symbols("qpsk", 4_800, 0.35, 0, 3.5);
    let table = all.profile("qpsk").unwrap().table.clone().unwrap();
    let block = 100_000; // 50 ms: 240 symbols, fewer than are shown
    for start in 0..8 {
        let mut r = Receiver::new(2_000_000, 300_000.0, how(&all, "qpsk")).unwrap();
        let (mut at, mut holds) = (start * 16_855, false);
        let mut next = |r: &mut Receiver, what: &str| {
            r.process(&air[at..at + block], &mut Vec::new());
            at += block;
            let s = r.symbols().unwrap();
            let apart = |p: &[f32]| table.iter().map(|t| (f64::from(p[0]) - f64::from(t[0]) / 1e3).powi(2) + (f64::from(p[1]) - f64::from(t[1]) / 1e3).powi(2)).fold(9.0, f64::min);
            let spread = (s.points.chunks(2).map(apart).sum::<f64>() / (s.points.len() / 2) as f64).sqrt();
            // a table of four that turns freely shows 0.447
            assert!(!s.locked || (s.evm.unwrap() < 0.342 && spread < 0.447), "{what} from {start}: locked at {:?}, {spread}", s.evm);
            s.locked
        };
        for (what, set) in [("the start", json!({})), ("a wider loop", json!({ "carrier-loop": 25 })), ("a roll-off", json!({ "carrier-loop": 25, "rolloff": 30 })), ("another rate", json!({ "symbol-rate": 7_000 })), ("its own again", json!({}))] {
            r.follow(self::set(&all, "qpsk", set)).unwrap();
            assert!(!next(&mut r, what), "{what} from {start}: locked after one block");
            for _ in 0..10 { holds = next(&mut r, what); }
            assert_eq!(holds, what != "another rate", "{what} from {start}");
        }
    }
    let mut r = Receiver::new(2_000_000, 300_000.0, how(&all, "qpsk")).unwrap();
    let mut at = 0;
    for lost in [0, 35, 205, 20_185, 100_000, 7] {
        at += lost;
        for i in 0..10 {
            r.process(&air[at..at + block], &mut Vec::new());
            at += block;
            let s = r.symbols().unwrap();
            assert!(!s.locked || s.evm.unwrap() < 0.342, "{lost} lost, block {i}: {:?}", s.evm);
            assert!(i < 9 || s.locked, "{lost} lost: it finds the symbols again");
        }
    }
}
/// The settings reach the receiver in the kernel's own units, and noise alone locks nothing.
#[test]
fn a_row_of_symbols_takes_its_settings() {
    use serde_json::json;
    let all = Registry::shipped();
    let how = set(&all, "qpsk", json!({ "symbol-rate": 9_600, "rolloff": 20, "carrier-loop": 25 }));
    let How::Live { row, told } = how else { panic!("{how:?}") };
    assert_eq!((row.id, told, how.width()), ("qpsk", [9_600.0, 0.2, 2.5, 0.0], 11_520));
    let mut r = Receiver::new(2_000_000, 300_000.0, how).unwrap();
    r.process(&symbols("qpsk", 9_600, 0.2, 0, 1.5), &mut Vec::new());
    assert!(r.symbols().unwrap().locked);
    let mut noise = Receiver::new(2_000_000, 300_000.0, how).unwrap();
    let mut iq = vec![C32::new(0.0, 0.0); 2_000_000];
    add_noise(&mut iq, -30.0, 9);
    noise.process(&iq, &mut Vec::new());
    assert!(!noise.symbols().unwrap().locked);
    let least = set(&all, "qam-64", json!({ "symbol-rate": 40_000, "rolloff": 50 }));
    let reach = 1_000_000 - 70_000;
    assert!(Receiver::new(2_000_000, reach as f64, least).is_ok(), "the block's guard is enough for the widest");
    assert!(Receiver::new(2_000_000, 0.0, least).unwrap().set_width(5_000).is_err(), "it has no width of its own");
}
/// Told otherwise while it runs, a receiver of symbols listens anew with it, and shows no point of before.
#[test]
fn a_row_of_symbols_is_told_anew_while_it_runs() {
    use serde_json::json;
    let all = Registry::shipped();
    let (was, now) = (set(&all, "qpsk", json!({})), set(&all, "qpsk", json!({ "symbol-rate": 9_600, "rolloff": 20 })));
    assert_eq!(was.lasting(), now.lasting());
    assert_ne!(was.lasting(), set(&all, "psk-8", json!({})).lasting());
    let air = symbols("qpsk", 9_600, 0.2, 0, 1.5);
    let mut r = Receiver::new(2_000_000, 300_000.0, was).unwrap();
    r.process(&air, &mut Vec::new());
    assert!(!r.symbols().unwrap().points.is_empty());
    r.follow(now).unwrap();
    assert!(r.symbols().unwrap().points.is_empty() && r.width() == 11_520);
    r.process(&air, &mut Vec::new());
    let s = r.symbols().unwrap();
    assert!(s.locked && s.evm.unwrap() < 0.1 && (s.rate - 9_600.0).abs() < 10.0, "{:?} {}", s.evm, s.rate);
    r.follow(now).unwrap();
    assert!(!r.symbols().unwrap().points.is_empty(), "told the same again, it goes on");
    let How::Live { row, .. } = now else { panic!("{now:?}") };
    assert!(r.follow(How::Live { row, told: [1.0, 0.2, 1.0, 0.0] }).unwrap_err().contains("refused symbol-rate 1"));
    let mut side = Receiver::new(2_000_000, 300_000.0, how(&all, "usb")).unwrap();
    side.follow(how(&all, "usb").at(2_000)).unwrap();
    assert_eq!(side.width(), 2_000);
}
/// The newest points, whatever the blocks were (proofs/Waveglass/Symbols.lean); a station is the same air in
/// blocks of any size, and what no receiver takes is not sent.
#[test]
fn points_and_stations_do_not_depend_on_blocks() {
    let all: Vec<f32> = (0..4 * MOST).map(|i| i as f32).collect();
    for cut in [2, 100, 2 * MOST, 4 * MOST] {
        let mut w = Window::default();
        all.chunks(cut).for_each(|c| w.add(c));
        assert_eq!(w.points(), &all[2 * MOST..], "{cut}");
    }
    let m = Message::new("qam-16", 12_000, 0.25).unwrap();
    let mut whole = vec![C32::new(0.0, 0.0); 9_001];
    add(&m, 123_456, 0.1, 70_001, &mut whole, 2_000_000, |_| 1.0);
    let mut parts = vec![C32::new(0.0, 0.0); 9_001];
    let mut from = 0;
    for n in [1, 7, 4_000, 4_993] { add(&m, 123_456, 0.1, 70_001 + from as i64, &mut parts[from..from + n], 2_000_000, |_| 1.0); from += n; }
    assert!(whole.iter().zip(&parts).all(|(a, b)| (*a - *b).norm_sqr() < 1e-10));
    let power = whole.iter().map(|z| f64::from(z.norm_sqr())).sum::<f64>() / whole.len() as f64;
    assert!((power / 0.01 - 1.0).abs() < 0.3, "{power}");
    add(&m, 0, 1.0, 0, &mut parts, 2_000_000, |k| f32::from(u8::from(k < 100)));
    assert_eq!(parts[5_000], { let mut again = vec![C32::new(0.0, 0.0); 1]; add(&m, 123_456, 0.1, 70_001 + 5_000, &mut again, 2_000_000, |_| 1.0); again[0] }, "off the air it adds nothing");
    let mut half = vec![C32::new(0.0, 0.0); 9_001];
    add(&m, 123_456, 0.1, 70_001, &mut half, 2_000_000, |_| 0.5);
    assert!(whole.iter().zip(&half).all(|(a, b)| (*a * C32::new(0.5, 0.0) - *b).norm_sqr() < 1e-10), "an edge inside a sample sends its share of it");
    for (row, rate, rolloff) in [("nfm", 4_800, 0.35), ("oqpsk", 4_800, 0.35), ("none", 4_800, 0.35), ("qpsk", 999, 0.35), ("qpsk", 4_800, 0.6)] {
        assert!(Message::new(row, rate, rolloff).is_none(), "{row} {rate} {rolloff}");
    }
}
