import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

from fm import AUDIO_RATE, Channel, Demod, to_pcm16  # noqa: E402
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

    def test_the_channel_width_decides_what_a_close_neighbour_leaves_in_the_channel(self):
        # a carrier just past the narrow filter's stopband and inside the wide one's passband
        rate, n = 2_000_000, 200_000
        for mode, near, narrow, wide in (("nfm", 7_000, 4_000, 16_000), ("am", 7_000, 2_000, 16_000),
                                         ("wfm", 120_000, 100_000, 260_000)):
            with self.subTest(mode=mode):
                t = np.arange(n) / rate
                levels, wanted = {}, {}
                for at, out in ((near, levels), (0, wanted)):
                    iq = (0.1 * np.exp(2j * np.pi * (300_000 + at) * t)).astype(np.complex64)
                    for w in (narrow, wide):
                        rx = Demod(rate, 300_000, mode, width=w)
                        self.assertEqual(rx.width, w)
                        rx.process(iq)
                        out[w] = rx.level_db
                self.assertGreater(levels[wide], -25)
                self.assertGreater(levels[wide], levels[narrow] + 40)
                # and the station itself passes the narrowest filter as it passes the widest
                self.assertAlmostEqual(wanted[narrow], wanted[wide], delta=1.0)

    def test_a_new_width_keeps_the_pilot_lock_the_stereo_and_rds(self):
        dev = SimDevice(seed=3)
        dev.setSampleRate(None, 0, 2e6)
        dev.setFrequency(None, 0, 99.1e6 - 300_000)
        rx = Demod(2_000_000, 300_000, "wfm", stereo=True)
        for _ in range(15):
            rx.process(dev.generate(200_000))
        before = rx.quality()
        self.assertEqual(before["rds"]["ps"].strip(), "SIM FM 3")
        rx.set_width(160_000)
        self.assertEqual(rx.width, 160_000)
        for _ in range(10):
            rx.process(dev.generate(200_000))
        after = rx.quality()
        # a rebuilt receiver would count RDS blocks from nothing and lose its name for a while
        self.assertEqual(after["rds"]["ps"].strip(), "SIM FM 3")
        self.assertGreaterEqual(after["rds"]["blocks"], before["rds"]["blocks"] + 30)
        self.assertGreater(after["pilot"], 0.05)
        self.assertGreater(after["separation"], 0.9)
        with self.assertRaises(ValueError):
            rx.set_width(50_000)
        self.assertEqual(rx.width, 160_000)
        rx.block.set_width = lambda w: False  # a receiver that refuses says so
        with self.assertRaises(ValueError):
            rx.set_width(150_000)

    def test_refuses_a_width_outside_the_modes_range(self):
        for mode, w in (("wfm", 90_000), ("wfm", 270_000), ("nfm", 3_000), ("am", 17_000)):
            with self.subTest(mode=mode, width=w), self.assertRaises(ValueError):
                Demod(2_000_000, 0, mode, width=w)
        self.assertEqual(Demod(2_000_000, 0, "nfm").width, 12_000)

    def test_the_channel_a_browser_takes_is_the_station_at_400_ks_as_16_bit_iq(self):
        dev = SimDevice(seed=5)
        dev.setSampleRate(None, 0, 2e6)
        dev.setFrequency(None, 0, 99.1e6 - 300_000)
        ch = Channel(2_000_000, 300_000)
        raw = b"".join(ch.process(dev.generate(200_000)) for _ in range(5))
        self.assertEqual(len(raw), 4 * 200_000)  # 0.5 s at 400 kS/s, I and Q 2 bytes each
        iq = (np.frombuffer(raw, "<i2").astype(np.float32) / 32768).view(np.complex64)
        audio = Demod(400_000, 0, "wfm").process(iq)
        self.assertAlmostEqual(dominant_hz(audio[10_000:], AUDIO_RATE), 880, delta=15)
        with self.assertRaises(ValueError):
            Channel(2_500_000, 0)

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
        self.assertEqual(set(on.quality()), {"snr", "cutoff", "pilot", "separation", "rds"})
        self.assertTrue(on.block.set_blend(False))
        off = Demod(2_000_000, 0, "wfm", blend=False)
        self.assertEqual(off.quality()["cutoff"], 15_000)  # not cutting while off
        self.assertEqual(Demod(2_000_000, 0, "nfm").quality(), {})
        self.assertFalse(Demod(2_000_000, 0, "am").block.set_blend(True))

    def test_stereo_pilot_and_rds_from_the_simulator(self):
        # 99.1 MHz sends a pilot and RDS, encoded by the simulator: the receiver decodes both
        dev = SimDevice(seed=3)
        dev.setSampleRate(None, 0, 2e6)
        dev.setFrequency(None, 0, 99.1e6 - 300_000)
        rx = Demod(2_000_000, 300_000, "wfm", stereo=True)
        for _ in range(30):
            a = rx.process(dev.generate(100_000))
        self.assertEqual(a.shape[1], 2)
        q = rx.quality()
        self.assertAlmostEqual(q["pilot"], 0.09, delta=0.01)
        self.assertGreater(q["separation"], 0.9)
        self.assertEqual((q["rds"]["pi"], q["rds"]["ps"], q["rds"]["pty"]), ("C0DE", "SIM FM 3", 10))
        self.assertIn("corrected", q["rds"])
        # its tone is on the left only: stereo puts it there, with the right far down
        left, right = np.sqrt(np.mean(a[len(a) // 2:] ** 2, axis=0))
        self.assertGreater(left, 0.05)
        self.assertLess(20 * np.log10(right / left), -20)
        mono = Demod(2_000_000, 300_000, "nfm", stereo=True)
        self.assertEqual(mono.process(dev.generate(100_000)).ndim, 1)  # stereo is a WFM matter
        self.assertIsNone(mono.block.rds())
        self.assertIsNone(mono.block.pilot)
        self.assertIsNone(mono.block.separation)
        self.assertFalse(mono.block.set_stereo(True))

    def test_to_frames_is_always_two_channels(self):
        from fm import to_frames
        self.assertEqual(to_frames(np.zeros(5, np.float32)).shape, (5, 2))
        self.assertEqual(to_frames(np.zeros((5, 2), np.float32)).shape, (5, 2))

    def test_pcm16_is_little_endian_int16(self):
        pcm = to_pcm16(np.array([0.0, 1.0, -1.0], np.float32))
        self.assertEqual(np.frombuffer(pcm, "<i2").tolist(), [0, 32767, -32767])


if __name__ == "__main__":
    unittest.main()
