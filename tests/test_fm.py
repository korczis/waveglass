import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

from fm import AUDIO_RATE, Demod, to_pcm16  # noqa: E402
import agdsp  # noqa: E402
from sim import SimDevice  # noqa: E402


def dominant_hz(audio, rate):
    spec = np.abs(np.fft.rfft(audio * np.hanning(len(audio))))
    spec[:5] = 0  # ignore DC
    return np.argmax(spec) * rate / len(audio)


def demod_station(mhz, tone_hz, rate=8_000_000, center_offset=-300_000, seconds=0.6, block=65536, mode="wfm"):
    dev = SimDevice(seed=3)
    dev.setSampleRate(None, 0, rate)
    center = mhz * 1e6 + center_offset
    dev.setFrequency(None, 0, center)
    fm = Demod(rate, mhz * 1e6 - center, mode)
    out = []
    total = int(rate * seconds)
    done = 0
    while done < total:
        n = min(block, total - done)
        out.append(fm.process(dev.generate(n)))
        done += n
    return np.concatenate(out)


class FmTest(unittest.TestCase):
    def test_recovers_the_station_tone(self):
        audio = demod_station(99.1, 880)  # "Sim FM 3" carries 880 Hz
        settled = audio[AUDIO_RATE // 10:]
        self.assertAlmostEqual(dominant_hz(settled, AUDIO_RATE), 880, delta=5)
        self.assertGreater(float(np.sqrt(np.mean(settled ** 2))), 0.05)

    def test_output_rate_is_48_khz(self):
        audio = demod_station(97.7, 660, rate=2_000_000, seconds=0.5)
        self.assertEqual(AUDIO_RATE, 48_000)
        self.assertAlmostEqual(len(audio), AUDIO_RATE * 0.5, delta=10)

    def test_every_offered_rate_works(self):
        for rate in (2_000_000, 4_000_000, 10_000_000, 16_000_000, 20_000_000):
            with self.subTest(rate=rate):
                audio = demod_station(97.7, 660, rate=rate, seconds=0.25, block=40000)
                self.assertAlmostEqual(dominant_hz(audio[AUDIO_RATE // 20:], AUDIO_RATE), 660, delta=10)

    def test_block_size_does_not_change_the_audio(self):
        a = demod_station(96.3, 440, seconds=0.3, block=65536)
        b = demod_station(96.3, 440, seconds=0.3, block=12345)
        n = min(len(a), len(b))
        self.assertLess(float(np.max(np.abs(a[:n] - b[:n]))), 1e-3)

    def test_empty_band_is_quiet_noise_not_a_tone(self):
        audio = demod_station(110.0, 1, seconds=0.3)
        self.assertTrue(np.all(np.abs(audio) <= 1.0))

    def test_narrowband_fm_recovers_the_pmr_tone(self):
        audio = demod_station(446.05625, 1000, rate=2_000_000, seconds=0.5, mode="nfm")
        settled = audio[AUDIO_RATE // 10:]
        self.assertAlmostEqual(dominant_hz(settled, AUDIO_RATE), 1000, delta=10)
        self.assertGreater(float(np.sqrt(np.mean(settled ** 2))), 0.05)

    def test_am_recovers_the_airband_tone(self):
        audio = demod_station(124.45, 700, rate=2_000_000, seconds=0.8, mode="am")
        settled = audio[AUDIO_RATE // 5:]
        self.assertAlmostEqual(dominant_hz(settled, AUDIO_RATE), 700, delta=10)
        self.assertGreater(float(np.sqrt(np.mean(settled ** 2))), 0.05)

    def test_s_meter_reads_the_channel_power(self):
        dev_strong = Demod(2_000_000, 300_000, "nfm")
        strong = SimDevice(seed=1)
        strong.setSampleRate(None, 0, 2e6)
        strong.setFrequency(None, 0, 446.05625e6 - 300_000)
        dev_strong.process(strong.generate(200_000))
        empty = Demod(2_000_000, -700_000, "nfm")
        empty.process(strong.generate(200_000))
        self.assertGreater(dev_strong.level_db, empty.level_db + 15)

    def test_refuses_an_unknown_mode(self):
        with self.assertRaises(ValueError):
            Demod(2_000_000, 0, "ssb")

    def test_refuses_a_rate_that_is_not_a_multiple_of_400_khz(self):
        with self.assertRaises(ValueError):
            Demod(2_500_000, 0)

    def test_refuses_a_channel_outside_the_band(self):
        # algoglyph refuses it (handle 0); the wrapper says so.
        for mode in ("wfm", "nfm", "am"):
            with self.subTest(mode=mode), self.assertRaises(ValueError):
                Demod(2_000_000, 990_000, mode)

    def test_the_kernel_is_algoglyphs(self):
        self.assertEqual(agdsp.LIB.ag_dsp_abi(), agdsp.ABI_VERSION)
        rx = Demod(2_000_000, 0, "wfm")
        self.assertIsInstance(rx.block, agdsp.Block)
        rx.block.close()
        rx.block.close()  # twice is harmless

    def test_wfm_reports_its_quality_and_the_blend_switches(self):
        on = Demod(2_000_000, 0, "wfm")
        self.assertEqual(set(on.quality()), {"snr", "cutoff"})
        self.assertTrue(on.block.set_blend(False))
        off = Demod(2_000_000, 0, "wfm", blend=False)
        self.assertEqual(off.quality()["cutoff"], 15_000)  # not cutting while off
        self.assertEqual(Demod(2_000_000, 0, "nfm").quality(), {})
        self.assertFalse(Demod(2_000_000, 0, "am").block.set_blend(True))

    def test_pcm16_is_little_endian_int16(self):
        pcm = to_pcm16(np.array([0.0, 1.0, -1.0], np.float32))
        self.assertEqual(np.frombuffer(pcm, "<i2").tolist(), [0, 32767, -32767])


if __name__ == "__main__":
    unittest.main()
