"""Discovery over real UDP on the loopback, and what the table refuses."""

import json
import socket
import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

import discovery  # noqa: E402
from contract import ContractError  # noqa: E402

ABOUT = {"id": "b1", "name": "Bench", "driver": "sim", "device": "Simulated radio", "simulated": True,
         "frame": "frame/1", "tune_needs_token": False}


def wait_for(what, seconds=5):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        got = what()
        if got:
            return got
        time.sleep(0.02)
    raise AssertionError("nothing within the time")


class TableTest(unittest.TestCase):
    def setUp(self):
        self.now = 100.0
        self.table = discovery.Table(clock=lambda: self.now)

    def ids(self):
        return [e["beacon"]["id"] for e in self.table.bridges()]

    def test_a_bridge_is_where_its_datagram_came_from_and_expires(self):
        self.assertTrue(self.table.hear(discovery.beacon(ABOUT, 8073), "192.0.2.7"))
        (e,) = self.table.bridges()
        self.assertEqual((e["address"], e["beacon"]["port"], e["age"]), ("192.0.2.7", 8073, 0.0))
        self.now += 5
        self.assertTrue(self.table.hear(discovery.beacon({**ABOUT, "name": "Renamed"}, 8073), "192.0.2.7"))
        self.now += discovery.EXPIRE_S
        self.assertEqual(self.table.bridges()[0]["beacon"]["name"], "Renamed")
        self.now += 0.1
        self.assertEqual(self.table.bridges(), [])

    def test_anything_but_a_beacon_is_dropped(self):
        good = json.loads(discovery.beacon(ABOUT, 8073))
        bad = [b"", b"\xff\xfe", b"[" * 1000, b"null", b"{}", b"{" + b" " * 2000 + b"}",
               *(json.dumps({**good, **edit}).encode() for edit in (
                   {"schema": "waveglass-bridge/2"}, {"address": "192.0.2.1"}, {"host": "http://192.0.2.1"}, {"port": 22},
                   {"port": "8073"}, {"port": True}, {"id": "../x"}, {"id": ""}, {"name": "a\nb"}, {"name": "x" * 65}, {"simulated": 1}))]
        for raw in bad:
            with self.subTest(raw=raw[:60]):
                self.assertFalse(self.table.hear(raw, "192.0.2.7"))
        self.assertEqual(self.table.bridges(), [])

    def test_a_flood_does_not_fill_the_table_and_an_id_is_not_taken_over(self):
        for i in range(discovery.BRIDGES_MAX + 5):
            self.table.hear(discovery.beacon({**ABOUT, "id": f"b{i}"}, 8073), "192.0.2.7")
        self.assertEqual(self.ids(), [f"b{i}" for i in range(discovery.BRIDGES_MAX)])
        self.assertFalse(self.table.hear(discovery.beacon({**ABOUT, "id": "b3"}, 8073), "192.0.2.66"))
        self.assertTrue(self.table.hear(discovery.beacon({**ABOUT, "id": "b3"}, 8073), "192.0.2.7"))
        self.now += discovery.EXPIRE_S + 1
        self.assertTrue(self.table.hear(discovery.beacon({**ABOUT, "id": "b3"}, 8073), "192.0.2.66"))

    def test_a_beacon_no_listener_would_take_is_never_sent(self):
        for about, port, why in ((ABOUT, 80, "port must be at least 1024"), ({**ABOUT, "id": "Big ID"}, 8073, r"\.id must match")):
            with self.subTest(why=why), self.assertRaisesRegex(ContractError, why):
                discovery.beacon(about, port)
        # the longest names, in the widest characters, still fit
        wide = {**ABOUT, "name": "\U0001f4fb" * 64, "device": "\U0001f4fb" * 64}
        self.assertLessEqual(len(discovery.beacon(wide, 8073)), discovery.SIZE_MAX)
        limit, discovery.SIZE_MAX = discovery.SIZE_MAX, 100
        try:
            with self.assertRaisesRegex(ContractError, "over 100"):
                discovery.beacon(ABOUT, 8073)
        finally:
            discovery.SIZE_MAX = limit


class UdpTest(unittest.TestCase):
    def test_a_bridge_is_heard_over_udp_and_garbage_does_not_stop_the_listener(self):
        table = discovery.Table()
        listener = discovery.Listener(table, 0, "127.0.0.1")
        announcer = None
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                s.sendto(b"not a beacon", ("127.0.0.1", listener.port))
                s.sendto(b"x" * 5000, ("127.0.0.1", listener.port))
            time.sleep(0.6)  # past the listener's own timeout: it goes on listening
            announcer = discovery.Announcer(ABOUT, 8073, ("127.0.0.1", listener.port), every=0.05)
            (e,) = wait_for(table.bridges)
            self.assertEqual((e["address"], e["beacon"]["id"]), ("127.0.0.1", "b1"))
            time.sleep(0.2)
            self.assertLess(table.bridges()[0]["age"], 0.2)  # it keeps announcing
        finally:
            if announcer:
                announcer.stop()
            listener.stop()

    def test_every_web_server_of_the_machine_hears_a_radio_that_only_the_machine_reaches(self):
        first = discovery.Listener(discovery.Table(), 0)
        listeners = [first, *(discovery.Listener(discovery.Table(), first.port) for _ in range(2))]
        ((source, to),) = discovery.routes("127.0.0.1", (discovery.BROADCAST, first.port))
        announcer = discovery.Announcer(ABOUT, 8073, to, every=0.05, source=source)
        try:
            for listener in listeners:
                (e,) = wait_for(listener.table.bridges)
                self.assertEqual((e["address"], e["beacon"]["port"]), ("127.0.0.1", 8073))
        finally:
            announcer.stop()
            for listener in listeners:
                listener.stop()

    def test_a_beacon_leaves_from_where_its_bridge_answers(self):
        net, here = (discovery.BROADCAST, 8074), (discovery.HERE, 8074)
        for address, to, want in (
                ("127.0.0.1", net, [("127.0.0.1", here)]),  # nobody else could reach it
                ("127.0.0.1", ("192.0.2.9", 8074), [("127.0.0.1", here)]),
                ("127.0.0.1", ("127.0.0.1", 8074), [("127.0.0.1", here), ("127.0.0.1", ("127.0.0.1", 8074))]),
                ("0.0.0.0", net, [("127.0.0.1", here), (None, net)]),
                ("192.0.2.7", net, [("192.0.2.7", here), ("192.0.2.7", net)])):
            with self.subTest(address=address, to=to):
                self.assertEqual(discovery.routes(address, to), want)

    def test_a_machine_without_the_group_still_hears_the_network(self):
        kept, discovery.HERE = discovery.HERE, "192.0.2.1"  # no multicast group: joining it fails
        try:
            listener = discovery.Listener(discovery.Table(), 0)
        finally:
            discovery.HERE = kept
        announcer = discovery.Announcer(ABOUT, 8073, ("127.0.0.1", listener.port), every=0.05)
        try:
            self.assertEqual(wait_for(listener.table.bridges)[0]["beacon"]["id"], "b1")
        finally:
            announcer.stop()
            listener.stop()

    def test_a_network_that_is_away_is_tried_again(self):
        # no route takes a datagram to port 0
        announcer = discovery.Announcer(ABOUT, 8073, ("127.0.0.1", 0), every=0.02)
        try:
            self.assertIsInstance(wait_for(lambda: announcer.error), OSError)
            time.sleep(0.1)
            self.assertTrue(announcer.thread.is_alive())
        finally:
            announcer.stop()


if __name__ == "__main__":
    unittest.main()
