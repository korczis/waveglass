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
            g = math.gcd(g, int(round(st["mhz"] * 1e6 - self.freq)))
            if "tone_hz" in st:
                g = math.gcd(g, int(st["tone_hz"]))
        return min(rate // max(g, 1), PERIOD_CAP)

    def _in_band(self):
        lo, hi = self.freq - self.rate / 2, self.freq + self.rate / 2
        return [st for st in self.stations if lo < st["mhz"] * 1e6 < hi]

    def _table(self):
        """The deterministic part of the signal (stations and DC), one period long, cached."""
        key = (self.rate, self.freq, tuple(sorted(self.gain.items())))
        if self._cache_key == key:
            return self._cache
        n = self._period()
        t = np.arange(n) / self.rate
        x = np.full(n, self.dc, np.complex128)
        g = self.gain_linear()
        for st in self._in_band():
            amp = g * 10 ** (st["dbfs"] / 20)
            off = st["mhz"] * 1e6 - self.freq
            kind = st["kind"]
            if kind in ("fm", "nfm"):
                dev = st.get("deviation_hz", 75_000 if kind == "fm" else 2_500)
                tone = st["tone_hz"]
                # phase of a tone-modulated FM carrier: 2*pi*(off*t) + (dev/tone)*sin(2*pi*tone*t)
                x += amp * np.exp(1j * (2 * np.pi * off * t + (dev / tone) * np.sin(2 * np.pi * tone * t)))
            elif kind == "am":
                env = 1 + st.get("depth", 0.5) * np.sin(2 * np.pi * st["tone_hz"] * t)
                x += amp * env * np.exp(2j * np.pi * off * t)
            else:  # cw: a steady carrier
                x += amp * np.exp(2j * np.pi * off * t)
        self._cache_key, self._cache = key, x.astype(np.complex64)
        return self._cache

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
