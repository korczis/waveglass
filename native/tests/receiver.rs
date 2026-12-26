//! The receiver on the simulated radio: every mode, the wire's forms, and what it refuses.
use std::f64::consts::TAU;

use algoglyph_kernels::dsp::C32;
use serde_json::Value;
use waveglass_dsp::receiver::{pcm, reach, Channel, Mode, Receiver, AUDIO_RATE, MODES};
use waveglass_dsp::sim::Sim;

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
fn wfm(how: &[(&str, f64)]) -> Receiver { Receiver::new(2_000_000, 300_000.0, "wfm", how).unwrap() }

#[test]
fn every_mode_gives_the_tone_its_station_sends() {
    for (mode, hz, tone) in [("wfm", 97_700_000, 660.0), ("nfm", 446_056_250, 1000.0), ("am", 124_450_000, 700.0)] {
        let mut r = Receiver::new(2_000_000, 300_000.0, mode, &[]).unwrap();
        let x = listen(&mut r, &mut air(hz - 300_000, 2_000_000), 0.6, 2_000_000, 65_536);
        assert!((x.len() as f64 - 0.6 * 48_000.0).abs() < 20.0, "{mode}: {}", x.len());
        let x = &x[x.len() - 14_400..]; // 0.3 s: whole periods of each tone
        assert!(rms(x) > 0.05 && part(x, tone) > 0.95, "{mode}: {} of {}", part(x, tone), rms(x));
    }
}
#[test]
fn every_rate_a_radio_offers_works_in_blocks_of_any_size() {
    for rate in [4_000_000, 10_000_000, 20_000_000] {
        let hear = |block| {
            let mut r = Receiver::new(rate, 300_000.0, "wfm", &[]).unwrap();
            listen(&mut r, &mut air(97_400_000, rate), 0.15, rate, block)
        };
        let (a, b) = (hear(40_000), hear(12_345));
        assert!(part(&a[a.len() - 4_800..], 660.0) > 0.95, "{rate}");
        assert!(a.iter().zip(&b).all(|(a, b)| (a - b).abs() < 1e-3), "{rate}");
    }
}
#[test]
fn stereo_and_rds_come_from_a_station_that_sends_them() {
    let (mut s, mut r) = (air(98_800_000, 2_000_000), wfm(&[("stereo", 1.0)]));
    let x = listen(&mut r, &mut s, 1.5, 2_000_000, 100_000);
    let side = |i: usize| rms(&x[x.len() / 2..].iter().skip(i).step_by(2).copied().collect::<Vec<_>>());
    assert!(r.channels() == 2 && side(0) > 0.05 && side(1) < side(0) / 10.0, "{} {}", side(0), side(1));
    let blocks = {
        let q = r.quality().unwrap();
        assert!((q.pilot - 0.09).abs() < 0.01 && q.separation > 0.9 && q.snr > 20.0 && q.cutoff > 10_000.0 && q.synced, "{q:?}");
        assert_eq!((q.rds.pi, q.rds.ps.as_deref(), q.rds.pty), (Some(0xC0DE), Some("SIM FM 3"), 10));
        q.rds.blocks
    };
    r.set("width", 163_000.0).unwrap(); // and a new width keeps all of it
    assert_eq!(r.width(), 160_000);
    listen(&mut r, &mut s, 1.0, 2_000_000, 100_000);
    let q = r.quality().unwrap();
    assert!(q.rds.ps.as_deref() == Some("SIM FM 3") && q.rds.blocks >= blocks + 30 && q.separation > 0.9);
}
#[test]
fn a_station_without_a_pilot_has_none_and_the_blend_can_be_off() {
    let mut r = Receiver::new(2_000_000, 300_000.0, "wfm", &[("blend", 0.0)]).unwrap();
    listen(&mut r, &mut air(97_400_000, 2_000_000), 0.3, 2_000_000, 65_536);
    let q = r.quality().unwrap();
    assert_eq!((q.pilot, q.cutoff, q.rds.pi, r.channels()), (0.0, 15_000.0, None, 1));
}
#[test]
fn the_width_decides_what_a_close_neighbour_leaves_in_the_channel() {
    for (mode, near, narrow, wide) in [("nfm", 7e3, 4_000, 16_000), ("am", 7e3, 2_000, 16_000), ("wfm", 120e3, 100_000, 260_000)] {
        let level = |hz: f64, width| {
            let mut r = Receiver::new(2_000_000, 300_000.0, mode, &[]).unwrap();
            r.set("width", f64::from(width)).unwrap();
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
    Receiver::new(400_000, 0.0, "wfm", &[]).unwrap().process(&iq, &mut x);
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
        for (m, side) in MODES.iter().flat_map(|m| [(m, 1.0), (m, -1.0)]) {
            let at = side * reach(rate) as f64;
            assert!(Receiver::new(rate, at, m.id, &[("width", f64::from(m.max))]).is_ok(), "{} at {at} of {rate}", m.id);
            assert!(Channel::new(rate, at).is_ok());
        }
    }
    let past = &[("width", 260_000.0)];
    assert!(Receiver::new(2_400_000, 1_080_000.0, "wfm", past).is_err(), "the 45 % that were let through before");
}
#[test]
fn what_it_cannot_receive_it_says() {
    let no = |rate, offset, mode, how: &[(&str, f64)]| Receiver::new(rate, offset, mode, how).err().unwrap_or_default();
    assert_eq!(no(2_000_000, 0.0, "ssb", &[]), "mode must be one of wfm, am, usb, lsb, nfm");
    assert_eq!(no(2_500_000, 0.0, "wfm", &[]), "rate 2500000 is not a multiple of 400000");
    assert_eq!(no(2_000_000, 0.0, "wfm", &[("width", 90_000.0)]), "width for wfm must be 100000..260000 Hz");
    for m in MODES.iter() {
        assert!(no(2_000_000, 995e3, m.id, &[]).starts_with(&format!("no {} receiver 995000 Hz", m.id)));
        assert!(m.width(m.max + 1).is_err() && m.width(m.min - 1).is_err());
        assert_eq!((m.width(m.width), m.width(m.min + m.step / 2)), (Ok(m.width), Ok(m.min + m.step)));
    }
    assert!(Channel::new(0, 0.0).is_err() && Channel::new(2_000_000, 995e3).err().unwrap().starts_with("no channel"));
    assert_eq!(Mode::of("am").unwrap().label, "AM (DSB-FC)");
    // a wide filter that no longer fits beside the edge of the band
    let mut r = Receiver::new(2_000_000, 880e3, "wfm", &[("width", 100_000.0)]).unwrap();
    assert!(r.set("width", 260_000.0).err().unwrap().starts_with("the wfm receiver refused width 260000 Hz"));
    assert_eq!(r.width(), 100_000);
}
/// A carrier 1 kHz above the dial is a tone of 1 kHz in the upper sideband and nothing in the lower.
#[test]
fn a_sideband_is_heard_and_the_other_one_is_not() {
    let heard = |mode, side: f64| {
        let mut r = Receiver::new(2_000_000, 300_000.0, mode, &[]).unwrap();
        let iq: Vec<C32> = (0..600_000).map(|n| { let (s, c) = (TAU * (300e3 + side * 1e3) * f64::from(n) / 2e6).sin_cos(); C32::new(0.1 * c as f32, 0.1 * s as f32) }).collect();
        let mut x = Vec::new();
        r.process(&iq, &mut x);
        let x = &x[x.len() - 4_800..];
        (rms(x), part(x, 1_000.0))
    };
    let ((up, tone), (other, _)) = (heard("usb", 1.0), heard("usb", -1.0));
    assert!(up > 0.05 && tone > 0.95 && other < up / 30.0, "{up} {tone} {other}");
    let ((down, tone), (other, _)) = (heard("lsb", -1.0), heard("lsb", 1.0));
    assert!(down > 0.05 && tone > 0.95 && other < down / 30.0, "{down} {tone} {other}");
}
#[test]
fn every_setting_is_told_while_it_plays_and_a_refused_one_changes_nothing() {
    for m in MODES.iter() {
        let mut r = Receiver::new(2_000_000, 300_000.0, m.id, &[]).unwrap();
        for s in m.shown().as_array().unwrap() {
            let id = s["id"].as_str().unwrap();
            let other = if s["switch"] == true { 1.0 - s["default"].as_f64().unwrap() } else { s["min"].as_f64().or(s["options"][1]["value"].as_f64()).unwrap() };
            r.set(id, other).unwrap();
            assert_eq!(r.get(id), Some(other), "{} {id}", m.id);
            assert!(r.set(id, -1.0).is_err() && r.get(id) == Some(other), "{} {id}", m.id);
        }
        assert!(r.set("colour", 1.0).is_err() && r.get("colour").is_none());
        let mut x = Vec::new();
        r.process(&vec![C32::new(0.1, 0.0); 200_000], &mut x);
        assert!(!x.is_empty(), "{} still plays", m.id);
    }
}
