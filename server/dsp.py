"""The spectrum a frame carries: algoglyph's streaming analyser (server/agdsp.py), and the rules of the
peaks shown. The window, the FFT, the average, the noise floor and the peaks are algoglyph's."""

import agdsp
import numpy as np

DISPLAY_BINS = 1024
PEAKS = 16  # a broadcast band shows more than ten stations in 8 MHz
SEPARATION = 8  # bins between two peaks
MARGIN_DB = 6.0  # how far above the noise floor a peak stands


def centre_peak(db, floor, peaks):
    """`peaks` with the one at the centre, for a radio that leaves no spike there: algoglyph always
    passes over the bin at the centre and its neighbours."""
    dc = len(db) // 2
    i = max(range(dc - 1, dc + 2), key=lambda k: db[k])
    near = [p for p in peaks if abs(p[0] - i) < SEPARATION]
    if db[i] < floor + MARGIN_DB or db[i] < max(db[i - 1], db[i + 1]) or any(p[2] > db[i] for p in near):
        return peaks
    here = (i, (i + 0.5) / len(db) - 0.5, float(db[i]))
    return sorted([here, *(p for p in peaks if p not in near)], key=lambda p: -p[2])[:PEAKS]


class Analyzer:
    """Spectra of IQ in blocks of `size` samples. It belongs to the thread that made it."""

    def __init__(self, size, dc_spike=True):
        self.size, self.dc_spike = size, dc_spike
        self.block = agdsp.Spectrum(size, DISPLAY_BINS)

    def look(self, iq, center_hz, rate):
        """What a frame says of `iq`: {db, averages, floor, peaks}. Samples after the last whole block
        are left out: the next look is at another moment, and a block across both would smear."""
        self.block.feed(iq[:len(iq) // self.size * self.size])
        db, averages, floor = self.block.take()
        peaks = self.block.peaks(PEAKS, SEPARATION, MARGIN_DB)
        if not self.dc_spike:
            peaks = centre_peak(db, floor, peaks)
        return {"db": np.round(db.astype(np.float64), 1).tolist(), "averages": averages, "floor": round(floor, 1),
                "peaks": [{"hz": center_hz + rate * at, "db": round(level, 1), "bin": b} for b, at, level in peaks]}
