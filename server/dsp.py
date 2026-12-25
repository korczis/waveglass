"""Spectrum maths for sdr-web: pure functions over numpy arrays, no hardware."""

import numpy as np

DISPLAY_BINS = 1024
PEAKS = 16  # a broadcast band shows more than ten stations in 8 MHz


def window(size):
    """Blackman-Harris window, normalised to unit coherent gain."""
    n = np.arange(size)
    a0, a1, a2, a3 = 0.35875, 0.48829, 0.14128, 0.01168
    w = (a0 - a1 * np.cos(2 * np.pi * n / (size - 1))
         + a2 * np.cos(4 * np.pi * n / (size - 1))
         - a3 * np.cos(6 * np.pi * n / (size - 1)))
    return (w / w.sum()).astype(np.float32)


def power_spectrum_db(blocks, win):
    """Average power spectrum of complex blocks (rows), fft-shifted, in dBFS.

    A full-scale complex tone (amplitude 1.0) reads 0 dBFS at its bin.
    """
    blocks = np.atleast_2d(blocks)
    spec = np.fft.fft(blocks * win, axis=1)
    power = np.mean(np.abs(spec) ** 2, axis=0)
    return 10.0 * np.log10(np.fft.fftshift(power) + 1e-20)


def decimate_bins(db, bins=DISPLAY_BINS):
    """Reduce a spectrum to `bins` points by taking the maximum of each group (keeps peaks)."""
    size = db.shape[0]
    if size <= bins:
        return db
    if size % bins:
        raise ValueError(f"spectrum size {size} is not a multiple of {bins}")
    return db.reshape(bins, size // bins).max(axis=1)


def bin_frequencies(center_hz, sample_rate, bins):
    """Centre frequency of each fft-shifted bin, in Hz."""
    step = sample_rate / bins
    return center_hz - sample_rate / 2 + step * (np.arange(bins) + 0.5)


def find_peaks(db, center_hz, sample_rate, count=PEAKS, min_separation=8, floor_margin_db=6.0,
               dc_spike=True):
    """The strongest local maxima, at least `floor_margin_db` above the median noise floor.

    Returns [{"hz": float, "db": float, "bin": int}], strongest first; peaks closer than
    `min_separation` bins to a stronger one are dropped. The bins at the centre are skipped when the
    radio leaves a DC spike there (its record says: drivers/<id>.json).
    """
    bins = db.shape[0]
    floor = float(np.median(db))
    freqs = bin_frequencies(center_hz, sample_rate, bins)
    dc = bins // 2
    order = np.argsort(db)[::-1]
    peaks = []
    for idx in order:
        if db[idx] < floor + floor_margin_db or len(peaks) >= count:
            break
        if dc_spike and abs(int(idx) - dc) <= 1:
            continue
        lo, hi = max(0, idx - 1), min(bins, idx + 2)
        if db[idx] < db[lo:hi].max():
            continue
        if any(abs(int(idx) - p["bin"]) < min_separation for p in peaks):
            continue
        peaks.append({"hz": float(freqs[idx]), "db": round(float(db[idx]), 1), "bin": int(idx)})
    return peaks
