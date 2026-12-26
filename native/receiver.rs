//! The receiver: a channel of wideband IQ to audio, by algoglyph's kernels. The chain of each mode
//! is algoglyph's; here are the modes' parameters and the form the audio takes on the wire.
use algoglyph_kernels::dsp::fm::{Channelizer, WfmReceiver};
use algoglyph_kernels::dsp::narrow::{AmReceiver, NfmReceiver};
use algoglyph_kernels::dsp::rds::RdsState;
use algoglyph_kernels::dsp::C32;

/// The sample rate of every receiver's audio, per channel, whatever its mode and the radio's rate.
pub const AUDIO_RATE: u32 = 48_000;
/// The rate a channel is brought down to; every rate of a radio is a multiple of it.
pub const COMPOSITE_RATE: u32 = 400_000;
/// WFM: the filter passes half the width either side of the carrier and stops this much further.
const WFM_TRANSITION: f64 = 60_000.0;
const NFM_DEVIATION: f64 = 5_000.0;
const NFM_AUDIO: f64 = 3_500.0;

/// A mode and the width of its channel filter, the whole channel in Hz: its default, the range the
/// receiver builds, and the step a listener moves it by.
#[derive(Debug, PartialEq)]
pub struct Mode {
    /// What a request names it by.
    pub id: &'static str,
    /// What a listener reads.
    pub label: &'static str,
    /// The width a listener gets who asks for none.
    pub width: u32,
    /// The narrowest the receiver builds.
    pub min: u32,
    /// The widest it builds, itself allowed.
    pub max: u32,
    /// Every width is a multiple of this.
    pub step: u32,
}
/// Every mode there is. The first is the default of a tuning, and its `max` the widest channel of all:
/// [`reach`] and [`Channel`] rely on that.
pub const MODES: [Mode; 3] = [
    Mode { id: "wfm", label: "Wideband FM (broadcast)", width: 220_000, min: 100_000, max: 260_000, step: 10_000 },
    Mode { id: "nfm", label: "Narrowband FM (PMR, 2 m, marine)", width: 12_000, min: 4_000, max: 16_000, step: 500 },
    Mode { id: "am", label: "AM (airband, shortwave)", width: 10_000, min: 2_000, max: 16_000, step: 500 },
];

impl Mode {
    /// The mode of this id, exactly as written; the error lists the ids there are.
    ///
    /// ```
    /// use waveglass_dsp::receiver::Mode;
    ///
    /// let nfm = Mode::of("nfm").unwrap();
    /// assert_eq!(nfm.width(12_300), Ok(12_500)); // on its step of 500 Hz
    /// assert!(nfm.width(200_000).is_err());
    /// assert!(Mode::of("NFM").is_err());
    /// ```
    pub fn of(id: &str) -> Result<&'static Self, String> {
        MODES.iter().find(|m| m.id == id).ok_or_else(|| format!("mode must be one of {}", MODES.map(|m| m.id).join(", ")))
    }
    /// `width` on the mode's step, or what the range is (proofs/Waveglass/Width.lean).
    pub fn width(&self, width: u32) -> Result<u32, String> {
        if !(self.min..=self.max).contains(&width) {
            return Err(format!("width for {} must be {}..{} Hz", self.id, self.min, self.max));
        }
        Ok((width + self.step / 2) / self.step * self.step)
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
    Nfm(Box<NfmReceiver>),
    Am(Box<AmReceiver>),
}

/// How it is listened to.
#[derive(Clone, Copy, Debug)]
pub struct Listen {
    /// WFM: the time constant the transmitter raised the treble with, microseconds: 50 in Europe, 75 in the
    /// Americas. The other modes ignore it.
    pub deemphasis_us: f64,
    /// WFM: cut the treble of a weak station.
    pub blend: bool,
    /// WFM: left and right interleaved.
    pub stereo: bool,
    /// None: the mode's own.
    pub width: Option<u32>,
}
impl Default for Listen {
    fn default() -> Self {
        Self { deemphasis_us: 50.0, blend: true, stereo: false, width: None }
    }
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
    mode: &'static Mode,
    width: u32,
    chain: Chain,
}

impl Receiver {
    /// The channel `offset` Hz from the centre of IQ at `rate`.
    pub fn new(rate: u32, offset: f64, mode: &str, how: Listen) -> Result<Self, String> {
        let mode = Mode::of(mode)?;
        whole(rate)?;
        let width = mode.width(how.width.unwrap_or(mode.width))?;
        let half = f64::from(width) / 2.0;
        let refused = |e| format!("no {} receiver {offset} Hz from the centre at {rate} S/s: {e:?}", mode.id);
        let chain = match mode.id {
            "wfm" => {
                let mut w = WfmReceiver::with_channel(rate, offset, how.deemphasis_us * 1e-6, half, half + WFM_TRANSITION).map_err(refused)?;
                w.blend.enabled = how.blend;
                w.stereo_out = how.stereo;
                Chain::Wfm(Box::new(w))
            }
            "nfm" => Chain::Nfm(Box::new(NfmReceiver::new(rate, offset, half, NFM_DEVIATION, NFM_AUDIO).map_err(refused)?)),
            _ => Chain::Am(Box::new(AmReceiver::new(rate, offset, f64::from(width)).map_err(refused)?)),
        };
        Ok(Self { mode, width, chain })
    }
    /// The channel filter's whole width now, Hz: what was asked for, on the mode's step.
    pub fn width(&self) -> u32 {
        self.width
    }
    /// The filter `width` Hz wide from now on, keeping everything after it: the pilot's lock, the
    /// stereo share, what RDS has read.
    pub fn set_width(&mut self, width: u32) -> Result<(), String> {
        let width = self.mode.width(width)?;
        let hz = f64::from(width);
        match &mut self.chain {
            Chain::Wfm(r) => r.set_width(hz),
            Chain::Nfm(r) => r.set_width(hz),
            Chain::Am(r) => r.set_width(hz),
        }
        .map_err(|e| format!("the {} receiver refused a width of {width} Hz: {e:?}", self.mode.id))?;
        self.width = width;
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
            Chain::Nfm(r) => r.process(iq, out),
            Chain::Am(r) => r.process(iq, out),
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
        let pass = f64::from(MODES[0].max) / 2.0;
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
