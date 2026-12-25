"""The devices heard, off the simulated air: what the records' own examples say, and no device number."""
import json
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


class DevicesTest(unittest.TestCase):
    def air(self):
        dev = SimDevice()
        dev.setSampleRate(0, 0, RATE)
        dev.setFrequency(0, 0, CENTRE)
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
            self.assertNotIn(str(examples[one["protocol"]]["id"]), json.dumps(one))
            self.assertLess(abs(time.time() - one["last"]), 60)
        self.assertEqual(told["lost"], 0)
        # a retune forgets the band and not the devices; another rate starts another receiver
        d.offer(np.zeros(65_536, np.complex64), RATE, CENTRE + 100_000)
        self.assertTrue(wait(d.blocks.empty))
        self.assertEqual(len(d.heard(RATE, CENTRE)["devices"]), 2)
        d.offer(np.zeros(65_536, np.complex64), 2 * RATE, CENTRE)
        self.assertTrue(wait(lambda: d.latest["devices"] == []))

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
