//! The receiver: a channel of wideband IQ to audio, by algoglyph's kernels. The modes, their settings
//! and the chain of each are algoglyph's (`dsp::modem::live`); here is which of them give sound, and the
//! form the audio takes on the wire. A mode algoglyph adds appears here by itself.
use std::sync::LazyLock;

use algoglyph_kernels::dsp::fm::{Channelizer, WfmReceiver};
use algoglyph_kernels::dsp::modem::live::{Choice, Setting, LIVE};
use algoglyph_kernels::dsp::modem::stream::Stream;
use algoglyph_kernels::dsp::modem::variants::{find, Answer};
use algoglyph_kernels::dsp::rds::RdsState;
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};

pub const AUDIO_RATE: u32 = 48_000;
/// The rate a channel is brought down to; every rate of a radio is a multiple of it.
pub const COMPOSITE_RATE: u32 = 400_000;
/// WFM: the filter passes half the width either side of the carrier and stops this much further.
const WFM_TRANSITION: f64 = 60_000.0;
/// The mode a radio starts in. It is received by algoglyph's own WFM receiver, not through its list of
/// live ones, because that one also reads RDS and says how good the station is.
pub const FIRST: &str = "wfm";

/// A mode that gives sound, with what a listener may set. The width of its channel filter, the whole
/// channel in Hz, stands out of the settings: its default, its range, and the step it is moved by.
#[derive(Debug, PartialEq)]
pub struct Mode {
    pub id: &'static str,
    pub label: &'static str,
    pub settings: &'static [Setting],
    pub width: u32,
    pub min: u32,
    pub max: u32,
    pub step: u32,
}
/// Every live row of algoglyph's that answers with sound, the first one first.
pub static MODES: LazyLock<Vec<Mode>> = LazyLock::new(|| {
    let mut all: Vec<Mode> = LIVE.iter().filter_map(|l| {
        let row = find(l.id).filter(|v| v.recipe.answer() == Answer::Audio)?;
        let width = l.settings.iter().find(|s| s.id == "width")?;
        let Choice::Range { min, max, step } = width.choice else { return None };
        Some(Mode { id: l.id, label: row.name, settings: l.settings, width: width.default as u32, min: min as u32, max: max as u32, step: step as u32 })
    }).collect();
    all.sort_by_key(|m| m.id != FIRST);
    all
});

impl Mode {
    pub fn of(id: &str) -> Result<&'static Self, String> {
        MODES.iter().find(|m| m.id == id).ok_or_else(|| format!("mode must be one of {}", MODES.iter().map(|m| m.id).collect::<Vec<_>>().join(", ")))
    }
    /// `width` on the mode's step, or what the range is (proofs/Waveglass/Width.lean).
    pub fn width(&self, width: u32) -> Result<u32, String> {
        if !(self.min..=self.max).contains(&width) {
            return Err(format!("width for {} must be {}..{} Hz", self.id, self.min, self.max));
        }
        Ok((width + self.step / 2) / self.step * self.step)
    }
    /// The settings as a page draws its controls from, every value a number.
    pub fn shown(&self) -> Value {
        self.settings.iter().map(|s| {
            let mut one = json!({ "id": s.id, "label": s.label, "about": s.about, "unit": s.unit, "default": s.default });
            match s.choice {
                Choice::Range { min, max, step } => (one["min"], one["max"], one["step"]) = (json!(min), json!(max), json!(step)),
                Choice::Of(all) => one["options"] = all.iter().map(|(value, label)| json!({ "value": value, "label": label })).collect(),
                Choice::Switch => one["switch"] = json!(true),
            }
            one
        }).collect()
    }
    /// `value` for the setting `id`, or what it takes.
    pub fn takes(&self, id: &str, value: f64) -> Result<(&'static Setting, f64), String> {
        let Some(s) = self.settings.iter().find(|s| s.id == id) else {
            return Err(format!("the settings of {} are {}, not {id}", self.id, self.settings.iter().map(|s| s.id).collect::<Vec<_>>().join(", ")));
        };
        if id == "width" {
            return Ok((s, f64::from(self.width(value as u32)?)));
        }
        if s.choice.takes(value) {
            return Ok((s, value));
        }
        let takes = match s.choice {
            Choice::Range { min, max, .. } => format!("{min}..{max} {}", s.unit),
            Choice::Of(all) => format!("one of {}", all.iter().map(|(v, _)| v.to_string()).collect::<Vec<_>>().join(", ")),
            Choice::Switch => "0 or 1".into(),
        };
        Err(format!("{id} for {} must be {}", self.id, takes.trim_end()))
    }
}

/// How far from the centre of a band a channel of any mode and width may lie: clear of the radio's
/// own filter, and with the widest channel's stopband still inside. Past it the kernels refuse.
pub fn reach(rate: u32) -> i64 {
    let edge = i64::from(rate / 2) - i64::from(MODES[0].max / 2) - WFM_TRANSITION as i64;
    edge.min(i64::from(rate) * 45 / 100)
}

fn whole(rate: u32) -> Result<(), String> {
    if rate == 0 || rate % COMPOSITE_RATE != 0 {
        return Err(format!("rate {rate} is not a multiple of {COMPOSITE_RATE}"));
    }
    Ok(())
}

enum Chain {
    Wfm(Box<WfmReceiver>),
    Live(Box<Stream>),
}

/// What a WFM receiver says of its station.
#[derive(Debug)]
pub struct Quality<'a> {
    /// The audio's signal to noise it reckons, dB.
    pub snr: f32,
    /// Where the high blend cuts, Hz.
    pub cutoff: f32,
    /// The stereo pilot's part of full deviation; 0 when none is locked.
    pub pilot: f32,
    /// How much stereo is let in, 0 to 1.
    pub separation: f32,
    pub synced: bool,
    pub rds: &'a RdsState,
}

/// One channel, demodulated.
pub struct Receiver {
    mode: &'static Mode,
    rate: u32,
    offset: f64,
    /// What each setting is now, in the mode's order.
    told: Vec<f64>,
    chain: Chain,
}

impl Receiver {
    /// The channel `offset` Hz from the centre of IQ at `rate`, with the settings of `how` and the
    /// mode's own for the rest.
    pub fn new(rate: u32, offset: f64, mode: &str, how: &[(&str, f64)]) -> Result<Self, String> {
        let mode = Mode::of(mode)?;
        whole(rate)?;
        let mut told: Vec<f64> = mode.settings.iter().map(|s| s.default).collect();
        for (id, value) in how {
            let (_, value) = mode.takes(id, *value)?;
            told[mode.settings.iter().position(|s| s.id == *id).unwrap_or_default()] = value;
        }
        let chain = Self::chain(mode, rate, offset, &told)?;
        Ok(Self { mode, rate, offset, told, chain })
    }
    fn chain(mode: &'static Mode, rate: u32, offset: f64, told: &[f64]) -> Result<Chain, String> {
        let all = || mode.settings.iter().zip(told).map(|(s, v)| (s.id, *v));
        let refused = |e: String| format!("no {} receiver {offset} Hz from the centre at {rate} S/s: {e}", mode.id);
        if mode.id == FIRST {
            let of = |id| all().find(|(s, _)| *s == id).map_or(0.0, |(_, v)| v);
            let half = of("width") / 2.0;
            let mut w = WfmReceiver::with_channel(rate, offset, of("deemphasis") * 1e-6, half, half + WFM_TRANSITION).map_err(|e| refused(format!("{e:?}")))?;
            w.blend.enabled = of("blend") != 0.0;
            w.stereo_out = of("stereo") != 0.0;
            return Ok(Chain::Wfm(Box::new(w)));
        }
        let mut live = Stream::new(mode.id, rate, offset).map_err(|e| refused(format!("{e:?}")))?;
        for (id, value) in all() {
            live.set(id, value).map_err(|e| refused(format!("{id} {value}: {e:?}")))?;
        }
        Ok(Chain::Live(Box::new(live)))
    }
    pub fn width(&self) -> u32 {
        self.get("width").unwrap_or_default() as u32
    }
    /// What a setting is now.
    pub fn get(&self, id: &str) -> Option<f64> {
        self.mode.settings.iter().position(|s| s.id == id).map(|k| self.told[k])
    }
    /// The setting `id` from now on. Everything after the filter is kept, the pilot's lock and what RDS
    /// has read; only another de-emphasis starts the WFM receiver anew. Refused, nothing changes.
    pub fn set(&mut self, id: &str, value: f64) -> Result<(), String> {
        let (s, value) = self.mode.takes(id, value)?;
        let mut told = self.told.clone();
        told[self.mode.settings.iter().position(|x| x.id == s.id).unwrap_or_default()] = value;
        let refused = |e: String| format!("the {} receiver refused {id} {value}{}{}: {e}", self.mode.id, if s.unit.is_empty() { "" } else { " " }, s.unit);
        match (&mut self.chain, id) {
            (Chain::Wfm(r), "width") => r.set_width(value).map_err(|e| refused(format!("{e:?}")))?,
            (Chain::Wfm(r), "blend") => r.blend.enabled = value != 0.0,
            (Chain::Wfm(r), "stereo") => r.stereo_out = value != 0.0,
            (Chain::Wfm(_), _) => self.chain = Self::chain(self.mode, self.rate, self.offset, &told)?,
            (Chain::Live(r), _) => r.set(id, value).map_err(|e| refused(format!("{e:?}")))?,
        }
        self.told = told;
        Ok(())
    }
    /// How many channels `process` gives: two only for WFM in stereo.
    pub fn channels(&self) -> usize {
        if matches!(&self.chain, Chain::Wfm(w) if w.stereo_out) { 2 } else { 1 }
    }
    /// The channel's power, dBFS.
    pub fn level_db(&self) -> f32 {
        match &self.chain {
            Chain::Wfm(r) => r.level_db,
            Chain::Live(r) => r.status().level_db as f32,
        }
    }
    /// WFM only.
    pub fn quality(&self) -> Option<Quality<'_>> {
        let Chain::Wfm(w) = &self.chain else { return None };
        let pilot = if w.pilot_locked() { w.stereo.pll.level() as f32 } else { 0.0 };
        Some(Quality { snr: w.blend.snr_db, cutoff: w.blend.cutoff_hz(), pilot, separation: w.separation, synced: w.rds.synced(), rds: &w.rds.state })
    }
    /// WFM only: what the station's RDS says, as the frame carries it.
    pub fn rds(&self) -> Option<String> {
        let Chain::Wfm(w) = &self.chain else { return None };
        Some(w.rds.json())
    }
    /// The audio of `iq` at [`AUDIO_RATE`], added to `out`.
    pub fn process(&mut self, iq: &[C32], out: &mut Vec<f32>) {
        match &mut self.chain {
            Chain::Wfm(r) => r.process(iq, out),
            Chain::Live(r) => r.process(iq, out),
        }
    }
}

/// -1 to 1 as a signed 16-bit number; what is over is the most there is.
fn sixteen(x: f32) -> i16 {
    (x.clamp(-1.0, 1.0) * 32_767.0) as i16
}
/// Audio of `channels` as the wire carries it: 16-bit little-endian, always left and right.
pub fn pcm(audio: &[f32], channels: usize, out: &mut Vec<u8>) {
    for &x in audio {
        let b = sixteen(x).to_le_bytes();
        for _ in 0..3 - channels { out.extend(b); }
    }
}

/// The channel a browser demodulates itself: at [`COMPOSITE_RATE`], as wide as the widest WFM
/// channel, so every width and mode works there. 16-bit little-endian I and Q: 1.6 MB/s.
pub struct Channel {
    block: Channelizer,
    room: Vec<C32>,
}
impl Channel {
    pub fn new(rate: u32, offset: f64) -> Result<Self, String> {
        whole(rate)?;
        let pass = f64::from(MODES[0].max) / 2.0;
        let block = Channelizer::new(rate, offset, pass, pass + WFM_TRANSITION)
            .map_err(|e| format!("no channel {offset} Hz from the centre at {rate} S/s: {e:?}"))?;
        Ok(Self { block, room: Vec::new() })
    }
    pub fn process(&mut self, iq: &[C32], out: &mut Vec<u8>) {
        self.room.clear();
        self.block.process(iq, &mut self.room);
        out.extend(self.room.iter().flat_map(|z| [z.re, z.im]).flat_map(|x| sixteen(x).to_le_bytes()));
    }
}
