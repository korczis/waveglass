import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

import dsp  # noqa: E402
from contract import ParamError  # noqa: E402
from drivers import Driver  # noqa: E402
from radio import defaults, validate_params  # noqa: E402

DEFAULTS = defaults(Driver("hackrf"))


def tone(freq_offset, rate, size, blocks=4, amplitude=1.0, noise=0.0, seed=1):
    t = np.arange(size * blocks) / rate
    x = amplitude * np.exp(2j * np.pi * freq_offset * t)
    if noise:
        rng = np.random.default_rng(seed)
        x = x + noise * (rng.standard_normal(x.shape) + 1j * rng.standard_normal(x.shape))
    return x.astype(np.complex64).reshape(blocks, size)


class SpectrumTest(unittest.TestCase):
    def test_full_scale_tone_reads_zero_dbfs_at_its_bin(self):
        rate, size = 8e6, 4096
        offset = rate / size * 600  # exactly on a bin
        db = dsp.power_spectrum_db(tone(offset, rate, size), dsp.window(size))
        peak = int(np.argmax(db))
        self.assertEqual(peak, size // 2 + 600)
        self.assertAlmostEqual(float(db[peak]), 0.0, delta=0.1)

    def test_negative_offset_lands_left_of_centre(self):
        rate, size = 2e6, 1024
        db = dsp.power_spectrum_db(tone(-rate / size * 100, rate, size), dsp.window(size))
        self.assertEqual(int(np.argmax(db)), size // 2 - 100)

    def test_decimation_keeps_the_peak(self):
        db = np.full(4096, -90.0)
        db[1234] = -10.0
        out = dsp.decimate_bins(db, 1024)
        self.assertEqual(out.shape, (1024,))
        self.assertEqual(float(out.max()), -10.0)
        self.assertEqual(int(np.argmax(out)), 1234 // 4)

    def test_decimation_passes_short_spectra_and_refuses_odd_sizes(self):
        short = np.zeros(512)
        self.assertIs(dsp.decimate_bins(short, 1024), short)
        with self.assertRaises(ValueError):
            dsp.decimate_bins(np.zeros(3000), 1024)

    def test_bin_frequencies_span_the_band(self):
        f = dsp.bin_frequencies(100e6, 8e6, 1024)
        self.assertAlmostEqual(f[0], 96e6 + 8e6 / 1024 / 2)
        self.assertAlmostEqual(f[-1], 104e6 - 8e6 / 1024 / 2)

    def test_find_peaks_reports_tones_strongest_first_and_skips_dc(self):
        rate, size = 8e6, 4096
        x = (tone(rate / size * 800, rate, size, amplitude=1.0, noise=0.001)
             + tone(-rate / size * 1200, rate, size, amplitude=0.1)
             + 0.5)  # DC spike
        db = dsp.decimate_bins(dsp.power_spectrum_db(x, dsp.window(size)))
        peaks = dsp.find_peaks(db, 100e6, rate)
        self.assertGreaterEqual(len(peaks), 2)
        self.assertAlmostEqual(peaks[0]["hz"], 100e6 + rate / size * 800, delta=rate / 1024)
        self.assertAlmostEqual(peaks[1]["hz"], 100e6 - rate / size * 1200, delta=rate / 1024)
        self.assertGreater(peaks[0]["db"], peaks[1]["db"])
        self.assertTrue(all(abs(p["bin"] - 512) > 1 for p in peaks))

    def test_find_peaks_on_flat_noise_is_empty(self):
        self.assertEqual(dsp.find_peaks(np.full(1024, -80.0), 100e6, 8e6), [])


class ParamsTest(unittest.TestCase):
    def test_defaults_are_valid(self):
        self.assertEqual(validate_params({}), DEFAULTS)

    def test_merge_and_coerce(self):
        out = validate_params({"freq": "433.92e6", "lna": 32, "amp": True}, DEFAULTS)
        self.assertEqual(out["freq"], 433_920_000)
        self.assertEqual(out["lna"], 32)
        self.assertTrue(out["amp"])
        self.assertEqual(out["rate"], DEFAULTS["rate"])

    def test_refusals(self):
        bad = [{"freq": 10}, {"freq": 7e9}, {"rate": 3e6}, {"fft": 1000}, {"lna": 5},
               {"vga": 63}, {"amp": "yes"}, {"freq": "abc"}, {"power": 1}]
        for update in bad:
            with self.subTest(update=update), self.assertRaises(ParamError):
                validate_params(update)


if __name__ == "__main__":
    unittest.main()
