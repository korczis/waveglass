"""Objective WFM receiver quality: a synthetic stereo broadcast through a demodulator, measured.

The signal is what a real FM broadcaster sends, built from known parts so the output can be
judged against them:
  L and R audio: tones spread over the audio band (different sets on each side), pre-emphasised
  multiplex: (L+R) + 19 kHz pilot (9 %) + (L-R) on 38 kHz DSB-SC, 75 kHz peak deviation
  a neighbour: a second, stronger station `neighbour_offset` Hz away, carrying other tones

Measured on the receiver's mono output (L+R):
  response_db: the level of each tone relative to the 1 kHz tone (a flat receiver reads 0)
  sinad_db:    tone power against everything else in 50 Hz - 15 kHz (noise, distortion, leaks)
  neighbour_db: power at the neighbour's tones relative to the wanted 1 kHz tone

    python3 server/fmbench.py            print the report for the current demodulator
    python3 server/fmbench.py --check    and fail when a scene is below its floor (CI)
"""
import json
import sys

import numpy as np
from scipy import signal

RATE = 8_000_000
MPX_RATE = 400_000  # the multiplex is built here, then interpolated to RATE
DEVIATION = 75_000
LEFT = (100, 1_000, 5_000, 12_000)
RIGHT = (400, 3_000, 8_000, 14_000)
NEIGHBOUR = (2_200, 6_600)


def preemphasis(x, rate, tau=50e-6):
    """The broadcaster's pre-emphasis: the inverse of the receiver's one-pole de-emphasis."""
    a = np.exp(-1.0 / (rate * tau))
    return signal.lfilter([1, -a], [1 - a], x)


def tones(freqs, t, level):
    return sum(level * np.sin(2 * np.pi * f * t + i) for i, f in enumerate(freqs))


def station(seconds, left, right, stereo=True, tau=50e-6):
    """A stereo FM multiplex at MPX_RATE, scaled to +/- 1 at full deviation."""
    t = np.arange(int(seconds * MPX_RATE)) / MPX_RATE
    l = preemphasis(tones(left, t, 0.08), MPX_RATE, tau)
    r = preemphasis(tones(right, t, 0.08), MPX_RATE, tau)
    mpx = 0.45 * (l + r)
    if stereo:
        mpx += 0.09 * np.sin(2 * np.pi * 19_000 * t)
        mpx += 0.45 * (l - r) * np.sin(2 * np.pi * 38_000 * t)
    return mpx / max(1.0, np.max(np.abs(mpx)))


def fm_iq(mpx, offset, level_db):
    """Frequency-modulate the multiplex onto a carrier `offset` Hz from the centre, at RATE."""
    up = RATE // MPX_RATE
    m = signal.resample_poly(mpx, up, 1)
    phase = 2 * np.pi * np.cumsum(offset + DEVIATION * m) / RATE
    return (10 ** (level_db / 20)) * np.exp(1j * phase)


def scene(seconds=1.0, offset=300_000, neighbour_offset=1_900_000, neighbour_db=20, seed=7):
    rng = np.random.default_rng(seed)
    want = fm_iq(station(seconds, LEFT, RIGHT), offset, -30)
    iq = want
    if neighbour_offset is not None:
        iq = iq + fm_iq(station(seconds, NEIGHBOUR, NEIGHBOUR), offset + neighbour_offset,
                        -30 + neighbour_db)
    n = len(iq)
    iq = iq + 10 ** (-75 / 20) * (rng.standard_normal(n) + 1j * rng.standard_normal(n)) / np.sqrt(2)
    return iq.astype(np.complex64)


def tone_power(x, rate, f, width=3.0):
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    freqs = np.fft.rfftfreq(len(x), 1 / rate)
    band = (freqs > f - width) & (freqs < f + width)
    return spec[band].sum(), spec, freqs


def measure(audio, rate):
    x = audio[int(0.2 * rate):].astype(np.float64)  # let the filters settle
    p1k, spec, freqs = tone_power(x, rate, 1_000)
    response = {}
    tone_mask = np.zeros_like(freqs, bool)
    for f in sorted(LEFT + RIGHT):
        p, _, _ = tone_power(x, rate, f)
        response[f] = round(10 * np.log10(p / p1k), 1) if p > 0 else None
        tone_mask |= (freqs > f - 3) & (freqs < f + 3)
    audio_band = (freqs > 50) & (freqs < 15_000)
    sig = spec[tone_mask & audio_band].sum()
    rest = spec[~tone_mask & audio_band].sum()
    nb = sum(tone_power(x, rate, f)[0] for f in NEIGHBOUR)
    return {
        "response_db": response,
        "sinad_db": round(10 * np.log10(sig / max(rest, 1e-30)), 1),
        "neighbour_db": round(10 * np.log10(max(nb, 1e-30) / p1k), 1),
        "pilot_db": round(10 * np.log10(max(tone_power(x, rate, 19_000)[0], 1e-30) / p1k), 1)
        if rate > 38_000 else None,
    }


def run(make_demod, seconds=1.0, block=65_536, **scene_args):
    """Feed the scene in blocks, as the radio does, and measure what comes out."""
    iq = scene(seconds, **scene_args)
    demod = make_demod(RATE, scene_args.get("offset", 300_000))
    out = [demod.process(iq[i:i + block]) for i in range(0, len(iq), block)]
    audio = np.concatenate(out)
    return measure(audio, getattr(demod, "audio_rate", 50_000))


# What the receiver must reach (ADR 0002); --check fails below them.
FLOORS = {"clean": 60.0, "neighbour +20 dB at 1.9 MHz": 55.0}


if __name__ == "__main__":
    sys.path.insert(0, __file__.rsplit("/", 1)[0])
    import fm

    report = {
        "clean": run(lambda r, o: fm.Demod(r, o, "wfm"), neighbour_offset=None),
        "neighbour +20 dB at 1.9 MHz": run(lambda r, o: fm.Demod(r, o, "wfm")),
    }
    print(json.dumps(report, indent=1))
    if "--check" in sys.argv:
        low = {k: v["sinad_db"] for k, v in report.items() if v["sinad_db"] < FLOORS[k]}
        if low:
            print(f"fmbench: below the floor {FLOORS}: {low}", file=sys.stderr)
            sys.exit(1)
        print("fmbench: every scene above its floor")
