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
    let voice = Voice { squelch: 6, afc: 0, ctcss: true };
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
    let voice = Voice { squelch: 6, afc: 2_000, ctcss: false };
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
    let (a, b) = (how(false, Voice { squelch: 6, afc: 100, ctcss: true }), how(false, Voice::default()).at(8_000));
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
