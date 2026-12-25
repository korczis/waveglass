"""A seeded simulated radio with the small SoapySDR surface waveglass uses.

It lets CI, the public demo and development run without hardware, and it is meaningful to test
against: wideband FM stations carry real audio (a tone per station, so a demodulator can be
checked by frequency), AM and CW carriers, a noise floor, the HackRF-like DC spike, and int8-like
quantisation. Stations are read from `sim/stations.json`, the same file the browser demo uses.
"""

import functools
import json
import math
import time
from pathlib import Path

import numpy as np

STATIONS_FILE = Path(__file__).resolve().parent.parent / "sim" / "stations.json"
PROTOCOLS_FILE = Path(__file__).resolve().parent / "protocols.json"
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


def multiplex_extra(st, idx, rate):
    """The station's pilot and RDS as instantaneous frequency (a fraction of 75 kHz) at the
    integer sample indices `idx` (int64), exactly: phases are reduced in integers first."""
    out = np.zeros(len(idx))
    turn = 2 * np.pi * ((int(PILOT_HZ) * (idx % rate)) % rate) / rate  # the pilot's phase
    if st.get("pilot"):
        out += PILOT_LEVEL * np.sin(turn)
    if st.get("rds"):
        k, frac = rds_clock(idx, rate)
        level = rds_levels(st["rds"])[k % len(rds_levels(st["rds"]))]
        out += RDS_LEVEL * level * np.sin(2 * np.pi * frac) * np.sin(3 * turn)
    return out


def rds_clock(idx, rate):
    """The RDS bit (pilot / 16) at each sample index, and how far into it, 0..1."""
    whole = int(PILOT_HZ) * idx
    return whole // (16 * rate), (whole % (16 * rate)) / (16 * rate)


def multiplex_phase(st, idx, rate):
    """The phase (radians) that the pilot and RDS add to the carrier at sample indices `idx`:
    the integral of `multiplex_extra` at 75 kHz full deviation, in closed form, so it needs no
    running sum. Over a whole bit the RDS symbol, sin(2 pi u) sin(2 pi 48 u), integrates to zero,
    so its phase returns to where it was at each bit boundary."""
    out = np.zeros(len(idx))
    full = 2 * np.pi * 75_000
    if st.get("pilot"):
        turn = 2 * np.pi * ((int(PILOT_HZ) * (idx % rate)) % rate) / rate
        out -= full * PILOT_LEVEL * np.cos(turn) / (2 * np.pi * PILOT_HZ)
    if st.get("rds"):
        k, u = rds_clock(idx, rate)
        level = rds_levels(st["rds"])[k % len(rds_levels(st["rds"]))]
        # integral over u of sin(2 pi u) sin(96 pi u) = (cos(2 pi 47 u) - cos(2 pi 49 u)) / 2
        shape = 0.5 * (np.sin(2 * np.pi * 47 * u) / (2 * np.pi * 47) - np.sin(2 * np.pi * 49 * u) / (2 * np.pi * 49))
        out += full * RDS_LEVEL * level * shape * (16 / PILOT_HZ)
    return out


def audio_phase(st, dev, tone, idx, rate):
    """The phase (radians) the station's audio adds at sample indices `idx`, in closed form. Mono:
    the tone, `dev` Hz deviation (as a cosine of frequency). Stereo (`pilot` and `right_tone_hz`):
    (L+R)/2 plus (L-R)/2 on 38 kHz locked to the pilot (sin of twice its phase), L the tone and R
    `right_tone_hz` (0: silent), each product split into its sum and difference tones."""
    ang = lambda f: 2 * np.pi * ((int(f) * (idx % rate)) % rate) / rate
    if not (st.get("pilot") and "right_tone_hz" in st):
        return (dev / tone) * np.sin(ang(tone))
    sub = 2 * int(PILOT_HZ)
    out = np.zeros(len(idx))
    for f, sign in ((tone, 1), (int(st["right_tone_hz"]), -1)):
        if not f:
            continue
        # cos(A)/2 for L+R, and sign * cos(A) sin(C)/2 = sign (sin(C+A) + sin(C-A))/4 for L-R
        out += 0.5 * dev * np.sin(ang(f)) / f
        out -= sign * 0.25 * dev * (np.cos(ang(sub + f)) / (sub + f) + np.cos(ang(sub - f)) / (sub - f))
    return out


def rds_levels(cfg):
    """The differentially coded levels (+1/-1) of the bits, twice round: after two rounds the
    level is back where it began, so the sequence repeats exactly."""
    key = json.dumps(cfg, sort_keys=True)
    if key not in _LEVELS:
        bits = np.tile(rds_bits(cfg), 2)
        _LEVELS[key] = np.bitwise_xor.accumulate(bits).astype(np.float64) * 2 - 1
    return _LEVELS[key]


_LEVELS = {}


class StreamResult:
    def __init__(self, ret):
        self.ret = ret
        self.flags = 0
        self.timeNs = 0


def rich(st):
    """A station with a stereo pilot or RDS, made as the samples go rather than from the table."""
    return bool(st.get("pilot") or st.get("rds"))


def load_stations(path=STATIONS_FILE):
    return json.loads(Path(path).read_text())


@functools.lru_cache
def example_runs(protocol, path=PROTOCOLS_FILE):
    """The pulses and gaps, in microseconds, of a protocol record's example."""
    with open(path, encoding="utf-8") as f:
        return next(r["example"]["runs"] for r in json.load(f)["protocols"] if r["id"] == protocol)


class SimDevice:
    """Generates complex baseband for the tuned band, continuous in time and phase."""

    def __init__(self, stations=None, seed=7, noise_dbfs=-50.0, dc_dbfs=-30.0, paced=False):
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
        self.n = 0  # samples produced since the start, for the stations made as they go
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
        g = rate
        for st in self._in_band():
            if rich(st):
                continue  # made as it goes, not from the table
            g = math.gcd(g, int(round(st["mhz"] * 1e6 - self.freq)))
            if "tone_hz" in st:
                g = math.gcd(g, int(st["tone_hz"]))
        base = rate // max(g, 1)
        # whole repeats of it, at least 64 Ki samples, so a block is copied in a few slices
        return min(base * -(-65_536 // base), PERIOD_CAP)

    def _rich_block(self, st, n):
        """A station with a pilot or RDS over the next `n` samples, made as it goes: neither 19 kHz
        nor 1187.5 bit/s nor the RDS group cycle fits a table's short period.

        Its whole phase (the carrier's turn, the tone, the pilot, RDS) is worked out exactly, in
        closed form, on a grid of about 400 kS/s and reduced there; between grid points it is a
        straight line, run in float32 from each point's reduced phase, so only the line and the
        final sine and cosine run at the full rate.
        """
        rate = int(self.rate)
        step = max(d for d in range(1, max(2, rate // 400_000) + 1) if rate % d == 0)
        n0 = self.n
        first = n0 // step
        j = np.arange(first, (n0 + n) // step + 2, dtype=np.int64) * step
        dev, tone = st.get("deviation_hz", 75_000), int(st["tone_hz"])
        off = int(round(st["mhz"] * 1e6 - self.freq))
        turns = ((off * (j % rate)) % rate) / rate  # the carrier, exact in integers
        phase = 2 * np.pi * turns + audio_phase(st, dev, tone, j, rate)
        phase += multiplex_phase(st, j, rate)
        # each grid interval's slope from the unreduced difference, its start reduced
        slope = np.diff(phase) + 2 * np.pi * (off * step - np.diff(turns * rate)) / rate
        start = np.remainder(phase[:-1], 2 * np.pi).astype(np.float32)
        ramp = np.tile(np.arange(step, dtype=np.float32) / step, len(slope))
        line = np.repeat(start, step) + np.repeat((slope).astype(np.float32), step) * ramp
        skip = n0 - first * step
        line = line[skip:skip + n]
        amp = np.float32(self.gain_linear() * 10 ** (st["dbfs"] / 20))
        out = np.empty(n, np.complex64)  # cosine and sine in float32: half the time of exp
        np.multiply(np.cos(line), amp, out=out.real)
        np.multiply(np.sin(line), amp, out=out.imag)
        return out

    def _in_band(self):
        lo, hi = self.freq - self.rate / 2, self.freq + self.rate / 2
        return [st for st in self.stations if lo < st["mhz"] * 1e6 < hi]

    def _table(self):
        """The deterministic part of the signal (stations and DC), one period long, cached.

        Each station is computed over its own period (rate / gcd(rate, offset, tone)), which
        divides the table's, and tiled. A station with a pilot or RDS is not here: it is made as
        it goes (`_rich_block`).
        """
        key = (self.rate, self.freq, tuple(sorted(self.gain.items())))
        if self._cache_key == key:
            return self._cache
        n = self._period()
        rate = int(self.rate)
        x = np.full(n, self.dc, np.complex64)
        g = self.gain_linear()
        for st in self._in_band():
            if rich(st) or "burst" in st or "protocol" in st:
                continue
            amp = np.float32(g * 10 ** (st["dbfs"] / 20))
            off = int(round(st["mhz"] * 1e6 - self.freq))
            short = min(n, rate // math.gcd(rate, off, int(st.get("tone_hz", 0))))
            carrier = np.resize(np.exp(2j * np.pi * off * np.arange(short) / rate).astype(np.complex64), n)
            x += amp * carrier * self._baseband(st, short, n)
        self._cache_key, self._cache = key, x
        return self._cache

    def _baseband(self, st, length, n):
        """The station's modulation at 0 Hz over `length` samples, tiled to `n` (complex64)."""
        kind = st["kind"]
        t = np.arange(length) / self.rate
        if kind in ("fm", "nfm"):
            dev = st.get("deviation_hz", 75_000 if kind == "fm" else 2_500)
            tone = st["tone_hz"]
            # a tone-modulated carrier's phase: (dev/tone) * sin(2*pi*tone*t)
            w = np.exp(1j * (dev / tone) * np.sin(2 * np.pi * ((tone * t) % 1)))
        elif kind == "am":
            w = 1 + st.get("depth", 0.5) * np.sin(2 * np.pi * ((st["tone_hz"] * t) % 1))
        else:  # cw: a steady carrier
            w = np.ones(length)
        return np.resize(w.astype(np.complex64), n)

    def _add_burst(self, st, out):
        """A carrier that is on the air for `on_s` of every `every_s` seconds, added while it is."""
        rate, on, every = int(self.rate), st["burst"]["on_s"], st["burst"]["every_s"]
        k = np.arange(self.n, self.n + len(out), dtype=np.int64)
        keyed = k % int(every * rate) < int(on * rate)
        if keyed.any():
            off = int(round(st["mhz"] * 1e6 - self.freq))
            turns = ((off * (k[keyed] % rate)) % rate) / rate
            out[keyed] += (self.gain_linear() * 10 ** (st["dbfs"] / 20) * np.exp(2j * np.pi * turns)).astype(np.complex64)

    def _add_device(self, st, out):
        """A device of a protocol record: the burst of the record's own example, every `every_s` seconds."""
        rate = int(self.rate)
        edges = np.cumsum(example_runs(st["protocol"])) * rate / 1e6
        at = np.arange(self.n, self.n + len(out), dtype=np.int64)
        into = at % int(st["every_s"] * rate)
        keyed = (into < edges[-1]) & (np.searchsorted(edges, into, "right") % 2 == 0)
        if keyed.any():
            off = int(round(st["mhz"] * 1e6 - self.freq))
            turns = ((off * (at[keyed] % rate)) % rate) / rate
            out[keyed] += (self.gain_linear() * 10 ** (st["dbfs"] / 20) * np.exp(2j * np.pi * turns)).astype(np.complex64)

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
        # Fresh noise, interleaved I/Q from one stream, so any block size gives the same signal: a
        # third of the converter's step on I and on Q, as an ADC's own. Much less would round to
        # nothing, and a band without a strong station would read -200 dBFS with false carriers.
        for st in self._in_band():
            if rich(st):
                out += self._rich_block(st, n)
            elif "burst" in st:
                self._add_burst(st, out)
            elif "protocol" in st:
                self._add_device(st, out)
        self.n += n
        noise = self.rng.standard_normal(2 * n, dtype=np.float32).view(np.complex64)
        out += np.float32(self.noise / np.sqrt(2)) * noise
        # int8-like quantisation and clipping, like the HackRF's ADC path (in place, on I and Q)
        flat = out.view(np.float32)
        np.multiply(flat, 127, out=flat)
        np.round(flat, out=flat)
        np.clip(flat, -127, 127, out=flat)
        np.multiply(flat, np.float32(1 / 127), out=flat)
        return out
