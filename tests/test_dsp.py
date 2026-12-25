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


def reference(blocks, bins=dsp.DISPLAY_BINS):
    """The averaged spectrum in dBFS, reckoned with NumPy: what algoglyph's analyser has to say too."""
    size = blocks.shape[1]
    n = 2 * np.pi * np.arange(size) / (size - 1)
    w = 0.35875 - 0.48829 * np.cos(n) + 0.14128 * np.cos(2 * n) - 0.01168 * np.cos(3 * n)
    power = np.mean(np.abs(np.fft.fft(blocks * (w / w.sum()), axis=1)) ** 2, axis=0)
    return (10 * np.log10(np.fft.fftshift(power) + 1e-20)).reshape(bins, -1).max(axis=1)


def look(x, center=100e6, rate=8e6, size=4096, dc_spike=True):
    return dsp.Analyzer(size, dc_spike).look(np.asarray(x, np.complex64).reshape(-1), center, rate)


class SpectrumTest(unittest.TestCase):
    def test_a_full_scale_tone_reads_zero_dbfs_at_its_bin(self):
        rate = 8e6
        for at in (600, -400):  # transform bins from the centre, right and left of it
            seen = look(tone(rate / 4096 * at, rate, 4096))
            self.assertEqual(int(np.argmax(seen["db"])), 512 + at // 4)
            self.assertAlmostEqual(max(seen["db"]), 0.0, delta=0.1)
            self.assertEqual((len(seen["db"]), seen["averages"]), (1024, 4))

    def test_it_says_what_numpy_says_at_every_size_the_page_offers(self):
        for size in (1024, 2048, 4096, 8192, 16384):
            x = tone(1.23e6, 8e6, size, amplitude=0.3, noise=0.01) + 0.05
            seen, want = look(x, size=size), reference(x)
            # rounded to 0.1 dB by the frame; the levels are single precision
            self.assertLess(float(np.max(np.abs(np.array(seen["db"]) - want))), 0.06, size)
            self.assertAlmostEqual(seen["floor"], float(np.median(want)), delta=0.1)

    def test_samples_after_the_last_whole_block_are_left_out(self):
        x = tone(1e6, 8e6, 4096).reshape(-1)
        a = dsp.Analyzer(4096)
        first = a.look(x[:9000], 100e6, 8e6)
        self.assertEqual(first["averages"], 2)
        self.assertEqual(a.look(x, 100e6, 8e6), look(x), "nothing of the last look is left in the next")

    def test_peaks_are_strongest_first_and_the_radios_own_spike_is_none(self):
        rate, size = 8e6, 4096
        x = (tone(rate / size * 800, rate, size, noise=0.001) + tone(-rate / size * 1200, rate, size, amplitude=0.1)
             + 0.5)  # the spike
        peaks = look(x)["peaks"]
        self.assertEqual([p["bin"] for p in peaks[:2]], [712, 212])
        self.assertAlmostEqual(peaks[0]["hz"], 100e6 + rate / size * 800, delta=rate / 1024)
        self.assertAlmostEqual(peaks[0]["hz"], 96e6 + rate / 1024 * 712.5)  # the middle of its bin
        self.assertGreater(peaks[0]["db"], peaks[1]["db"])
        self.assertTrue(all(abs(p["bin"] - 512) > 1 for p in peaks))

    def test_a_radio_without_a_spike_shows_a_carrier_at_the_centre(self):
        rate, size = 8e6, 4096
        near = tone(rate / size * 16, rate, size, amplitude=0.1)  # 4 bins away: too near a stronger one
        x = 0.5 + near + tone(rate / size * 800, rate, size, noise=0.001)
        self.assertEqual([p["bin"] for p in look(x, dc_spike=False)["peaks"][:2]], [712, 512])
        self.assertEqual([p["bin"] for p in look(x)["peaks"][:2]], [712, 516])
        quiet = tone(rate / size * 16, rate, size, noise=0.001)  # the neighbour is the stronger one
        self.assertEqual(look(quiet, dc_spike=False)["peaks"][0]["bin"], 516)
        self.assertNotIn(512, [p["bin"] for p in look(quiet, dc_spike=False)["peaks"]])

    def test_flat_noise_has_no_peak_and_a_full_band_more_than_five(self):
        rng = np.random.default_rng(3)
        noise = 1e-3 * (rng.standard_normal(4096 * 64) + 1j * rng.standard_normal(4096 * 64))
        self.assertEqual(look(noise)["peaks"], [])
        band = noise + sum(0.05 * tone(8e6 / 1024 * k, 8e6, 4096, 64).reshape(-1) for k in range(-460, 500, 80))
        self.assertEqual(len(look(band)["peaks"]), 12)

    def test_a_size_the_analyser_cannot_take_is_refused(self):
        with self.assertRaisesRegex(ValueError, "spectrum of 3000 samples"):
            dsp.Analyzer(3000)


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
