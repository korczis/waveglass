//! What a voice receiver does beside demodulating: silence while nobody speaks, a channel that follows
//! its carrier, and the tone that names whom a call is for. The measuring and the usual decisions are
//! algoglyph's; a profile's rules (ADR 0026) may decide instead, asked once a block.
use algoglyph_kernels::dsp::afc::AfcRules;
use algoglyph_kernels::dsp::ctcss::{Ctcss, TONES};
use algoglyph_kernels::dsp::narrow::{AmReceiver, NfmReceiver};
use algoglyph_kernels::dsp::squelch::{Squelch, SquelchRules};
use serde_json::{json, Value};

/// What asks a profile's rules: the decision's name and what is given, to the answer and what was wrong
/// with the rule. Without a rule of that name it answers nothing.
pub type Ask<'a> = &'a dyn Fn(&str, &Value) -> Option<(Value, Option<String>)>;

/// How far below the opening the squelch closes: a voice at its edge does not flutter.
const CLOSES: f32 = 0.7;
/// How fast the channel follows its carrier, seconds.
const FOLLOWS_S: f64 = 0.2;
/// A carrier read farther off than this is a neighbour's, Hz: algoglyph moves a channel 4 kHz at most, and one that
/// reaches in from 10 kHz away reads above 5 kHz.
const NEIGHBOUR_HZ: f64 = 4_500.0;
/// The most algoglyph's squelch takes: dB, and seconds.
const MOST: (f32, f32) = (40.0, 10.0);

/// The settings of a voice receiver; each is off at 0.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Voice {
    /// How far a signal must quiet the noise above the voice before the channel opens, dB.
    pub squelch: u32,
    /// How long the squelch stays open after the signal has gone, ms.
    pub hang: u32,
    /// The farthest the channel follows a carrier, Hz.
    pub afc: u32,
    /// Read the CTCSS tone; FM only.
    pub ctcss: bool,
}
impl Voice {
    /// Following a carrier needs to know when one is there, so it brings a squelch that lets all through.
    fn reads(self) -> bool { self.squelch > 0 || self.afc > 0 }
    fn squelch_rules(self) -> SquelchRules {
        let open_db = if self.squelch == 0 { SquelchRules::default().open_db } else { self.squelch as f32 };
        SquelchRules { open_db, close_db: CLOSES * open_db, hang_s: self.hang as f32 / 1e3 }
    }
}

/// What a voice receiver says of its channel.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Said {
    /// Whether it is heard; none without a squelch.
    pub open: Option<bool>,
    /// The noise above the voice, dB from an empty channel's; the lower the clearer.
    pub noise_db: Option<f32>,
    /// How far the carrier lies from where the channel was tuned, Hz; none while nobody is there.
    pub off_hz: Option<f64>,
    /// How far the channel is moved, Hz.
    pub moved_hz: f64,
    /// The CTCSS tone, Hz.
    pub tone_hz: Option<f32>,
    /// What was wrong with a rule; the usual decision stands in its place.
    pub wrong: Option<String>,
}

/// The two receivers of voices, as one thing to set and to ask.
pub(crate) trait Speaks {
    /// From `was`, what it runs with, to `v`; none for a new one.
    fn set(&mut self, was: Option<Voice>, v: Voice) -> bool;
    /// Follow a carrier so far, Hz; 0: stay.
    fn reach(&mut self, hz: u32) -> bool;
    fn squelch(&mut self) -> Option<&mut Squelch>;
    fn offset(&self) -> (f64, f64);
    fn correct(&mut self, hz: f64);
    fn tone(&self) -> Option<f32>;
}
macro_rules! speaks {
    ($receiver:ty, $ctcss:expr, $tone:expr) => {
        impl Speaks for $receiver {
            fn set(&mut self, was: Option<Voice>, v: Voice) -> bool {
                let rules = v.squelch_rules();
                // one that runs takes other rules as it is: made anew it starts shut, a hole in the voice
                let keeps = v.reads() && rules.open_db <= MOST.0 && rules.hang_s <= MOST.1;
                let kept = self.squelch_mut().filter(|_| keeps).map(|s| s.rules = rules).is_some();
                let fits = (kept || self.set_squelch(v.reads().then_some(rules))) && self.reach(v.afc);
                if v.afc == 0 { self.afc_mut().correct(0.0); }
                if let Some(s) = self.squelch_mut() { s.forced = (v.squelch == 0).then_some(true); }
                if was.map(|w| w.ctcss) != Some(v.ctcss) { $ctcss(self, v.ctcss); }
                fits
            }
            fn reach(&mut self, hz: u32) -> bool { self.set_afc((hz > 0).then_some(AfcRules { reach_hz: hz.into(), time_s: FOLLOWS_S })) }
            fn squelch(&mut self) -> Option<&mut Squelch> { self.squelch_mut() }
            fn offset(&self) -> (f64, f64) { (self.afc().offset_hz(), self.afc().correction_hz()) }
            fn correct(&mut self, hz: f64) { self.afc_mut().correct(hz) }
            fn tone(&self) -> Option<f32> { $tone(self) }
        }
    };
}
speaks!(NfmReceiver, |r: &mut NfmReceiver, on: bool| r.set_ctcss(on.then(|| Ctcss::new(&TONES)).flatten()), |r: &NfmReceiver| r.tone_hz());
speaks!(AmReceiver, |_: &mut AmReceiver, _: bool| (), |_: &AmReceiver| None);

/// After a block: what was heard, and what the profile's rules make of it for the next one. `before` is the
/// correction the block began with.
pub(crate) fn decide(r: &mut dyn Speaks, v: Voice, before: f64, ask: Ask) -> Said {
    let (offset, mut moved) = r.offset();
    if v.afc > 0 {
        let ours = offset.abs() <= NEIGHBOUR_HZ;
        r.reach(if ours { v.afc } else { 0 });
        if !ours { r.correct(0.0); moved = 0.0; }
    }
    let tone_hz = r.tone();
    let rules = v.squelch_rules();
    let mut said = Said { moved_hz: moved, tone_hz, ..Said::default() };
    let Some(s) = r.squelch() else { return said };
    let h = s.heard();
    // the reading of an empty channel is noise, not an offset
    let there = -h.noise_db >= rules.close_db;
    said.noise_db = Some(h.noise_db);
    said.off_hz = there.then_some(offset);
    let tone = tone_hz.unwrap_or(0.0);
    if v.squelch > 0 {
        said.open = Some(h.open);
        let given = json!({ "open": h.open, "noise_db": h.noise_db, "level_db": h.level_db, "tone_hz": tone, "off_hz": offset - moved, "open_db": rules.open_db, "close_db": rules.close_db });
        // without a rule it decides by itself again, also where a rule did before
        let (forced, wrong) = ask("squelch", &given).map_or((None, None), |(open, wrong)| (open.as_bool(), wrong));
        s.forced = forced;
        said.wrong = wrong;
    }
    if v.afc > 0 {
        let given = json!({ "usual": moved, "before": before, "off_hz": offset - moved, "tone_hz": tone, "heard": there });
        if let Some((hz, wrong)) = ask("afc", &given) {
            let hz = hz.as_f64().unwrap_or(moved);
            r.correct(hz);
            said.moved_hz = hz;
            said.wrong = said.wrong.or(wrong);
        }
    }
    said
}
