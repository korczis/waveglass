"""algoglyph's receiver kernels, loaded natively through ctypes.

The library is built by scripts/native.sh from the algoglyph revision native/Cargo.toml pins: the
same Rust the page runs as wasm, through the same C ABI (ag_dsp_*). Nothing here processes a
sample; this module only moves blocks in and out.

A receiver belongs to the thread that made it (the ABI keeps its handles per thread).
"""
import ctypes
import json
import os
from pathlib import Path

import numpy as np

ABI_VERSION = 1
AUDIO_RATE = 48_000
COMPOSITE_RATE = 400_000


def _find():
    explicit = os.environ.get("WAVEGLASS_AGDSP")
    if explicit:
        return Path(explicit)
    here = Path(__file__).resolve().parent / "native"
    for name in ("libagdsp.so", "libagdsp.dylib"):
        if (here / name).exists():
            return here / name
    raise FileNotFoundError(f"no libagdsp in {here}: run scripts/native.sh")


def _load(path):
    lib = ctypes.CDLL(str(path))
    u32, f64, f32, size = ctypes.c_uint32, ctypes.c_double, ctypes.c_float, ctypes.c_size_t
    sig = {
        "ag_dsp_abi": ([], u32),
        "ag_dsp_chan_new": ([u32, f64, f64, f64], u32),
        "ag_dsp_wfm_new": ([u32, f64, f64, f64, f64], u32),
        "ag_dsp_nfm_new": ([u32, f64, f64, f64, f64], u32),
        "ag_dsp_am_new": ([u32, f64, f64], u32),
        "ag_dsp_input": ([u32, size], ctypes.POINTER(f32)),
        "ag_dsp_run": ([u32, size], u32),
        "ag_dsp_output": ([u32], ctypes.POINTER(f32)),
        "ag_dsp_level": ([u32], f32),
        "ag_dsp_set_width": ([u32, f64], u32),
        "ag_dsp_wfm_blend": ([u32, u32], u32),
        "ag_dsp_snr": ([u32], f32),
        "ag_dsp_cutoff": ([u32], f32),
        "ag_dsp_wfm_stereo": ([u32, u32], u32),
        "ag_dsp_pilot": ([u32], f32),
        "ag_dsp_separation": ([u32], f32),
        "ag_dsp_rds": ([u32], ctypes.c_void_p),
        "ag_dsp_rds_len": ([u32], u32),
        "ag_dsp_spectrum_new": ([u32, u32], u32),
        "ag_dsp_spectrum_take": ([u32], u32),
        "ag_dsp_spectrum_averages": ([u32], u32),
        "ag_dsp_spectrum_floor": ([u32], f32),
        "ag_dsp_spectrum_peaks": ([u32, u32, u32, f32], u32),
        "ag_dsp_spectrum_peaks_data": ([u32], ctypes.POINTER(f64)),
        "ag_dsp_free": ([u32], None),
        # the devices heard (native/abi.rs), called by server/devices.py
        "wg_devices_new": ([u32], u32),
        "wg_devices_text": ([u32, size], ctypes.c_void_p),
        "wg_devices_records": ([u32], ctypes.c_int32),
        "wg_devices_input": ([u32, size], ctypes.c_void_p),
        "wg_devices_run": ([u32, f64, f64], ctypes.c_int32),
        "wg_devices_retuned": ([u32], None),
        "wg_devices_report": ([u32], size),
        "wg_devices_answer": ([u32], ctypes.c_void_p),
        "wg_devices_free": ([u32], None),
    }
    for name, (args, res) in sig.items():
        fn = getattr(lib, name)
        fn.argtypes, fn.restype = args, res
    if lib.ag_dsp_abi() != ABI_VERSION:
        raise RuntimeError(f"{path}: ABI {lib.ag_dsp_abi()}, waveglass speaks {ABI_VERSION}")
    return lib


LIB = _load(_find())


class Block:
    """One kernel block by handle: complex64 in, float32 out (audio, or IQ for a channelizer)."""

    def __init__(self, handle, what):
        if handle == 0:
            raise ValueError(f"algoglyph refused the {what}")
        self.h = handle

    def feed(self, iq):
        """Runs the samples through; the block's own count of what they made."""
        iq = np.ascontiguousarray(iq, dtype=np.complex64)
        n = len(iq)
        dst = LIB.ag_dsp_input(self.h, n)
        ctypes.memmove(dst, iq.ctypes.data, iq.nbytes)
        return LIB.ag_dsp_run(self.h, n)

    def process(self, iq):
        return self._read(self.feed(iq))

    def _read(self, n):
        if n == 0:
            return np.zeros(0, np.float32)
        return np.ctypeslib.as_array(LIB.ag_dsp_output(self.h), shape=(n,)).copy()

    @property
    def level_db(self):
        return round(float(LIB.ag_dsp_level(self.h)), 1)

    def set_blend(self, on):
        """A WFM receiver's high blend on or off; False for any other block."""
        return LIB.ag_dsp_wfm_blend(self.h, 1 if on else 0) == 1

    @property
    def snr_db(self):
        """The audio SNR a WFM receiver reckons, dB; None for any other block."""
        v = float(LIB.ag_dsp_snr(self.h))
        return None if v != v else round(v, 1)

    def set_width(self, width):
        """The channel filter `width` Hz wide from now on, the rest of the receiver kept (its
        pilot lock, stereo share, RDS); False, and nothing changes, if refused."""
        return LIB.ag_dsp_set_width(self.h, float(width)) == 1

    def set_stereo(self, on):
        """A WFM receiver's output: interleaved left and right, or mono; False if not WFM."""
        return LIB.ag_dsp_wfm_stereo(self.h, 1 if on else 0) == 1

    @property
    def pilot(self):
        """The stereo pilot's level when locked (a fraction of full deviation), 0.0 without one."""
        v = float(LIB.ag_dsp_pilot(self.h))
        return None if v != v else round(v, 3)

    @property
    def separation(self):
        """How much of L-R is mixed in, 0 (mono) .. 1 (full stereo); None if not WFM."""
        v = float(LIB.ag_dsp_separation(self.h))
        return None if v != v else round(v, 2)

    def rds(self):
        """What the station's RDS has said (name, text, PI, PTY, clock, counts); None if not WFM."""
        ptr = LIB.ag_dsp_rds(self.h)
        n = LIB.ag_dsp_rds_len(self.h)
        return json.loads(ctypes.string_at(ptr, n).decode()) if ptr and n else None

    @property
    def cutoff_hz(self):
        """Where its high blend cuts the treble, Hz (15000: not cutting); None if not WFM."""
        v = float(LIB.ag_dsp_cutoff(self.h))
        return None if v != v else round(v)

    def close(self):
        if self.h:
            LIB.ag_dsp_free(self.h)
            self.h = 0

    def __del__(self):
        try:
            self.close()
        except Exception:  # interpreter shutdown: the library may be gone
            pass


def wfm(rate, offset, deemphasis_us=50, channel_pass=110_000, channel_stop=170_000):
    return Block(LIB.ag_dsp_wfm_new(rate, offset, deemphasis_us, channel_pass, channel_stop), "WFM receiver")


def nfm(rate, offset, channel_pass=6_000, deviation=5_000, audio_cut=3_500):
    return Block(LIB.ag_dsp_nfm_new(rate, offset, channel_pass, deviation, audio_cut), "NFM receiver")


def am(rate, offset, bandwidth=10_000):
    return Block(LIB.ag_dsp_am_new(rate, offset, bandwidth), "AM receiver")


class Spectrum(Block):
    """Averaged power spectra of `size` samples each, shown as `bins` levels in dBFS."""

    def __init__(self, size, bins):
        super().__init__(LIB.ag_dsp_spectrum_new(size, bins), f"spectrum of {size} samples in {bins} bins")

    def take(self):
        """(levels, how many spectra they average, the noise floor) of what was fed since the last
        take: at least one whole block."""
        n = LIB.ag_dsp_spectrum_take(self.h)
        return self._read(n), int(LIB.ag_dsp_spectrum_averages(self.h)), float(LIB.ag_dsp_spectrum_floor(self.h))

    def peaks(self, count, min_separation, margin_db):
        """The peaks of the last take, strongest first: (bin, centre as a fraction of the rate, dB)."""
        n = LIB.ag_dsp_spectrum_peaks(self.h, count, min_separation, margin_db)
        if n == 0:
            return []
        rows = np.ctypeslib.as_array(LIB.ag_dsp_spectrum_peaks_data(self.h), shape=(n, 4))
        return [(int(b), float(at), float(db)) for b, at, db, _refined in rows]


class Channelizer(Block):
    """The channel at `offset` brought to COMPOSITE_RATE: complex64 out."""

    def __init__(self, rate, offset, channel_pass=110_000, channel_stop=170_000):
        super().__init__(LIB.ag_dsp_chan_new(rate, offset, channel_pass, channel_stop), "channelizer")

    def _read(self, n):
        if n == 0:
            return np.zeros(0, np.complex64)
        return np.ctypeslib.as_array(LIB.ag_dsp_output(self.h), shape=(2 * n,)).copy().view(np.complex64)
