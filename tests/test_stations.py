"""The stations heard: names from RDS, and the scout that reads the stations nobody listens to."""

import sys
import threading
import time
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

import dsp  # noqa: E402
import stations  # noqa: E402
from sim import SimDevice  # noqa: E402
from stations import Scout, Stations, candidates, named  # noqa: E402

HZ = 99_100_000


def rds(ps="SIM FM 3", pi="C0DE", rt="", pty=10):
    return {"pi": pi, "ps": ps, "rt": rt, "pty": pty}


class StationsTest(unittest.TestCase):
    def test_a_name_counts_once_it_has_stood(self):
        s = Stations()
        self.assertFalse(s.hear(HZ, None, 0))
        self.assertFalse(s.hear(HZ, {"pi": None, "ps": "X"}, 0))
        self.assertIsNone(s.at(HZ))
        self.assertFalse(s.hear(HZ, rds(rt=" Hello "), 100.0))
        self.assertIsNone(s.at(HZ)["name"])
        self.assertFalse(s.hear(HZ, rds(), 100.4))
        self.assertTrue(s.hear(HZ, rds(), 100.8))
        self.assertEqual(s.at(HZ), {"hz": HZ, "pi": "C0DE", "name": "SIM FM 3", "pty": 10, "rt": "Hello", "at": 100.8})
        self.assertEqual([x["hz"] for x in s.within(98e6, 100e6)], [HZ])
        self.assertEqual(s.within(100e6, 101e6), [])

    def test_a_station_that_scrolls_its_name_keeps_the_one_it_shows_most(self):
        s, t = Stations(), 0.0
        for ps, readings in (("BEAT", 12), ("93,8 MHz", 6), ("BEAT", 6), *((f"text {i}", 1) for i in range(12))):
            for _ in range(readings):
                t += 0.2
                s.hear(HZ, rds(ps), t)
        self.assertEqual(s.at(HZ)["name"], "BEAT")
        self.assertLessEqual(len(s.heard[HZ]["names"]), stations.NAMES_KEPT)

    def test_another_programme_on_the_frequency_starts_again(self):
        s = Stations()
        for t in (0, 0.5, 1.0):
            s.hear(HZ, rds(), t)
        s.hear(HZ, rds("OTHER", "1234"), 1.5)
        self.assertEqual((s.at(HZ)["pi"], s.at(HZ)["name"]), ("1234", None))

    def test_peaks_take_the_names_of_their_stations(self):
        peaks = [{"hz": 99_104_000.0, "db": -20}, {"hz": 97.7e6, "db": -30}]
        heard = [{"hz": HZ, "name": "SIM FM 3"}, {"hz": 97_700_000, "name": None}]
        self.assertEqual([p["name"] for p in named(peaks, heard)], ["SIM FM 3", None])


class ScoutTest(unittest.TestCase):
    PEAKS = [{"hz": 97_703_906.0, "db": -26}, {"hz": 99_099_000.0, "db": -22}, {"hz": 99_210_000.0, "db": -30},
             {"hz": 96.3e6, "db": -52}, {"hz": 124.4e6, "db": -20}]

    def test_candidates_are_strong_broadcast_channels_without_sidebands(self):
        self.assertEqual(candidates(self.PEAKS, -66), [99_100_000, 97_700_000])

    def test_a_new_station_comes_first_and_one_left_waits(self):
        scout = Scout(Stations())
        pick = lambda now, listening=0, rate=8_000_000: scout.choose(self.PEAKS, -66, rate, 98_000_000, listening, now)  # noqa: E731
        self.assertEqual(pick(1000), 99_100_000)
        self.assertEqual(pick(1000, listening=99_100_000), 97_700_000)
        self.assertIsNone(pick(1000, rate=20_000_000), "a rate its receiver would cost too much at")
        scout.tried = {99_100_000: 1000, 97_700_000: 990}
        self.assertIsNone(pick(1010))
        self.assertEqual(pick(1031), 97_700_000)
        for t in (0, 0.5, 1.0):
            scout.stations.hear(97_700_000, rds(), t)
        self.assertEqual(pick(1031), 99_100_000, "a station it has named waits longer")

    def test_it_names_a_station_nobody_listens_to(self):
        rate, freq = 2_000_000, 98_500_000
        dev = SimDevice()
        dev.setSampleRate(0, 0, rate)
        dev.setFrequency(0, 0, freq)
        dev.active = True
        scout = Scout(Stations())
        frame = {"rate": rate, "freq": freq, "floor": -66.0, "peaks": [{"hz": 99.1e6, "db": -22}]}
        deadline = time.time() + 30
        while time.time() < deadline and not scout.tried:
            scout.look(frame, 0)
            block = dev.generate(32768)
            while scout.blocks.full() and time.time() < deadline:
                time.sleep(0.002)
            scout.offer(block, rate, freq)
        got = scout.stations.at(HZ)
        self.assertEqual((got["name"], got["pi"], got["rt"]), ("SIM FM 3", "C0DE", "RDS by algoglyph"))
        self.assertIsNone(scout.target)
        scout.look(frame, 0)
        self.assertIsNone(scout.target, "just read: it waits")

    def test_it_never_holds_the_radio_and_drops_what_is_stale(self):
        scout = Scout(Stations())
        scout.offer(np.zeros(8), 2_000_000, 98_500_000)
        self.assertTrue(scout.blocks.empty(), "no target, nothing taken")
        scout.target = (2_000_000, 98_500_000, HZ)
        for _ in range(10):
            scout.offer(np.zeros(8), 2_000_000, 98_500_000)
        self.assertEqual((scout.blocks.qsize(), scout.lost), (8, 2))
        scout.target = None
        get, scout.blocks.get = scout.blocks.get, lambda timeout: get(timeout=0.01)  # its wait, shortened
        t = threading.Thread(target=scout._run)
        t.start()
        t.join(5)
        self.assertFalse(t.is_alive())
        self.assertTrue(scout.blocks.empty())

    def test_a_station_without_rds_is_left_after_the_dwell(self):
        scout, rate = Scout(Stations()), 2_000_000
        kept, stations.DWELL_S = stations.DWELL_S, 0.05
        try:
            scout.look({"rate": rate, "freq": 97_000_000, "floor": -66.0, "peaks": [{"hz": 97.7e6, "db": -22}]}, 0)
            deadline = time.time() + 10
            while time.time() < deadline and not scout.tried:
                scout.offer(np.zeros(32768, np.complex64), rate, 97_000_000)
                time.sleep(0.01)
            self.assertEqual(list(scout.tried), [97_700_000])
            self.assertIsNone(scout.stations.at(97_700_000))
        finally:
            stations.DWELL_S = kept


class PeaksTest(unittest.TestCase):
    def test_a_full_band_shows_more_than_five_stations(self):
        db = np.full(1024, -66.0)
        db[40:1000:80] = -30.0
        self.assertEqual(len(dsp.find_peaks(db, 98e6, 8e6)), 12)


if __name__ == "__main__":
    unittest.main()
