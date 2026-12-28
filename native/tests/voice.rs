//! What a voice receiver decides beside demodulating, on carriers made by algoglyph: the squelch, the
//! following of a carrier, the tone, and a profile's rules in their place.
use algoglyph_kernels::dsp::synth::{add_noise, am, fm, tones};
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};
use waveglass_dsp::receiver::{How, Receiver, Said, Voice};

const RATE: u32 = 400_000;
const BLOCK: usize = 8_000;

/// A second of a voice `off` Hz beside the channel with a tone under it, over noise; or of noise alone.
fn sent(is_am: bool, off: f64, tone: f64) -> Vec<C32> {
    let (fs, n) = (f64::from(RATE), RATE as usize);
    let sound = tones(&[tone, 700.0], 0.3, fs, n);
    let mut iq = if is_am { am(&sound, fs, off, 0.8, -30.0) } else { fm(&sound, fs, off, 2_500.0, -30.0) };
    add_noise(&mut iq, -50.0, 5);
    iq
}
fn noise() -> Vec<C32> {
    let mut iq = vec![C32::new(0.0, 0.0); RATE as usize];
    add_noise(&mut iq, -50.0, 9);
    iq
}
fn how(is_am: bool, voice: Voice) -> How {
    if is_am { How::AmVoice { width: 10_000, voice } } else { How::FmVoice { width: 12_000, deviation: 2_500, audio_cut: 3_500, voice } }
}
type Rule = fn(&str, &Value) -> Option<(Value, Option<String>)>;
fn none(_: &str, _: &Value) -> Option<(Value, Option<String>)> { None }
/// The sound of the last half second and what was said at its end.
fn heard(r: &mut Receiver, iq: &[C32], rule: Rule) -> (f32, Said) {
    let mut out = Vec::new();
    iq.chunks(BLOCK).for_each(|b| r.process_by(b, &mut out, &rule));
    let loud = out[out.len() / 2..].iter().fold(0.0f32, |a, x| a.max(x.abs()));
    (loud, r.said().unwrap().clone())
}

#[test]
fn a_squelch_is_silent_in_noise_and_opens_for_a_voice() {
    for (is_am, squelch) in [(false, 6), (true, 4)] {
        let mut r = Receiver::new(RATE, 0.0, how(is_am, Voice { squelch, ..Voice::default() })).unwrap();
        let (loud, said) = heard(&mut r, &noise(), none);
        assert!(loud < 1e-3 && said.open == Some(false) && said.off_hz.is_none(), "{is_am}: {loud} {said:?}");
        let (loud, said) = heard(&mut r, &sent(is_am, 0.0, 88.5), none);
        assert!(loud > 0.05 && said.open == Some(true) && said.noise_db.unwrap() < -6.0, "{is_am}: {loud} {said:?}");
    }
}
#[test]
fn a_channel_follows_its_carrier_and_comes_back() {
    for is_am in [false, true] {
        let mut r = Receiver::new(RATE, 0.0, how(is_am, Voice { afc: 2_000, ..Voice::default() })).unwrap();
        let (_, said) = heard(&mut r, &sent(is_am, 900.0, 88.5), none);
        assert!((said.off_hz.unwrap() - 900.0).abs() < 60.0 && (said.moved_hz - 900.0).abs() < 60.0, "{is_am}: {said:?}");
        assert_eq!(said.open, None, "no squelch was asked for, so nothing is shut");
        // it goes no farther than it may
        let mut near = Receiver::new(RATE, 0.0, how(is_am, Voice { afc: 300, ..Voice::default() })).unwrap();
        assert!((heard(&mut near, &sent(is_am, 900.0, 88.5), none).1.moved_hz - 300.0).abs() < 1.0);
        r.follow(how(is_am, Voice::default())).unwrap();
        assert_eq!(heard(&mut r, &sent(is_am, 900.0, 88.5), none).1, Said { tone_hz: None, ..Said::default() });
    }
}
#[test]
fn a_tone_is_named_and_a_rule_opens_for_it_alone() {
    let voice = Voice { squelch: 6, hang: 250, afc: 0, ctcss: true };
    let ours: Rule = |name, given| (name == "squelch").then(|| ((given["tone_hz"] == 88.5).into(), None));
    for (tone, opens) in [(88.5, true), (100.0, false)] {
        let mut r = Receiver::new(RATE, 0.0, how(false, voice)).unwrap();
        let (loud, said) = heard(&mut r, &sent(false, 0.0, tone), ours);
        assert_eq!((said.tone_hz.map(f64::from), said.open), (Some(tone), Some(opens)));
        assert_eq!(loud > 0.05, opens, "{tone}: {loud}");
    }
}
#[test]
fn a_rule_moves_the_channel_and_a_broken_one_is_said() {
    let voice = Voice { squelch: 6, hang: 250, afc: 2_000, ctcss: false };
    let mut r = Receiver::new(RATE, 0.0, how(false, voice)).unwrap();
    let (_, said) = heard(&mut r, &sent(false, 900.0, 88.5), |name, given| {
        (name == "afc").then(|| (json!(given["usual"].as_f64().unwrap().min(500.0)), None))
    });
    assert!((said.moved_hz - 500.0).abs() < 1.0, "{said:?}");
    let (_, said) = heard(&mut r, &sent(false, 0.0, 88.5), |name, given| {
        Some((if name == "afc" { given["usual"].clone() } else { true.into() }, Some(format!("{name} failed"))))
    });
    assert_eq!((said.wrong.as_deref(), said.open), (Some("squelch failed"), Some(true)));
}
#[test]
fn what_runs_is_changed_without_a_new_start() {
    let (a, b) = (how(false, Voice { squelch: 6, hang: 250, afc: 100, ctcss: true }), how(false, Voice::default()).at(8_000));
    assert_eq!((a.lasting(), a.voice().unwrap().squelch), (b.lasting(), 6));
    assert_ne!(a.lasting(), how(true, Voice::default()).lasting());
    assert_eq!((How::BROADCAST.voice(), How::BROADCAST.lasting()), (None, How::BROADCAST.at(0)));
    let mut r = Receiver::new(RATE, 0.0, a).unwrap();
    r.follow(b).unwrap();
    assert_eq!(r.width(), 8_000);
    assert!(r.follow(how(false, Voice { squelch: 90, ..Voice::default() })).unwrap_err().contains("refused"));
    assert!(Receiver::new(RATE, 0.0, how(false, Voice { afc: 9_000, ..Voice::default() })).is_err());
    assert!(Receiver::new(RATE, 0.0, How::BROADCAST).unwrap().said().is_none());
}

// ---- the sound itself, not only what is said of it
/// A second of 1 kHz `off` Hz beside the channel, about 30 dB over the noise in 12 kHz.
fn speech(is_am: bool, off: f64, seed: u64) -> Vec<C32> {
    let (fs, n) = (f64::from(RATE), RATE as usize);
    let sound = tones(&[1_000.0], 0.6, fs, n);
    let mut iq = if is_am { am(&sound, fs, off, 0.8, -30.0) } else { fm(&sound, fs, off, 2_500.0, -30.0) };
    add_noise(&mut iq, -45.0, seed);
    iq
}
/// All of the sound, clipped as the sixteen bits of a stream clip it.
fn sound(r: &mut Receiver, iq: &[C32]) -> Vec<f32> {
    let mut out = Vec::new();
    iq.chunks(BLOCK).for_each(|b| r.process(b, &mut out));
    out.iter().map(|v| v.clamp(-1.0, 1.0)).collect()
}
/// `hz` against everything else that is heard, dB; what stands still counts as well, it takes the room of the voice.
fn sinad(x: &[f32], hz: f64) -> f64 {
    let (mut re, mut im, mut all) = (0.0, 0.0, 0.0);
    for (i, v) in x.iter().enumerate() {
        let (s, c) = (std::f64::consts::TAU * hz * i as f64 / 48_000.0).sin_cos();
        re += f64::from(*v) * c;
        im += f64::from(*v) * s;
        all += f64::from(*v).powi(2);
    }
    let tone = 2.0 * (re * re + im * im) / x.len() as f64;
    10.0 * (tone / (all - tone).max(1e-12)).log10()
}
/// The largest step from one sample to the next.
fn step(x: &[f32]) -> f32 {
    x.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0, f32::max)
}

/// A cheap radio's crystal is off by some ppm. What a listener gets of it, with and without the AFC.
#[test]
fn a_sender_off_the_dial_is_heard_clean_where_it_is_followed() {
    for is_am in [false, true] {
        let clean = |off: f64, afc: u32| {
            let mut r = Receiver::new(RATE, 0.0, how(is_am, Voice { squelch: if is_am { 2 } else { 4 }, afc, ..Voice::default() })).unwrap();
            sinad(&sound(&mut r, &speech(is_am, off, 3))[24_000..], 1_000.0)
        };
        let there = clean(0.0, 0);
        assert!(there > 20.0, "am {is_am}, on the dial: {there:.1} dB");
        for off in [0.0, 1_500.0, -1_500.0, 3_000.0, -3_000.0, 4_000.0] {
            let got = clean(off, 4_000);
            assert!(got > there - 3.0, "am {is_am}, {off} Hz off: {got:.1} dB, on the dial {there:.1}");
        }
        if !is_am { assert!(clean(4_000.0, 0) < there - 10.0, "without it: {:.1} dB", clean(4_000.0, 0)); }
    }
}
/// Shut is silent to the last bit, and neither the opening nor the shutting is a click of its own.
#[test]
fn a_shut_squelch_gives_zeros_and_moves_without_a_click() {
    for is_am in [false, true] {
        let voice = Voice { squelch: if is_am { 2 } else { 4 }, ..Voice::default() };
        let call = [noise(), speech(is_am, 0.0, 4), noise(), noise()].concat();
        let gated = sound(&mut Receiver::new(RATE, 0.0, how(is_am, voice)).unwrap(), &call);
        let free = sound(&mut Receiver::new(RATE, 0.0, how(is_am, Voice::default())).unwrap(), &call);
        let on = |x: &f32| *x != 0.0;
        let (opens, shuts) = (gated.iter().position(on).unwrap(), gated.iter().rposition(on).unwrap());
        assert!((48_000..52_800).contains(&opens), "opens within a tenth of a second: {opens}");
        assert!((96_000..120_000).contains(&shuts), "shuts within half a second: {shuts}");
        assert!(gated[..opens].iter().chain(&gated[shuts + 1..]).all(|v| *v == 0.0));
        assert!(step(&gated) <= 1.05 * step(&free), "am {is_am}: a step of {} where the receiver itself makes {}", step(&gated), step(&free));
        // it rises and falls over a hundredth of a second: its first and its last millisecond are faint
        let loud = |x: &[f32]| x.iter().fold(0.0f32, |m, v| m.max(v.abs()));
        for edge in [&gated[opens..opens + 48], &gated[shuts - 47..=shuts]] {
            assert!(loud(edge) < 0.2 * loud(&free), "am {is_am}: {} beside {}", loud(edge), loud(&free));
        }
    }
}
/// The hold: a fade shorter than it cuts nothing, and after the call it lasts as long as was asked.
#[test]
fn a_squelch_stays_open_for_as_long_as_it_is_told() {
    for is_am in [false, true] {
        let gone = |hang: u32| {
            let voice = Voice { squelch: if is_am { 2 } else { 4 }, hang, ..Voice::default() };
            let x = sound(&mut Receiver::new(RATE, 0.0, how(is_am, voice)).unwrap(), &[speech(is_am, 0.0, 4), noise(), noise()].concat());
            (x.iter().rposition(|v| *v != 0.0).unwrap() as f64 - 48_000.0) / 48.0
        };
        let at_once = gone(0);
        assert!((0.0..100.0).contains(&at_once), "am {is_am}: {at_once} ms");
        for hang in [250, 1_000] {
            let longer = gone(hang) - at_once;
            assert!((longer - f64::from(hang)).abs() < 25.0, "am {is_am}: {longer} ms for {hang}");
        }
        // a fade of a fifth of a second in the middle of the call
        let mut call = speech(is_am, 0.0, 4);
        call.extend(&noise()[..RATE as usize / 5]);
        call.extend(speech(is_am, 0.0, 6));
        let cut = |hang| {
            let x = sound(&mut Receiver::new(RATE, 0.0, how(is_am, Voice { squelch: if is_am { 2 } else { 4 }, hang, ..Voice::default() })).unwrap(), &call);
            x[24_000..].iter().filter(|v| **v == 0.0).count()
        };
        assert!(cut(0) > 2_400 && cut(250) < 48, "am {is_am}: {} and {} samples of silence", cut(0), cut(250));
    }
}
/// Naming a tone only listens: not one sample of the voice changes.
#[test]
fn reading_a_tone_leaves_the_sound_as_it_is() {
    let of = |ctcss| {
        let mut r = Receiver::new(RATE, 0.0, how(false, Voice { squelch: 4, hang: 250, afc: 2_500, ctcss })).unwrap();
        let x = sound(&mut r, &sent(false, 800.0, 88.5));
        (x, r.said().unwrap().tone_hz)
    };
    let (with, without) = (of(true), of(false));
    assert_eq!((with.1, without.1), (Some(88.5), None));
    assert!(with.0.iter().any(|v| v.abs() > 0.05) && with.0 == without.0);
}

// ---- beside other channels, and what is changed while somebody speaks
/// A second of a voice that comes and goes four times a second and swings its carrier `dev` Hz, `off` Hz beside
/// the channel at `db` dBFS.
fn beside(off: f64, dev: f64, db: f64) -> Vec<C32> {
    let (fs, n) = (f64::from(RATE), RATE as usize);
    let sound: Vec<f64> = tones(&[520.0, 1_130.0, 2_370.0], 0.33, fs, n).iter().enumerate()
        .map(|(i, v)| v * (0.5 + 0.5 * (std::f64::consts::TAU * 4.0 * i as f64 / fs).sin())).collect();
    fm(&sound, fs, off, dev, db)
}
/// Together, over noise that is -80 dBFS in a channel of 12 kHz.
fn on_the_air(sent: &[Vec<C32>], seed: u64) -> Vec<C32> {
    let mut all = vec![C32::new(0.0, 0.0); RATE as usize];
    for one in sent { for (a, b) in all.iter_mut().zip(one) { a.re += b.re; a.im += b.im; } }
    add_noise(&mut all, -80.0 + 10.0 * (f64::from(RATE) / 12_000.0).log10(), seed);
    all
}
/// CB's channels stand 10 kHz apart, a PMR's 12.5: a strong neighbour reaches into this one, but it is not the
/// transmitter that is off its frequency, and the channel does not go to it.
#[test]
fn a_neighbour_does_not_pull_the_channel_to_itself() {
    for (off, dev, db) in [(10_000.0, 2_000.0, -30.0), (-10_000.0, 2_500.0, -40.0), (10_000.0, 2_500.0, -20.0), (12_500.0, 5_000.0, -30.0), (-12_500.0, 2_500.0, -10.0)] {
        for squelch in [4, 0] {
            let mut r = Receiver::new(RATE, 0.0, how(false, Voice { squelch, hang: 250, afc: 2_500, ctcss: false })).unwrap();
            sound(&mut r, &on_the_air(&[beside(off, dev, db)], 3));
            assert_eq!(r.said().unwrap().moved_hz, 0.0, "{off} Hz away, {dev} Hz of swing, {db} dBFS, squelch {squelch}");
            // the next to call in this channel is followed at once, whoever spoke beside it before
            sound(&mut r, &on_the_air(&[beside(1_200.0, 2_500.0, -60.0)], 4));
            let moved = r.said().unwrap().moved_hz;
            assert!((moved - 1_200.0).abs() < 100.0, "{off} Hz away before: {moved}");
        }
    }
}
/// A setting that is moved while somebody speaks is taken up without a hole in the voice.
#[test]
fn a_setting_changed_in_a_call_cuts_nothing() {
    let voice = Voice { squelch: 4, hang: 250, afc: 2_000, ctcss: true };
    let others = [("squelch", Voice { squelch: 5, ..voice }), ("hang", Voice { hang: 500, ..voice }), ("afc", Voice { afc: 1_500, ..voice }), ("ctcss", Voice { ctcss: false, ..voice })];
    for is_am in [false, true] {
        for (what, other) in others {
            let mut r = Receiver::new(RATE, 0.0, how(is_am, voice)).unwrap();
            sound(&mut r, &speech(is_am, 0.0, 4));
            r.follow(how(is_am, other)).unwrap();
            assert_eq!(r.said().unwrap().open, Some(true));
            let after = sound(&mut r, &speech(is_am, 0.0, 5));
            let quiet = after.windows(96).filter(|w| w.iter().all(|v| v.abs() < 1e-3)).count();
            assert_eq!(quiet, 0, "am {is_am}, {what}: {quiet} samples of silence");
        }
    }
    // another reach keeps the tone that was named
    let mut r = Receiver::new(RATE, 0.0, how(false, voice)).unwrap();
    heard(&mut r, &sent(false, 0.0, 88.5), none);
    r.follow(how(false, Voice { afc: 1_500, ..voice })).unwrap();
    r.process(&sent(false, 0.0, 88.5)[..BLOCK], &mut Vec::new());
    assert_eq!(r.said().unwrap().tone_hz, Some(88.5));
}
/// The receiver runs on when only the rules go: what the last one said does not stand for ever.
#[test]
fn a_rule_that_is_gone_decides_no_longer() {
    let mut r = Receiver::new(RATE, 0.0, how(false, Voice { squelch: 6, ..Voice::default() })).unwrap();
    let shut: Rule = |name, _| (name == "squelch").then(|| (false.into(), None));
    assert_eq!(heard(&mut r, &sent(false, 0.0, 88.5), shut).1.open, Some(false));
    assert_eq!(heard(&mut r, &sent(false, 0.0, 88.5), none).1.open, Some(true));
    let open: Rule = |name, _| (name == "squelch").then(|| (true.into(), None));
    assert_eq!(heard(&mut r, &noise(), open).1.open, Some(true));
    assert_eq!(heard(&mut r, &noise(), none).1.open, Some(false));
}
/// The tones nearest to each other are 2.3 Hz apart, and a cheap sender is off by some tenths of a percent.
#[test]
fn a_tone_is_never_named_for_its_neighbour() {
    for pair in [[67.0, 69.3], [159.8, 162.2], [165.5, 167.9], [177.3, 179.9], [250.3, 254.1]] {
        for (tone, off) in pair.into_iter().zip([1.003, 0.997]) {
            let mut r = Receiver::new(RATE, 0.0, how(false, Voice { squelch: 4, hang: 250, afc: 2_500, ctcss: true })).unwrap();
            let mut named = Vec::new();
            for b in sent(false, 800.0, tone * off).chunks(BLOCK) { r.process(b, &mut Vec::new()); named.extend(r.said().unwrap().tone_hz); }
            assert!(!named.is_empty() && named.iter().all(|t| (f64::from(*t) - tone).abs() < 0.01), "{tone}: {named:?}");
        }
    }
}
