import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

import agdsp  # noqa: E402


class AgdspTest(unittest.TestCase):
    def test_channelizer_brings_the_channel_to_400_ks(self):
        rate, n = 2_000_000, 200_000
        t = np.arange(n) / rate
        iq = np.exp(2j * np.pi * (300_000 + 1_000) * t).astype(np.complex64)
        ch = agdsp.Channelizer(rate, 300_000)
        out = ch.process(iq)
        self.assertEqual(out.dtype, np.complex64)
        self.assertEqual(len(out), n // 5)
        settled = out[2_000:]
        # the carrier 1 kHz above the channel turns at 1 kHz, at unit level
        turn = np.angle(settled[1:] * np.conj(settled[:-1])).mean() * agdsp.COMPOSITE_RATE / (2 * np.pi)
        self.assertAlmostEqual(turn, 1_000, delta=1)
        self.assertAlmostEqual(float(np.abs(settled).mean()), 1.0, delta=0.01)
        self.assertEqual(len(ch.process(np.zeros(0, np.complex64))), 0)

    def test_refusals_raise(self):
        with self.assertRaises(ValueError):
            agdsp.Channelizer(2_500_000, 0)
        with self.assertRaises(ValueError):
            agdsp.am(2_000_000, 0, bandwidth=1)

    def test_a_missing_library_is_named(self):
        import os
        old = os.environ.get("WAVEGLASS_AGDSP")
        os.environ["WAVEGLASS_AGDSP"] = "/nonexistent/libagdsp.so"
        try:
            self.assertEqual(str(agdsp._find()), "/nonexistent/libagdsp.so")
            with self.assertRaises(OSError):
                agdsp._load(agdsp._find())
        finally:
            if old is None:
                del os.environ["WAVEGLASS_AGDSP"]
            else:
                os.environ["WAVEGLASS_AGDSP"] = old


if __name__ == "__main__":
    unittest.main()
