"""Demodulation (wideband FM, narrowband FM, AM), block by block with state, for one shared
listener channel.

    IQ at `rate` -> mix the channel to 0 Hz -> CIC (boxcar) decimate to 1 MS/s
    -> FIR low-pass 110 kHz, decimate by 4 to 250 kS/s -> the mode's chain (see Demod)
    -> 50 kHz mono PCM

Every stage keeps its state between blocks, so audio is continuous across reads. Every input
rate waveglass offers (2, 4, 8, 10, 16, 20 MS/s) is an integer multiple of 1 MS/s.
"""

import numpy as np
from scipy import signal

MID_RATE = 1_000_000
DEMOD_RATE = 250_000
AUDIO_RATE = 50_000
MAX_DEVIATION = 75_000


class Decimator:
    """FIR low-pass that computes only every `down`-th output; state kept between calls.

    Output j (in input coordinates) is the dot product of the taps with the window of the last
    len(taps) inputs ending at j, so only the outputs that are kept are ever computed.
    """

    def __init__(self, taps, down):
        self.rev = np.ascontiguousarray(taps[::-1])
        self.down = down
        self.hist = None
        self.phase = 0  # index, in the next block, of the next output sample to keep

    def __call__(self, x):
        taps = len(self.rev)
        if self.hist is None:
            self.hist = np.zeros(taps - 1, dtype=x.dtype)
        buf = np.concatenate([self.hist, x])
        windows = np.lib.stride_tricks.sliding_window_view(buf, taps)
        out = windows[self.phase::self.down] @ self.rev.astype(buf.real.dtype)
        self.hist = buf[len(buf) - (taps - 1):]
        self.phase = (self.phase - len(x)) % self.down
        return out


class Cic:
    """Boxcar average of `down` samples (a one-stage CIC), state kept between calls."""

    def __init__(self, down):
        self.down = down
        self.rest = np.zeros(0, np.complex64)

    def __call__(self, x):
        x = np.concatenate([self.rest, x])
        usable = (len(x) // self.down) * self.down
        self.rest = x[usable:]
        if usable == 0:
            return np.zeros(0, np.complex64)
        return x[:usable].reshape(-1, self.down).mean(axis=1)


MODES = {
    # mode: channel bandwidth (Hz) shown on the spectrum, and what the chain does after 250 kS/s
    "wfm": {"bandwidth": 200_000, "label": "Wideband FM (broadcast)"},
    "nfm": {"bandwidth": 12_500, "label": "Narrowband FM (PMR, 2 m, marine)"},
    "am": {"bandwidth": 10_000, "label": "AM (airband, shortwave)"},
}
NFM_DEVIATION = 5_000


class Demod:
    """One receiver channel: IQ at `rate` in, 50 kHz mono audio out, for wfm, nfm or am.

    Shared front end: mix the channel to 0 Hz -> boxcar to 1 MS/s -> FIR 110 kHz, /4 -> 250 kS/s.
      wfm: discriminator (75 kHz deviation) -> de-emphasis -> FIR 15 kHz, /5
      nfm: FIR 8 kHz, /5 -> discriminator (5 kHz deviation) -> FIR 3.5 kHz
      am:  FIR 5 kHz, /5 -> envelope -> DC block -> AGC -> FIR 4.5 kHz
    `level_db` is the mean power of the channel after its channel filter, in dBFS: the S-meter.
    """

    def __init__(self, rate, offset_hz, mode="wfm", deemphasis_us=50):
        rate = int(rate)
        if rate % MID_RATE:
            raise ValueError(f"rate {rate} is not a multiple of {MID_RATE}")
        if mode not in MODES:
            raise ValueError(f"mode must be one of {tuple(MODES)}")
        self.mode = mode
        self.rate = rate
        self.offset = float(offset_hz)
        self.n = 0  # samples mixed so far (mod the NCO period), for a phase-continuous NCO
        self.period = rate  # the NCO phase repeats every second for an integer-Hz offset
        self.table = np.zeros(0, np.complex64)
        self.cic = Cic(rate // MID_RATE) if rate > MID_RATE else None
        self.mid = Decimator(signal.firwin(63, 110_000, fs=MID_RATE).astype(np.float32), 4)
        self.last = np.complex64(1)
        self.level_db = -120.0
        if mode == "wfm":
            a = np.exp(-1.0 / (DEMOD_RATE * deemphasis_us * 1e-6))
            self.de_b, self.de_a = np.array([1 - a]), np.array([1, -a])
            self.de_zi = np.zeros(1)
            self.audio = Decimator(signal.firwin(101, 15_000, fs=DEMOD_RATE), 5)
            self.scale = DEMOD_RATE / (2 * np.pi * MAX_DEVIATION)
        else:
            cut = 8_000 if mode == "nfm" else 5_000
            self.channel = Decimator(signal.firwin(127, cut, fs=DEMOD_RATE).astype(np.float32), 5)
            self.post = signal.firwin(63, 3_500 if mode == "nfm" else 4_500, fs=AUDIO_RATE)
            self.post_zi = np.zeros(len(self.post) - 1)
            self.scale = AUDIO_RATE / (2 * np.pi * NFM_DEVIATION)
            self.dc = 0.0
            self.agc = 1e-3

    def _front(self, iq):
        n = len(iq)
        if len(self.table) < n:
            self.table = np.exp(-2j * np.pi * self.offset / self.rate
                                * np.arange(n, dtype=np.float64)).astype(np.complex64)
        start = np.exp(-2j * np.pi * self.offset / self.rate * self.n)
        self.n = (self.n + n) % self.period
        mixed = iq * (self.table[:n] * np.complex64(start))
        x = self.cic(mixed) if self.cic else mixed
        return self.mid(x)

    def _discriminate(self, x):
        prev = np.concatenate([[self.last], x[:-1]])
        self.last = x[-1]
        return np.angle(x * np.conj(prev)) * self.scale

    def _level(self, x):
        p = float(np.mean(np.abs(x) ** 2)) if len(x) else 0.0
        self.level_db = round(10 * np.log10(p + 1e-12), 1)

    def process(self, iq):
        """Complex IQ block in, float32 audio in [-1, 1] out (may be empty)."""
        x = self._front(iq)
        if len(x) == 0:
            return np.zeros(0, np.float32)
        if self.mode == "wfm":
            self._level(x)
            de, self.de_zi = signal.lfilter(self.de_b, self.de_a, self._discriminate(x), zi=self.de_zi)
            out = self.audio(de)
        else:
            ch = self.channel(x)
            if len(ch) == 0:
                return np.zeros(0, np.float32)
            self._level(ch)
            if self.mode == "nfm":
                raw = self._discriminate(ch)
            else:
                env = np.abs(ch).astype(np.float64)
                # DC block: one-pole tracking of the carrier level, then AGC to a fixed loudness
                dc = signal.lfilter([0.002], [1, -0.998], env, zi=[self.dc * 0.998])[0]
                self.dc = float(dc[-1])
                ac = env - dc
                self.agc = 0.995 * self.agc + 0.005 * max(float(np.sqrt(np.mean(ac ** 2))), 1e-6)
                raw = ac * (0.25 / self.agc)
            out, self.post_zi = signal.lfilter(self.post, 1.0, raw, zi=self.post_zi)
        return np.clip(out, -1.0, 1.0).astype(np.float32)


def FmDemod(rate, offset_hz, deemphasis_us=50):
    """Wideband FM receiver (the broadcast case), kept for callers that only need that."""
    return Demod(rate, offset_hz, "wfm", deemphasis_us)


def to_pcm16(audio):
    return (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
