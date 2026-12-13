"""A seeded simulated radio with the small SoapySDR surface waveglass uses.

It lets CI, the public demo and development run without hardware, and it is meaningful to test
against: wideband FM stations carry real audio (a tone per station, so a demodulator can be
checked by frequency), AM and CW carriers, a noise floor, the HackRF-like DC spike, and int8-like
quantisation. Stations are read from `sim/stations.json`, the same file the browser demo uses.
"""

import json
import math
import time
from pathlib import Path

import numpy as np

STATIONS_FILE = Path(__file__).resolve().parent.parent / "sim" / "stations.json"
SOAPY_SDR_RX = 1
SOAPY_SDR_CF32 = "CF32"
PERIOD_CAP = 1 << 23

# RDS, encoded here independently of the receiver's decoder (EN 62106): 26-bit blocks of 16 data
# bits and a 10-bit check word plus an offset word, differentially coded, biphase, BPSK on the
# pilot's third harmonic, 1187.5 bit/s (the pilot / 16).
RDS_POLY = 0x5B9
RDS_OFFSETS = (0x0FC, 0x198, 0x168, 0x1B4)  # A, B, C, D
PILOT_HZ = 19_000.0
PILOT_LEVEL = 0.09  # of the 75 kHz full deviation
RDS_LEVEL = 0.04


def rds_check(word):
    """The remainder of a 26-bit word divided by the RDS generator."""
    for i in range(25, 9, -1):
        if word >> i & 1:
            word ^= RDS_POLY << (i - 10)
    return word & 0x3FF


def rds_groups(cfg):
    """Groups 0A (the name, four segments) between groups 2A (the text, to its carriage
    return), as stations interleave them: the name comes round every eight groups."""
    pi, pty = int(cfg["pi"], 16), cfg.get("pty", 0)
    ps = cfg["ps"].encode("ascii")[:8].ljust(8)
    name = [[pi, (pty << 5) | (1 << 3) | seg, 0xE0CD, ps[2 * seg] << 8 | ps[2 * seg + 1]] for seg in range(4)]
    rt = (cfg.get("rt", "").encode("ascii")[:63] + b"\r")
    rt = rt.ljust(-(-len(rt) // 4) * 4)
    text = []
    for seg in range(len(rt) // 4):
        c, d = rt[4 * seg:4 * seg + 2], rt[4 * seg + 2:4 * seg + 4]
        text.append([pi, (2 << 12) | (pty << 5) | seg, c[0] << 8 | c[1], d[0] << 8 | d[1]])
    text = text or [name[0]]
    return [g for i in range(max(4, len(text))) for g in (name[i % 4], text[i % len(text)])]


def rds_bits(cfg):
    bits = []
    for group in rds_groups(cfg):
        for data, offset in zip(group, RDS_OFFSETS):
            word = data << 10
            block = word | (rds_check(word) ^ offset)
            bits.extend((block >> i) & 1 for i in range(25, -1, -1))
    return np.array(bits, np.uint8)


def multiplex_extra(st, t):
    """The station's pilot and RDS as instantaneous frequency (a fraction of 75 kHz) over `t`."""
    out = np.zeros(len(t))
    cycles = PILOT_HZ * t
    turn = 2 * np.pi * (cycles % 1)  # reduced in float64 before any sine: cycles grow large
    if st.get("pilot"):
        out += PILOT_LEVEL * np.sin(turn)
    if st.get("rds"):
        bits = rds_bits(st["rds"])
        pos = cycles / 16
        k = np.floor(pos).astype(np.int64)
        first = int(k[0])
        sent = bits[np.arange(first, int(k[-1]) + 1) % len(bits)]
        coded = np.bitwise_xor.accumulate(sent)  # differential: a 1 flips the level
        level = coded[k - first].astype(np.float64) * 2 - 1
        out += RDS_LEVEL * level * np.sin(2 * np.pi * (pos % 1)) * np.sin(3 * turn)
    return out


class StreamResult:
    def __init__(self, ret):
        self.ret = ret
        self.flags = 0
        self.timeNs = 0


def load_stations(path=STATIONS_FILE):
    return json.loads(Path(path).read_text())


class SimDevice:
    """Generates complex baseband for the tuned band, continuous in time and phase."""

    def __init__(self, stations=None, seed=7, noise_dbfs=-70.0, dc_dbfs=-30.0, paced=False):
        doc = stations if stations is not None else load_stations()
        self.stations = doc["stations"]
        self.rng = np.random.default_rng(seed)
        self.noise = 10 ** (noise_dbfs / 20)
        self.dc = 10 ** (dc_dbfs / 20)
        self.rate = 8e6
        self.freq = 100e6
        self.gain = {"LNA": 24, "VGA": 20, "AMP": 0}
        self.t = 0  # samples produced so far
        self._cache_key = self._cache = None
        self._rich = {}  # (rate, station name) -> its baseband over PERIOD_CAP samples
        self.active = False
        self.paced = paced
        self._clock = None

    # --- the SoapySDR surface ---
    def setSampleRate(self, _dir, _ch, rate):
        self.rate = float(rate)

    def getSampleRate(self, _dir, _ch):
        return self.rate

    def setBandwidth(self, _dir, _ch, _bw):
        pass

    def setFrequency(self, _dir, _ch, freq):
        self.freq = float(freq)

    def getFrequency(self, _dir, _ch):
        return self.freq

    def setGain(self, _dir, _ch, name, value):
        self.gain[name] = float(value)

    def setupStream(self, _dir, _fmt):
        return object()

    def activateStream(self, _stream):
        self.active = True
        self._clock = None

    def deactivateStream(self, _stream):
        self.active = False

    def closeStream(self, _stream):
        self.active = False

    def readStream(self, _stream, buffs, n, timeoutUs=0):
        """Like a real device: samples arrive at the sample rate, never faster."""
        out = buffs[0]
        n = min(n, len(out))
        if self.paced:
            now = time.monotonic()
            if self._clock is None or now - self._clock[0] > 1.0 + self._clock[1] / self.rate:
                self._clock = [now, 0]  # (re)start, or we fell more than a second behind
            due = self._clock[0] + (self._clock[1] + n) / self.rate
            if due > now:
                time.sleep(due - now)
            self._clock[1] += n
        out[:n] = self.generate(n)
        return StreamResult(n)

    # --- the model ---
    def gain_linear(self):
        total = self.gain["LNA"] + self.gain["VGA"] + self.gain["AMP"] - 44.0
        return 10 ** (total / 20)

    def _period(self):
        """Samples after which every station's signal repeats exactly.

        Every station offset and tone is a whole number of hertz, so the sum of them repeats
        after 1/g seconds, g being their greatest common divisor (taken with the sample rate so
        the period is a whole number of samples). Capped: past the cap the period wraps with a
        small phase step, which a simulator can afford.
        """
        rate = int(self.rate)
        if any(st.get("pilot") or st.get("rds") for st in self._in_band()):
            return PERIOD_CAP  # 19 kHz and 1187.5 bit/s fit no short period: the longest one
        g = rate
        for st in self._in_band():
            g = math.gcd(g, int(round(st["mhz"] * 1e6 - self.freq)))
            if "tone_hz" in st:
                g = math.gcd(g, int(st["tone_hz"]))
        return min(rate // max(g, 1), PERIOD_CAP)

    def _in_band(self):
        lo, hi = self.freq - self.rate / 2, self.freq + self.rate / 2
        return [st for st in self.stations if lo < st["mhz"] * 1e6 < hi]

    def _table(self):
        """The deterministic part of the signal (stations and DC), one period long, cached.

        Each station is computed over its own period (rate / gcd(rate, offset, tone)), which
        divides the table's, and tiled; a station with a pilot or RDS has no short period, so its
        baseband is computed once per sample rate over the longest period and only turned to
        its offset here.
        """
        key = (self.rate, self.freq, tuple(sorted(self.gain.items())))
        if self._cache_key == key:
            return self._cache
        n = self._period()
        rate = int(self.rate)
        x = np.full(n, self.dc, np.complex64)
        g = self.gain_linear()
        for st in self._in_band():
            amp = np.float32(g * 10 ** (st["dbfs"] / 20))
            off = int(round(st["mhz"] * 1e6 - self.freq))
            short = min(n, rate // math.gcd(rate, off, int(st.get("tone_hz", 0))))
            carrier = np.resize(np.exp(2j * np.pi * off * np.arange(short) / rate).astype(np.complex64), n)
            x += amp * carrier * self._baseband(st, n if (st.get("pilot") or st.get("rds")) else short, n)
        self._cache_key, self._cache = key, x
        return self._cache

    def _baseband(self, st, length, n):
        """The station's modulation at 0 Hz over `length` samples, tiled to `n` (complex64)."""
        kind = st["kind"]
        rich = st.get("pilot") or st.get("rds")
        if rich and (self.rate, st["name"]) in self._rich:
            return self._rich[(self.rate, st["name"])]
        t = np.arange(length) / self.rate
        if kind in ("fm", "nfm"):
            dev = st.get("deviation_hz", 75_000 if kind == "fm" else 2_500)
            tone = st["tone_hz"]
            # a tone-modulated carrier's phase: (dev/tone) * sin(2*pi*tone*t)
            phase = (dev / tone) * np.sin(2 * np.pi * ((tone * t) % 1))
            if rich:
                # the multiplex's other parts, integrated to phase at 75 kHz full deviation
                phase += np.cumsum(multiplex_extra(st, t)) * (2 * np.pi * 75_000 / self.rate)
            w = np.exp(1j * phase.astype(np.float32))
        elif kind == "am":
            w = (1 + st.get("depth", 0.5) * np.sin(2 * np.pi * ((st["tone_hz"] * t) % 1))).astype(np.complex64)
        else:  # cw: a steady carrier
            w = np.ones(length, np.complex64)
        w = np.resize(w.astype(np.complex64), n)
        if rich:
            self._rich = {(self.rate, st["name"]): w}  # one rate at a time: it is large
        return w

    def generate(self, n):
        table = self._table()
        period = len(table)
        out = np.empty(n, np.complex64)
        done, pos = 0, self.t % period  # a retune may have shortened the period
        while done < n:  # copy the periodic part chunk by chunk, no index arrays
            take = min(n - done, period - pos)
            out[done:done + take] = table[pos:pos + take]
            done += take
            pos = (pos + take) % period
        self.t = pos
        # Fresh noise, interleaved I/Q from one stream, so any block size gives the same signal.
        noise = self.rng.standard_normal(2 * n, dtype=np.float32).view(np.complex64)
        out += np.float32(self.noise / np.sqrt(2)) * noise
        # int8-like quantisation and clipping, like the HackRF's ADC path (in place, on I and Q)
        flat = out.view(np.float32)
        np.multiply(flat, 127, out=flat)
        np.round(flat, out=flat)
        np.clip(flat, -127, 127, out=flat)
        np.multiply(flat, np.float32(1 / 127), out=flat)
        return out
