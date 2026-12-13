import sys
import time
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

import dsp  # noqa: E402
import sim  # noqa: E402


def tuned(rate=8e6, freq=98e6, **gain):
    dev = sim.SimDevice()
    dev.setSampleRate(None, 0, rate)
    dev.setFrequency(None, 0, freq)
    for k, v in gain.items():
        dev.setGain(None, 0, k, v)
    return dev


class SimTest(unittest.TestCase):
    def test_period_is_the_common_repeat_of_offsets_and_tones(self):
        # 106 MHz: 103.9 MHz only (offset a multiple of 100 kHz, tone 1200 Hz)
        self.assertEqual(tuned(freq=106e6)._period(), 8_000_000 // 400)
        # around 98 MHz a station sends a pilot and RDS, which fit no short period
        self.assertEqual(tuned()._period(), sim.PERIOD_CAP)

    def test_rds_is_encoded_as_the_standard_says(self):
        # a block's check word plus its offset: the remainder of the whole block is the offset
        for data in (0, 0x1234, 0xFFFF):
            for offset in sim.RDS_OFFSETS:
                word = data << 10
                self.assertEqual(sim.rds_check(word | (sim.rds_check(word) ^ offset)), offset)
        cfg = {"pi": "C0DE", "pty": 10, "ps": "SIM FM 3", "rt": "RDS by algoglyph"}
        groups = sim.rds_groups(cfg)
        # the name every other group, the text (17 bytes with its CR: 5 segments) between them
        self.assertEqual(len(groups), 10)
        self.assertEqual([g[1] & 3 for g in groups[0::2]], [0, 1, 2, 3, 0])
        self.assertEqual([g[1] >> 12 for g in groups[1::2]], [2] * 5)
        self.assertEqual(groups[0][3], ord("S") << 8 | ord("I"))
        self.assertEqual(len(sim.rds_bits(cfg)), 10 * 104)
        self.assertEqual(len(sim.rds_groups({"pi": "1", "ps": "X"})), 8)  # no text: the name alone

    def test_the_multiplex_carries_the_pilot(self):
        t = np.arange(400_000) / 400_000
        m = sim.multiplex_extra({"pilot": True}, t)
        spec = np.abs(np.fft.rfft(m))
        self.assertAlmostEqual(np.argmax(spec) * 400_000 / len(m), 19_000, delta=2)
        self.assertAlmostEqual(float(np.max(np.abs(m))), sim.PILOT_LEVEL, places=3)

    def test_period_is_capped(self):
        dev = tuned(freq=98_000_001)  # 1 Hz offsets: a one-second period, over the cap at 20 MS/s
        dev.setSampleRate(None, 0, 20e6)
        self.assertEqual(dev._period(), sim.PERIOD_CAP)

    def test_stations_appear_where_they_are_declared(self):
        dev = tuned()
        x = dev.generate(4096 * 8)
        db = dsp.decimate_bins(dsp.power_spectrum_db(x.reshape(-1, 4096), dsp.window(4096)))
        peaks = [p["hz"] / 1e6 for p in dsp.find_peaks(db, 98e6, 8e6, count=10)]
        for mhz in (96.3, 97.7, 99.1, 101.5):
            self.assertTrue(any(abs(p - mhz) < 0.1 for p in peaks), f"{mhz} MHz in {peaks}")

    def test_seeded_and_block_size_independent(self):
        a = tuned().generate(50_000)
        b = tuned()
        b2 = np.concatenate([b.generate(12_345), b.generate(50_000 - 12_345)])
        np.testing.assert_array_equal(a, b2)

    def test_gain_scales_the_stations(self):
        lo = np.abs(tuned(LNA=0, VGA=0).generate(100_000)).max()
        hi = np.abs(tuned(LNA=40, VGA=20).generate(100_000)).max()
        self.assertGreater(hi, lo * 5)

    def test_quantised_like_an_int8_adc(self):
        x = tuned(LNA=40, VGA=62, AMP=14).generate(100_000)
        self.assertLessEqual(float(np.abs(x.real).max()), 1.0)
        np.testing.assert_allclose(np.round(x.real * 127), x.real * 127, atol=1e-4)

    def test_retune_rebuilds_the_table_and_reuses_it(self):
        dev = tuned()
        t1 = dev._table()
        self.assertIs(dev._table(), t1)
        dev.setFrequency(None, 0, 433.92e6)
        self.assertIsNot(dev._table(), t1)

    def test_retune_to_a_shorter_period_keeps_streaming(self):
        dev = tuned()  # 98 MHz: period 400 000 samples
        dev.generate(350_000)
        dev.setFrequency(None, 0, 445_756_000)  # PMR only: a much shorter period
        self.assertLess(dev._period(), 350_000)
        self.assertEqual(len(dev.generate(32_768)), 32_768)

    def test_soapy_surface(self):
        dev = tuned()
        st = dev.setupStream(sim.SOAPY_SDR_RX, sim.SOAPY_SDR_CF32)
        dev.activateStream(st)
        self.assertTrue(dev.active)
        buf = np.empty(1000, np.complex64)
        self.assertEqual(dev.readStream(st, [buf], 1000).ret, 1000)
        self.assertEqual(dev.getSampleRate(None, 0), 8e6)
        self.assertEqual(dev.getFrequency(None, 0), 98e6)
        dev.setBandwidth(None, 0, 6e6)
        dev.deactivateStream(st)
        dev.closeStream(st)
        self.assertFalse(dev.active)

    def test_faster_than_real_time_at_8_msps(self):
        dev = tuned()
        dev.generate(1000)
        t = time.perf_counter()
        dev.generate(2_000_000)
        self.assertLess(time.perf_counter() - t, 0.25 * 2, "2 MS (0.25 s of signal at 8 MS/s) must generate in under 0.5 s")

    def test_a_paced_device_delivers_at_the_sample_rate(self):
        dev = sim.SimDevice(paced=True)
        dev.setSampleRate(None, 0, 2e6)
        st = dev.setupStream(sim.SOAPY_SDR_RX, sim.SOAPY_SDR_CF32)
        dev.activateStream(st)
        buf = np.empty(100_000, np.complex64)
        t = time.monotonic()
        for _ in range(6):  # 600 000 samples = 0.3 s at 2 MS/s
            dev.readStream(st, [buf], len(buf))
        self.assertGreater(time.monotonic() - t, 0.25)
        dev._clock[0] -= 5  # a stall of more than a second restarts the clock, no catch-up burst
        t = time.monotonic()
        dev.readStream(st, [buf], len(buf))
        self.assertLess(time.monotonic() - t, 0.2)


if __name__ == "__main__":
    unittest.main()
