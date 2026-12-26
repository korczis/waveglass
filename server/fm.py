"""The receiver: a channel of wideband IQ to audio, by algoglyph's kernels (server/agdsp.py).

    Demod(rate, offset_hz, mode, deemphasis_us, width=...).process(iq) -> float32 audio at AUDIO_RATE

The chain for each mode (decimation planned for the rate, filters, detector, 48 kHz) lives in
algoglyph's `dsp` (crates/algoglyph-kernels/src/dsp), where its tests hold it to its numbers;
this module chooses the mode's parameters and converts the audio for the wire.
"""
import numpy as np

import agdsp

AUDIO_RATE = agdsp.AUDIO_RATE
COMPOSITE_RATE = agdsp.COMPOSITE_RATE

MODES = {
    # mode: the channel filter's width (Hz, the whole channel): its default, the range the
    # receiver builds, the step a listener moves it by; and the mode's name
    "wfm": {"bandwidth": 220_000, "min": 100_000, "max": 260_000, "step": 10_000,
            "label": "Wideband FM (broadcast)"},
    "nfm": {"bandwidth": 12_000, "min": 4_000, "max": 16_000, "step": 500,
            "label": "Narrowband FM (PMR, 2 m, marine)"},
    "am": {"bandwidth": 10_000, "min": 2_000, "max": 16_000, "step": 500,
           "label": "AM (airband, shortwave)"},
}
# WFM: the filter passes half the width either side of the carrier and stops this much further.
WFM_TRANSITION = 60_000


def check_width(mode, width):
    """`width` Hz for `mode`, on the mode's step, or a ValueError that says the range."""
    m = MODES[mode]
    if not m["min"] <= width <= m["max"]:
        raise ValueError(f"width for {mode} must be {m['min']}..{m['max']} Hz")
    return int(round(width / m["step"]) * m["step"])


class Demod:
    """The channel `offset_hz` from the centre of IQ at `rate`, demodulated in `mode` through a
    channel filter `width` Hz wide (the mode's default when None): narrower rejects a close
    neighbour and its hiss, wider keeps a strong station's whole multiplex."""

    audio_rate = AUDIO_RATE

    def __init__(self, rate, offset_hz, mode="wfm", deemphasis_us=50, blend=True, stereo=False,
                 width=None):
        if mode not in MODES:
            raise ValueError(f"mode must be one of {tuple(MODES)}")
        if rate % COMPOSITE_RATE:
            raise ValueError(f"rate {rate} is not a multiple of {COMPOSITE_RATE}")
        self.mode = mode
        self.width = check_width(mode, MODES[mode]["bandwidth"] if width is None else width)
        half = self.width / 2
        if mode == "wfm":
            self.block = agdsp.wfm(rate, float(offset_hz), deemphasis_us, half, half + WFM_TRANSITION)
            self.block.set_blend(blend)
            self.block.set_stereo(stereo)
        elif mode == "nfm":
            self.block = agdsp.nfm(rate, float(offset_hz), channel_pass=half)
        else:
            self.block = agdsp.am(rate, float(offset_hz), bandwidth=float(self.width))
        self.stereo = stereo and mode == "wfm"

    def set_width(self, width):
        """The channel filter `width` Hz wide from now on, keeping everything after it: the
        pilot's lock, the stereo share, what RDS has read. ValueError outside the mode's range."""
        width = check_width(self.mode, width)
        if not self.block.set_width(width):
            raise ValueError(f"the {self.mode} receiver refused a width of {width} Hz")
        self.width = width

    @property
    def level_db(self):
        return self.block.level_db

    def quality(self):
        """WFM only: the audio SNR the receiver reckons, where its high blend cuts, the stereo
        pilot, how much stereo it lets in, and the station's RDS; else {}."""
        snr = self.block.snr_db
        if snr is None:
            return {}
        return {"snr": snr, "cutoff": self.block.cutoff_hz, "pilot": self.block.pilot,
                "separation": self.block.separation, "rds": self.block.rds()}

    def process(self, iq):
        """Complex IQ block in, float32 audio in [-1, 1] out (may be empty): mono, or with
        `stereo` (WFM) frames of left and right, shape (n, 2)."""
        out = np.clip(self.block.process(iq), -1.0, 1.0)
        return out.reshape(-1, 2) if self.stereo else out


# The channel a browser demodulates itself: the listened channel at COMPOSITE_RATE, filtered as
# wide as the widest WFM channel the receiver takes, so any width and mode works in the browser.
IQ_RATE = COMPOSITE_RATE
IQ_PASS = MODES["wfm"]["max"] / 2
IQ_STOP = IQ_PASS + WFM_TRANSITION


def reach(rate):
    """How far from the centre a channel may lie, in every mode: 45 % of the rate, and the widest
    channel's filter must still fit in the band. algoglyph refuses a receiver past that."""
    return min(rate * 0.45, rate / 2 - IQ_STOP)


class Channel:
    """The channel `offset_hz` from the centre of IQ at `rate`, brought to IQ_RATE by algoglyph's
    channelizer, as little-endian 16-bit I and Q (full scale 32767): 1.6 MB/s."""

    def __init__(self, rate, offset_hz):
        if rate % COMPOSITE_RATE:
            raise ValueError(f"rate {rate} is not a multiple of {COMPOSITE_RATE}")
        self.block = agdsp.Channelizer(rate, float(offset_hz), IQ_PASS, IQ_STOP)

    def process(self, iq):
        """Complex IQ at `rate` in, the channel as cs16 bytes out (may be empty)."""
        c = self.block.process(iq).view(np.float32)
        return (np.clip(c, -1.0, 1.0) * 32767).astype("<i2").tobytes()


def to_frames(audio):
    """Mono (n,) or stereo (n, 2) audio as (n, 2): the wire is always two channels."""
    return audio if audio.ndim == 2 else np.repeat(audio[:, None], 2, axis=1)


def to_pcm16(audio):
    """float audio in [-1, 1] to little-endian 16-bit PCM bytes."""
    return (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2").tobytes()
