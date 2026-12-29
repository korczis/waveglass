//! The receivers: a channel of wideband IQ to audio, by algoglyph's kernels. Which one and with what is a
//! plan's to say (native/profile); here each block's id meets its implementation, and nowhere else.
use algoglyph_kernels::dsp::fm::{Channelizer, WfmReceiver};
use algoglyph_kernels::dsp::modem::live::{self, Choice, Live};
use algoglyph_kernels::dsp::modem::stream::Stream;
use algoglyph_kernels::dsp::modem::variants::{self, Answer};
use algoglyph_kernels::dsp::narrow::{AmReceiver, NfmReceiver};
use algoglyph_kernels::dsp::rds::RdsState;
use algoglyph_kernels::dsp::C32;
use waveglass_profile::Plan;

pub use crate::voice::{Ask, Said, Voice};
use crate::voice::{decide, Speaks};

/// The sample rate of every receiver's audio, per channel, whatever its mode and the radio's rate.
pub const AUDIO_RATE: u32 = 48_000;
/// The rate a channel is brought down to; every rate of a radio is a multiple of it.
pub const COMPOSITE_RATE: u32 = 400_000;
/// WFM: the filter passes half the width either side of the carrier and stops this much further.
const WFM_TRANSITION: f64 = 60_000.0;
/// The widest channel any receiver takes, Hz: what a browser is sent and what a dial leaves room for.
pub const WIDEST: u32 = 260_000;

/// A receiver and what it is built with; widths are the whole channel in Hz.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum How {
    /// A broadcast station in wideband FM.
    Broadcast {
        /// The channel filter, Hz.
        width: u32,
        /// The time constant the transmitter raised the treble with, microseconds: 50 in Europe, 75 in the Americas.
        deemphasis_us: u32,
        /// Cut the treble of a weak station.
        blend: bool,
        /// Left and right interleaved.
        stereo: bool,
    },
    /// Speech in narrowband FM.
    FmVoice {
        /// The channel filter, Hz.
        width: u32,
        /// The deviation that gives full loudness, Hz.
        deviation: u32,
        /// The audio passes up to here, Hz.
        audio_cut: u32,
        /// The squelch, the following of a carrier and the reading of tones.
        voice: Voice,
    },
    /// Speech in AM.
    AmVoice {
        /// The channel filter, Hz.
        width: u32,
        /// The squelch and the following of a carrier.
        voice: Voice,
    },
    /// A modulation by algoglyph's name of it ([`live_blocks`]).
    Live {
        /// Algoglyph's name.
        row: &'static str,
        /// The channel filter, Hz; of a sideband, how far it reaches from the dial.
        width: u32,
    },
}

/// What stands before algoglyph's name of a modulation in the id of its block.
const LIVE: &str = "waveglass.block.algoglyph.";
/// The modulations algoglyph receives live as sound, without those that have a receiver here.
fn heard_live() -> impl Iterator<Item = &'static Live> {
    let ours = ["wfm", "nfm", "am"];
    live::LIVE.iter().filter(move |l| !ours.contains(&l.id) && variants::find(l.id).is_some_and(|v| v.recipe.answer() == Answer::Audio))
}
/// Their blocks for native/profile, everything in them read from algoglyph's list. The width is the one
/// thing such a receiver may be told; one that takes more has no place here yet and stops the build.
pub fn live_blocks() -> String {
    let blocks: Vec<_> = heard_live().map(|l| {
        let v = variants::find(l.id).expect("a live row is a row");
        let [w] = l.settings else { panic!("{} takes more than its width", l.id) };
        let Choice::Range { min, max, step } = w.choice else { panic!("the width of {} is no range", l.id) };
        let side = match l.id { "usb" => Some("upper"), "lsb" => Some("lower"), _ => None };
        let iq = serde_json::json!({ "domain": "iq", "format": "complex", "channels": [1], "multiple_of": COMPOSITE_RATE });
        serde_json::json!({
            "id": format!("{LIVE}{}", l.id), "version": "1.0.0", "opaque": true, "targets": ["native", "wasm"],
            "label": v.name, "about": "Channel filter and detector of algoglyph's modem, as one compiled receiver.", "side": side, "input": iq,
            "outputs": { "audio": { "domain": "audio", "format": "f32", "channels": [1], "exactly": AUDIO_RATE }, "level": { "domain": "level", "format": "f32", "channels": [1] } },
            "guard": { "beyond": 40_000 },
            "parameters": { "width": { "label": w.label, "help": w.about, "unit": w.unit, "min": min as i64, "max": max as i64, "step": step as i64, "default": w.default as i64 } }
        })
    }).collect();
    format!("{:#}\n", serde_json::json!(blocks))
}
impl How {
    /// A broadcast station as a listener first hears it.
    pub const BROADCAST: Self = Self::Broadcast { width: 220_000, deemphasis_us: 50, blend: true, stereo: false };
    /// The receiver among a plan's blocks; none where nothing is demodulated.
    pub fn of(plan: &Plan) -> Option<Self> {
        let n = |name| plan.number(name).and_then(|n| u32::try_from(n).ok()).unwrap_or(0);
        let voice = Voice { squelch: n("squelch"), hang: n("hang"), afc: n("afc"), ctcss: plan.on("ctcss") };
        plan.nodes.iter().find_map(|s| match s.block.as_str() {
            "waveglass.block.receiver.fm-broadcast" => Some(Self::Broadcast { width: n("width"), deemphasis_us: n("deemph"), blend: plan.on("blend"), stereo: plan.on("stereo") }),
            "waveglass.block.receiver.fm-voice" => Some(Self::FmVoice { width: n("width"), deviation: n("deviation"), audio_cut: n("audio_cut"), voice }),
            "waveglass.block.receiver.am-voice" => Some(Self::AmVoice { width: n("width"), voice }),
            other => heard_live().find(|l| other.strip_prefix(LIVE) == Some(l.id)).map(|l| Self::Live { row: l.id, width: n("width") }),
        })
    }
    /// The channel filter it is built with, Hz.
    pub fn width(&self) -> u32 {
        match *self { Self::Broadcast { width, .. } | Self::FmVoice { width, .. } | Self::AmVoice { width, .. } | Self::Live { width, .. } => width }
    }
    /// The same with another channel filter: what a running receiver takes without a new start.
    pub fn at(mut self, to: u32) -> Self {
        match &mut self { Self::Broadcast { width, .. } | Self::FmVoice { width, .. } | Self::AmVoice { width, .. } | Self::Live { width, .. } => *width = to }
        self
    }
    /// Its voice settings; none for a receiver without them.
    pub fn voice(&self) -> Option<Voice> {
        match *self { Self::FmVoice { voice, .. } | Self::AmVoice { voice, .. } => Some(voice), Self::Broadcast { .. } | Self::Live { .. } => None }
    }
    /// The same without all that a running receiver takes: two alike here need no new start.
    pub fn lasting(self) -> Self {
        match self.at(0) {
            Self::FmVoice { width, deviation, audio_cut, .. } => Self::FmVoice { width, deviation, audio_cut, voice: Voice::default() },
            Self::AmVoice { width, .. } => Self::AmVoice { width, voice: Voice::default() },
            other => other,
        }
    }
    fn name(&self) -> &'static str {
        match self { Self::Broadcast { .. } => "broadcast FM", Self::FmVoice { .. } => "narrowband FM", Self::AmVoice { .. } => "AM", Self::Live { row, .. } => row }
    }
}

/// How far from the centre of a band a channel of any mode and width may lie: clear of the radio's
/// own filter, and with the widest channel's stopband still inside. Past it the kernels refuse.
pub fn reach(rate: u32) -> i64 {
    waveglass_profile::reach(i64::from(rate), i64::from(WIDEST / 2) + WFM_TRANSITION as i64)
}

fn whole(rate: u32) -> Result<(), String> {
    if rate == 0 || rate % COMPOSITE_RATE != 0 {
        return Err(format!("rate {rate} is not a multiple of {COMPOSITE_RATE}"));
    }
    Ok(())
}

enum Chain {
    Wfm(Box<WfmReceiver>),
    Nfm(Box<NfmReceiver>),
    Am(Box<AmReceiver>),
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
    /// Whether the RDS decoder has found where the blocks begin and still holds it.
    pub synced: bool,
    /// All that RDS has said since the receiver was made. It outlives a loss of `synced`.
    pub rds: &'a RdsState,
}

/// One channel, demodulated.
pub struct Receiver {
    how: How,
    chain: Chain,
    said: Said,
}

impl Receiver {
    /// The channel `offset` Hz from the centre of IQ at `rate`.
    pub fn new(rate: u32, offset: f64, how: How) -> Result<Self, String> {
        whole(rate)?;
        let half = f64::from(how.width()) / 2.0;
        let refused = |e| format!("no {} receiver {offset} Hz from the centre at {rate} S/s: {e:?}", how.name());
        let chain = match how {
            How::Broadcast { deemphasis_us, blend, stereo, .. } => {
                let mut w = WfmReceiver::with_channel(rate, offset, f64::from(deemphasis_us) * 1e-6, half, half + WFM_TRANSITION).map_err(refused)?;
                w.blend.enabled = blend;
                w.stereo_out = stereo;
                Chain::Wfm(Box::new(w))
            }
            How::FmVoice { deviation, audio_cut, .. } => Chain::Nfm(Box::new(NfmReceiver::new(rate, offset, half, f64::from(deviation), f64::from(audio_cut)).map_err(refused)?)),
            How::AmVoice { width, .. } => Chain::Am(Box::new(AmReceiver::new(rate, offset, f64::from(width)).map_err(refused)?)),
            How::Live { row, width } => {
                let mut s = Stream::new(row, rate, offset).map_err(|e| format!("no {row} receiver {offset} Hz from the centre at {rate} S/s: {e:?}"))?;
                s.set("width", f64::from(width)).map_err(|e| format!("the {row} receiver refused a width of {width} Hz: {e:?}"))?;
                Chain::Live(Box::new(s))
            }
        };
        let mut made = Self { how, chain, said: Said::default() };
        made.speak(None, how)?;
        Ok(made)
    }
    fn speaks(&mut self) -> Option<&mut dyn Speaks> {
        match &mut self.chain { Chain::Nfm(r) => Some(&mut **r), Chain::Am(r) => Some(&mut **r), Chain::Wfm(_) | Chain::Live(_) => None }
    }
    /// The voice settings of `how` from now on, after `was`.
    fn speak(&mut self, was: Option<Voice>, how: How) -> Result<(), String> {
        let (Some(v), Some(r)) = (how.voice(), self.speaks()) else { return Ok(()) };
        if !r.set(was, v) {
            return Err(format!("the {} receiver refused {v:?}", how.name()));
        }
        self.how = match how { How::FmVoice { deviation, audio_cut, .. } => How::FmVoice { width: self.how.width(), deviation, audio_cut, voice: v }, _ => How::AmVoice { width: self.how.width(), voice: v } };
        Ok(())
    }
    /// What of `how` a running receiver takes: its width and its voice settings. The rest is a new receiver.
    pub fn follow(&mut self, how: How) -> Result<(), String> {
        if self.width() != how.width() {
            self.set_width(how.width())?;
        }
        let was = self.how.voice();
        if was == how.voice() { Ok(()) } else { self.speak(was, how) }
    }
    /// What a voice receiver said after its last block; none for the others.
    pub fn said(&self) -> Option<&Said> {
        self.how.voice().map(|_| &self.said)
    }
    /// The channel filter's whole width now, Hz: what was asked for, on the mode's step.
    pub fn width(&self) -> u32 {
        self.how.width()
    }
    /// The filter `width` Hz wide from now on, keeping everything after it: the pilot's lock, the
    /// stereo share, what RDS has read, the level a sideband is held at.
    pub fn set_width(&mut self, width: u32) -> Result<(), String> {
        let hz = f64::from(width);
        match &mut self.chain {
            Chain::Wfm(r) => r.set_width(hz).map_err(|e| format!("{e:?}")),
            Chain::Nfm(r) => r.set_width(hz).map_err(|e| format!("{e:?}")),
            Chain::Am(r) => r.set_width(hz).map_err(|e| format!("{e:?}")),
            Chain::Live(r) => r.set("width", hz).map_err(|e| format!("{e:?}")),
        }
        .map_err(|e| format!("the {} receiver refused a width of {width} Hz: {e}", self.how.name()))?;
        self.how = self.how.at(width);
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
            Chain::Nfm(r) => r.level_db,
            Chain::Am(r) => r.level_db,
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
        self.process_by(iq, out, &|_, _| None);
    }
    /// The same with `ask`, the rules of a profile, deciding about the squelch and the carrier.
    ///
    /// ```
    /// use algoglyph_kernels::dsp::synth::{fm, tones};
    /// use waveglass_dsp::receiver::{How, Receiver, Voice};
    ///
    /// // a voice of 440 Hz, 800 Hz beside the channel's middle
    /// let sound = tones(&[440.0], 0.5, 400_000.0, 200_000);
    /// let iq = fm(&sound, 400_000.0, 800.0, 2_500.0, -20.0);
    /// let how = How::FmVoice { width: 12_000, deviation: 2_500, audio_cut: 3_500, voice: Voice { squelch: 6, hang: 250, afc: 2_500, ctcss: true } };
    /// let mut radio = Receiver::new(400_000, 0.0, how).unwrap();
    /// let mut audio = Vec::new();
    /// for block in iq.chunks(8_000) {
    ///     radio.process(block, &mut audio);
    /// }
    /// let said = radio.said().unwrap();
    /// assert!(said.open == Some(true) && (said.off_hz.unwrap() - 800.0).abs() < 50.0);
    ///
    /// // a rule in the squelch's place: nobody is let through
    /// audio.clear();
    /// for block in iq.chunks(8_000) {
    ///     radio.process_by(block, &mut audio, &|name, _| (name == "squelch").then(|| (false.into(), None)));
    /// }
    /// assert_eq!(radio.said().unwrap().open, Some(false));
    /// ```
    pub fn process_by(&mut self, iq: &[C32], out: &mut Vec<f32>, ask: Ask) {
        let before = self.speaks().map_or(0.0, |r| r.offset().1);
        self.demodulate(iq, out);
        if let (Some(v), Some(r)) = (self.how.voice(), self.speaks()) {
            self.said = decide(r, v, before, ask);
        }
    }
    fn demodulate(&mut self, iq: &[C32], out: &mut Vec<f32>) {
        match &mut self.chain {
            Chain::Wfm(r) => r.process(iq, out),
            Chain::Nfm(r) => r.process(iq, out),
            Chain::Am(r) => r.process(iq, out),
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
    /// The channel `offset` Hz from the centre of IQ at `rate`. An error for a rate that is no multiple of
    /// [`COMPOSITE_RATE`] and for an offset past [`reach`].
    pub fn new(rate: u32, offset: f64) -> Result<Self, String> {
        whole(rate)?;
        let pass = f64::from(WIDEST) / 2.0;
        let block = Channelizer::new(rate, offset, pass, pass + WFM_TRANSITION)
            .map_err(|e| format!("no channel {offset} Hz from the centre at {rate} S/s: {e:?}"))?;
        Ok(Self { block, room: Vec::new() })
    }
    /// Adds the channel of `iq` to `out`, 4 bytes a sample. The filter keeps its state between calls, so blocks of
    /// any length join without a seam; what is over full scale is clipped.
    pub fn process(&mut self, iq: &[C32], out: &mut Vec<u8>) {
        self.room.clear();
        self.block.process(iq, &mut self.room);
        out.extend(self.room.iter().flat_map(|z| [z.re, z.im]).flat_map(|x| sixteen(x).to_le_bytes()));
    }
}
