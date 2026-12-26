"""The devices heard, off the simulated air: what the records' own examples say, and no device number."""
import sys
import time
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

from devices import RATE_MAX, Devices  # noqa: E402
from sim import SimDevice  # noqa: E402

RATE, CENTRE = 2_000_000, 434_000_000


def wait(until, seconds=60):
    end = time.monotonic() + seconds
    while not until() and time.monotonic() < end:
        time.sleep(0.01)
    return until()


def tells(number, told):
    """Whether `told` says the number somewhere: as a value, or within a text. A moment that holds its digits does not."""
    if isinstance(told, dict):
        return any(tells(number, x) for pair in told.items() for x in pair)
    if isinstance(told, list):
        return any(tells(number, x) for x in told)
    return str(number) in told if isinstance(told, str) else told == number


class DevicesTest(unittest.TestCase):
    def air(self, rate=RATE, centre=CENTRE):
        dev = SimDevice()
        dev.setSampleRate(0, 0, rate)
        dev.setFrequency(0, 0, centre)
        return dev

    def test_the_simulated_devices_are_read_off_the_air(self):
        dev, d = self.air(), Devices()
        for _ in range(40):  # 1.3 s: both send at the start
            wait(lambda: d.blocks.qsize() < 8)
            d.offer(dev.generate(65_536), RATE, CENTRE)
        self.assertTrue(wait(lambda: d.latest and len(d.latest["devices"]) == 2), d.latest)
        told = d.heard(RATE, CENTRE)
        examples = {r["id"]: r["example"]["values"] for r in d.records}
        for one in told["devices"]:
            want = {k: v for k, v in examples[one["protocol"]].items() if k != "id"}
            self.assertEqual(one["values"], want)
            self.assertFalse(tells(examples[one["protocol"]]["id"], one), one)
            self.assertLess(abs(time.time() - one["last"]), 60)
        self.assertEqual(told["lost"], 0)
        # a retune forgets the band and not the devices; another rate starts another receiver
        d.offer(np.zeros(65_536, np.complex64), RATE, CENTRE + 100_000)
        self.assertTrue(wait(d.blocks.empty))
        self.assertEqual(len(d.heard(RATE, CENTRE)["devices"]), 2)
        d.offer(np.zeros(65_536, np.complex64), 2 * RATE, CENTRE)
        self.assertTrue(wait(lambda: d.latest["devices"] == []))

    def test_a_number_told_is_found_and_a_moment_is_not_mistaken_for_it(self):
        self.assertFalse(tells(90, {"last": 1798247790.8, "trend": [{"at": 1798247790.8}], "name": "sensor"}))
        for told in ({"id": 90}, {"trend": [{"values": {"id": 90}}]}, {"name": "sensor 90"}, {"90": 1}):
            self.assertTrue(tells(90, told), told)

    def test_a_new_watch_starts_without_the_devices_of_the_one_before(self):
        d = Devices()
        d.latest = {"devices": [{"protocol": "nexus-th"}]}
        d.offer(np.zeros(65_536, np.complex64), RATE, CENTRE)
        self.assertEqual(d.heard(RATE, CENTRE)["devices"], [])

    def test_the_simulated_aircraft_are_put_together_from_their_messages(self):
        rate, centre = 8_000_000, 1_092_000_000
        dev, d = self.air(rate, centre), Devices()
        for _ in range(10):  # 0.3 s: all of them send at the start
            wait(lambda: d.blocks.qsize() < 8)
            d.offer(dev.generate(262_144), rate, centre)
        whole = lambda: d.latest and len([x for x in d.latest["devices"] if "latitude" in x["values"]]) == 3  # noqa: E731
        self.assertTrue(wait(whole), d.latest)
        example = next(r["example"]["values"] for r in d.records if r["id"] == "mode-s")
        told = {x["values"]["callsign"]: x for x in d.heard(rate, centre)["devices"]}
        self.assertEqual(told["SIM101"]["values"], {k: v for k, v in example.items() if k != "id"})
        self.assertIsNone(told["SIM101"]["snr_db"])
        self.assertFalse(tells(example["id"], told), told)

    def test_only_a_band_with_such_devices_is_listened_to(self):
        d = Devices()
        for rate, freq in ((RATE, 98_000_000), (2 * RATE_MAX, CENTRE)):
            d.offer(np.zeros(16, np.complex64), rate, freq)
            self.assertIsNone(d.heard(rate, freq))
        self.assertIsNone(d.thread)
        self.assertEqual(d.heard(RATE, CENTRE)["devices"], [])

    def test_a_block_there_is_no_time_for_is_lost_and_counted(self):
        d = Devices()
        d.thread = type("Busy", (), {"is_alive": staticmethod(lambda: True)})()
        for _ in range(d.blocks.maxsize + 2):
            d.offer(np.zeros(16, np.complex64), RATE, CENTRE)
        self.assertEqual(d.heard(RATE, CENTRE)["lost"], 2)


if __name__ == "__main__":
    unittest.main()
