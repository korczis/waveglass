"""The receiver: a channel of wideband IQ to audio, by algoglyph's kernels (server/agdsp.py).

    Demod(rate, offset_hz, mode, deemphasis_us).process(iq) -> float32 audio at AUDIO_RATE

The chain for each mode (decimation planned for the rate, filters, detector, 48 kHz) lives in
algoglyph's `dsp` (crates/algoglyph-kernels/src/dsp), where its tests hold it to its numbers;
this module chooses the mode's parameters and converts the audio for the wire.
"""
import numpy as np

import agdsp

AUDIO_RATE = agdsp.AUDIO_RATE
COMPOSITE_RATE = agdsp.COMPOSITE_RATE

MODES = {
    # mode: the channel bandwidth (Hz) shown on the spectrum, and its name
    "wfm": {"bandwidth": 220_000, "label": "Wideband FM (broadcast)"},
    "nfm": {"bandwidth": 12_500, "label": "Narrowband FM (PMR, 2 m, marine)"},
    "am": {"bandwidth": 10_000, "label": "AM (airband, shortwave)"},
}


class Demod:
    """The channel `offset_hz` from the centre of IQ at `rate`, demodulated in `mode`."""

    audio_rate = AUDIO_RATE

    def __init__(self, rate, offset_hz, mode="wfm", deemphasis_us=50, blend=True):
        if mode not in MODES:
            raise ValueError(f"mode must be one of {tuple(MODES)}")
        if rate % COMPOSITE_RATE:
            raise ValueError(f"rate {rate} is not a multiple of {COMPOSITE_RATE}")
        self.mode = mode
        if mode == "wfm":
            self.block = agdsp.wfm(rate, float(offset_hz), deemphasis_us)
            self.block.set_blend(blend)
        elif mode == "nfm":
            self.block = agdsp.nfm(rate, float(offset_hz))
        else:
            self.block = agdsp.am(rate, float(offset_hz))

    @property
    def level_db(self):
        return self.block.level_db

    def quality(self):
        """WFM only: the audio SNR the receiver reckons and where its high blend cuts, else {}."""
        snr = self.block.snr_db
        return {} if snr is None else {"snr": snr, "cutoff": self.block.cutoff_hz}

    def process(self, iq):
        """Complex IQ block in, float32 audio in [-1, 1] out (may be empty)."""
        return np.clip(self.block.process(iq), -1.0, 1.0)


def to_pcm16(audio):
    """float audio in [-1, 1] to little-endian 16-bit PCM bytes."""
    return (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2").tobytes()
