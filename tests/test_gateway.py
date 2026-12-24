"""A web server without a radio, over real bridges: real processes, real sockets, simulated radio."""

import json
import os
import socket
import subprocess
import sys
import threading
import time
import unittest
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import discovery  # noqa: E402
import gateway  # noqa: E402
import mcp_server  # noqa: E402
import waveglass  # noqa: E402
from contract import Absent, Busy, ContractError, Denied, ParamError  # noqa: E402
from procs import spawn, stop  # noqa: E402
from test_discovery import ABOUT, wait_for  # noqa: E402
from test_server import call, start  # noqa: E402


def free_udp_port():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class TwoProcessesTest(unittest.TestCase):
    """Two bridges and a web server, each a process of its own; one bridge is found by UDP (unicast to
    the loopback, where a broadcast does not go), the other is configured."""

    @classmethod
    def setUpClass(cls):
        udp = str(free_udp_port())
        page = ROOT / "tests" / "fixture-page.html"
        page.write_text("<!DOCTYPE html><title>fixture</title>")
        sim = ["--role", "bridge", "--device", "driver=sim"]
        cls.procs = []
        try:
            two, cls.two = spawn(*sim, "--bridge-id", "attic", env={"WAVEGLASS_STATION": "Attic", "WAVEGLASS_TOKEN": "t0ken"})
            cls.procs.append(two)
            cls.web_proc, cls.web = spawn("--role", "web", "--discover", "--discovery-port", udp, "--bridges", cls.two,
                                          "--page", str(page), bare=True)
            cls.procs.append(cls.web_proc)
            one, cls.one = spawn(*sim, "--discover", "--discovery-addr", "127.0.0.1", "--discovery-port", udp,
                                 "--bridge-id", "garden", env={"WAVEGLASS_STATION": "Garden"})
            cls.garden = one
            cls.procs.append(one)
            wait_for(lambda: len(cls.online()) == 2, 15)
        except BaseException:
            cls.tearDownClass()
            raise

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            if p.poll() is None:
                stop(p)

    @classmethod
    def online(cls):
        return [b for b in json.loads(call(cls.web + "/api/bridges")[2])["bridges"] if b["online"]]

    def radio(self, base):
        return json.loads(call(base + "/api/status")[2])["radio"]

    def test_the_web_process_has_no_numpy(self):
        probe = subprocess.run([sys.executable, "-S", "-c", "import numpy"], capture_output=True, text=True)
        self.assertIn("No module named 'numpy'", probe.stderr)

    def test_both_bridges_are_listed_and_the_configured_one_is_the_default(self):
        doc = json.loads(call(self.web + "/api/bridges?bridge=garden")[2])
        self.assertEqual(doc["schema"], "waveglass-bridges/1")
        seen = [(b["id"], b["name"], b["source"], b["simulated"], b["tune_needs_token"], b["default"], b["chosen"]) for b in doc["bridges"]]
        self.assertEqual(seen, [("configured-1", "Attic", "config", True, True, True, False),
                                ("garden", "Garden", "beacon", True, False, False, True)])
        self.assertTrue(all(b["last_seen_s"] < 8 for b in doc["bridges"]))
        self.assertNotIn("127.0.0.1", json.dumps(doc))  # where they are stays with the server
        spec = json.loads((ROOT / "server" / "openapi.json").read_text())["components"]["schemas"]["Bridge"]
        self.assertEqual(set(doc["bridges"][0]), set(spec["required"]))

    def test_the_page_is_the_webs_and_a_bridge_has_none(self):
        self.assertIn(b"fixture", call(self.web + "/")[2])
        self.assertEqual(call(self.one + "/")[0], 404)
        self.assertEqual(json.loads(call(self.one + "/api/bridges")[2])["bridges"][0]["source"], "self")
        self.assertEqual(json.loads(call(self.web + "/openapi.json")[2]), json.loads((ROOT / "server" / "openapi.json").read_text()))

    def test_each_request_reaches_the_bridge_it_names(self):
        self.assertEqual(json.loads(call(self.web + "/api/status")[2])["station"], "Attic")
        self.assertEqual(json.loads(call(self.web + "/api/status?bridge=garden")[2])["station"], "Garden")
        code, _, body = call(self.web + "/api/tune?bridge=garden", {"freq": 99e6, "listen": 99.1e6})
        self.assertEqual((code, json.loads(body)["freq"]), (200, 99_000_000))
        self.assertEqual(json.loads(call(self.one + "/api/params")[2]), json.loads(call(self.web + "/api/params?bridge=garden")[2]))
        self.assertEqual(json.loads(call(self.web + "/api/params")[2])["freq"], 98_000_000)
        code, _, body = call(self.web + "/api/tune?bridge=garden", {"freq": 1})
        self.assertEqual((code, json.loads(body)["error"]), (400, "freq must be within 1000000..6000000000 Hz"))
        f = json.loads(call(self.web + "/api/spectrum?bridge=garden")[2])
        self.assertEqual((f["schema"], f["freq"]), ("frame/1", 99_000_000))
        self.assertEqual(call(self.web + "/readyz?bridge=garden")[0], 200)

    def test_the_token_goes_through_to_the_bridge(self):
        self.assertEqual(call(self.web + "/api/tune", {"lna": 8})[0], 401)
        code, _, body = call(self.web + "/api/tune", {"lna": 8}, {"Authorization": "Bearer t0ken"})
        self.assertEqual((code, json.loads(body)["lna"]), (200, 8))

    def test_an_unknown_bridge_cannot_be_reached(self):
        for name in ("nobody", "127.0.0.1:22", "http://192.0.2.1"):
            code, _, body = call(self.web + "/api/status?bridge=" + name)
            self.assertEqual((code, json.loads(body)["error"]), (503, f"no radio bridge {name} is known here"))

    def test_streams_come_as_they_are_made_and_end_when_the_reader_leaves(self):
        call(self.web + "/api/tune?bridge=garden", {"freq": 99e6, "listen": 99.1e6})
        for path, kind, count in (("/api/stream", "text/event-stream", "viewers"), ("/api/audio", "audio/L16; rate=48000; channels=2", "listeners"),
                                  ("/api/iq", "application/octet-stream", "iq_listeners")):
            with self.subTest(path=path):
                with urllib.request.urlopen(f"{self.web}{path}?bridge=garden", timeout=15) as res:
                    self.assertEqual(res.headers["Content-Type"], kind)
                    if path == "/api/stream":
                        stamps = []
                        while len(stamps) < 5:
                            line = res.readline()
                            if line.startswith(b"data: "):
                                stamps.append(time.time() - json.loads(line[6:])["t"])
                        self.assertLess(min(stamps), 0.5)  # a buffered stream would be late
                    else:
                        self.assertGreater(len(res.read(20_000)), 0)
                    self.assertGreaterEqual(self.radio(self.one)[count], 1)
                wait_for(lambda: self.radio(self.one)[count] == 0, 10)

    def test_an_agent_asks_the_bridge_it_was_given(self):
        kept = os.environ.get("WAVEGLASS_BRIDGE")
        os.environ["WAVEGLASS_BRIDGE"] = "garden"
        try:
            api = mcp_server.Api(self.web)
            self.assertEqual(mcp_server.call_tool(api, "status", {})["station"], "Garden")
            self.assertEqual([b["chosen"] for b in mcp_server.call_tool(api, "bridges", {})["bridges"]], [False, True])
            os.environ["WAVEGLASS_BRIDGE"] = "gone"
            with self.assertRaisesRegex(mcp_server.ToolError, "no radio bridge gone is known here"):
                mcp_server.call_tool(mcp_server.Api(self.web), "status", {})
        finally:
            if kept is None:
                del os.environ["WAVEGLASS_BRIDGE"]

    def test_zz_a_bridge_that_vanishes_is_said(self):
        """The last test: it stops the bridge."""
        with urllib.request.urlopen(self.web + "/api/stream?bridge=garden", timeout=15) as res:
            res.readline()
            stop(self.garden)
            while res.readline():  # what was on its way, then the end: the browser asks again
                pass
        code, _, body = call(self.web + "/api/status?bridge=garden")
        self.assertEqual((code, json.loads(body)["error"]), (503, "the radio bridge Garden does not answer"))
        # a stream says it in a frame, which the page shows, and a browser keeps asking for
        code, headers, body = call(self.web + "/api/stream?bridge=garden")
        self.assertEqual((code, headers["Content-Type"]), (200, "text/event-stream"))
        self.assertEqual(json.loads(body[6:]), {"schema": "frame/1", "error": "the radio bridge Garden does not answer"})
        self.assertEqual(call(self.web + "/api/audio?bridge=garden")[0], 503)
        wait_for(lambda: [b["id"] for b in self.online()] == ["configured-1"], 12)
        self.assertEqual(json.loads(call(self.web + "/api/status?bridge=garden")[2])["error"], "no radio bridge garden is known here")


def canned(*answers):
    """A server that gives each connection the next raw answer, then closes it."""
    s = socket.create_server(("127.0.0.1", 0))
    base = f"http://127.0.0.1:{s.getsockname()[1]}"

    def run():
        for a in answers:
            conn, _ = s.accept()
            conn.recv(4096)
            conn.sendall(a)
            conn.shutdown(socket.SHUT_WR)
            while conn.recv(4096):  # closing on what is still unread would reset the answer
                pass
            conn.close()
        s.close()
    threading.Thread(target=run, daemon=True).start()
    return base


def answer(body, code=200, ctype="application/json"):
    return f"HTTP/1.1 {code} X\r\nContent-Type: {ctype}\r\nConnection: close\r\n\r\n".encode() + (
        body if isinstance(body, bytes) else json.dumps(body).encode())


class BridgeTest(unittest.TestCase):
    """What a bridge may answer besides the truth."""

    def test_refusals_are_the_radios_own(self):
        b = gateway.Bridge(canned(answer({"error": "bad", "message": "x"}, 400), answer({"error": "key"}, 401), answer({"error": "slow"}, 429),
                                  answer({"error": "gone", "radio": {}}, 503), answer({}, 500)), "Bench")
        for kind, text in ((ParamError, "bad"), (Denied, "key"), (Busy, "slow"), (Absent, "gone"), (Absent, "Bench does not answer")):
            with self.subTest(kind=kind), self.assertRaisesRegex(kind, text):
                b.tune({})

    def test_what_is_no_answer_is_a_silent_bridge(self):
        big = b"[" + b" " * gateway.ANSWER_MAX + b"]"
        b = gateway.Bridge(canned(b"garbage\r\n\r\n", answer(b"<html>"), answer([1]), answer(big), answer({}, 302), answer({}, 500)), "Bench")
        for _ in range(5):
            with self.assertRaisesRegex(Absent, "the radio bridge Bench does not answer"):
                b.status()
        with self.assertRaises(Absent):
            b.stream("audio")

    def test_a_radio_that_is_not_ready_says_why(self):
        self.assertEqual(gateway.Bridge(canned(answer({"ok": False, "streaming": False}, 503)), "x").ready(), (False, {"ok": False, "streaming": False}))

    def test_a_stream_passes_keepalives_and_drops_a_frame_cut_short(self):
        b = gateway.Bridge(canned(answer(b': keepalive\n\nevent: x\ndata: {"a": 1}\n\ndata: {"a"', ctype="text/event-stream")), "x")
        self.assertEqual(list(b.stream("frames")), [None, '{"a": 1}'])

    def test_a_stream_that_falls_silent_ends(self):
        s = socket.create_server(("127.0.0.1", 0))
        kept, gateway.READ_S = gateway.READ_S, 0.2
        held = []

        def run():
            conn, _ = s.accept()
            conn.recv(4096)
            conn.sendall(answer(b"abcd", ctype="application/octet-stream"))
            held.append(conn)
        threading.Thread(target=run, daemon=True).start()
        try:
            items = gateway.Bridge(f"http://127.0.0.1:{s.getsockname()[1]}", "x")._ask("/api/iq", wait=0.2)
            items.items = items.blocks()
            self.assertEqual(b"".join(items), b"abcd")
            items.close()
        finally:
            gateway.READ_S = kept
            s.close()
            held[0].close()

    def test_only_an_address_is_a_bridge(self):
        for base in ("ftp://radio.example", "radio.example:8073", "http://radio.example/other", "http://u@radio.example", "http://"):
            with self.subTest(base=base), self.assertRaisesRegex(ContractError, "a bridge is http://host:port"):
                gateway.Bridge(base, "x")
        self.assertTrue(gateway.Bridge("https://radio.example:8443/", "x").secure)


class GatewayTest(unittest.TestCase):
    def gateway(self, *configured, table=None):
        g = gateway.Gateway(configured, table or discovery.Table())
        self.addCleanup(g.stop)
        return g

    def test_no_bridge_yet(self):
        with self.assertRaisesRegex(Absent, "no radio bridge is known yet"):
            self.gateway().find("")
        self.assertEqual(self.gateway().bridges(), [])

    def test_a_bridge_configured_and_heard_is_one(self):
        server, radio, base = start()
        self.addCleanup(server.shutdown)
        table = discovery.Table()
        table.hear(discovery.beacon(radio.about(), 8073), "127.0.0.1")
        table.hear(discovery.beacon({**ABOUT, "frame": "frame/2", "name": "Newer"}, 8073), "127.0.0.1")
        silent = canned()
        g = self.gateway(silent, base, table=table)
        wait_for(lambda: g.configured[1].online)
        self.assertEqual([(b["id"], b["name"], b["online"], b["last_seen_s"] is None) for b in g.bridges()],
                         [("configured-2", "Simulated radio (sim/stations.json)", True, False), ("b1", "Newer", True, False),
                          ("configured-1", "bridge 1", False, True)])
        self.assertIs(g.find(""), g.configured[1].port)
        with self.assertRaisesRegex(Absent, "the radio bridge Newer sends frame/2, and this server reads frame/1"):
            g.find("b1")

    def test_a_server_that_is_no_bridge_stays_offline(self):
        self_of = {**ABOUT, "source": "self"}
        for doc in ({}, {"bridges": [self_of, self_of]}, {"bridges": [5]}, {"bridges": [{**self_of, "name": "a\nb"}]}):
            with self.subTest(doc=doc):
                c = gateway.Configured(canned(answer(doc)), 1)
                c.ask()
                self.assertFalse(c.online)

    def test_a_configured_bridge_is_asked_again_and_again(self):
        kept, gateway.ASK_S = gateway.ASK_S, 0.02
        try:
            g = self.gateway(canned(answer({}), answer({"bridges": [ABOUT]})))
            wait_for(lambda: g.configured[0].at)
        finally:
            gateway.ASK_S = kept


class SettingsTest(unittest.TestCase):
    def run_main(self, *argv):
        kept, sys.argv = sys.argv, ["waveglass.py", *argv]
        try:
            waveglass.main()
        finally:
            sys.argv = kept

    def test_settings_that_cannot_work_are_refused_in_one_line(self):
        for argv, why in ((["--device", "driver=limesdr"], "no radio limesdr: drivers/ has hackrf, rtlsdr, sim"),
                          (["--role", "web", "--bridges", "radio.example"], "a bridge is http://host:port"),
                          (["--device", "driver=sim", "--port", "0", "--discover", "--bridge-id", "Not One"], "the beacon.id must match")):
            with self.subTest(argv=argv), self.assertRaisesRegex(SystemExit, why):
                self.run_main(*argv)

    def test_a_web_server_needs_radios_and_a_role_is_one_of_three(self):
        kept, sys.stderr = sys.stderr, open(os.devnull, "w")
        os.environ["WAVEGLASS_ROLE"] = "relay"
        try:
            for argv in ([], ["--role", "web"]):
                with self.assertRaises(SystemExit):
                    waveglass.settings(argv)
        finally:
            sys.stderr.close()
            sys.stderr = kept
            del os.environ["WAVEGLASS_ROLE"]

    def test_one_process_does_it_all_on_every_address_it_is_given(self):
        proc, first = spawn("--device", "driver=sim", "--addr", "127.0.0.1,localhost")
        try:
            second = proc.stdout.readline().split()[2].replace("localhost", "127.0.0.1")
            for base in (first, second):
                self.assertEqual(json.loads(call(base + "/api/status")[2])["driver"]["id"], "sim")
            (b,) = json.loads(call(first + "/api/bridges")[2])["bridges"]
            self.assertEqual((b["source"], b["online"], b["default"], b["chosen"]), ("self", True, True, True))
            self.assertEqual(call(first + "/api/params?bridge=" + b["id"])[0], 200)
            self.assertEqual(call(first + "/api/params?bridge=other")[0], 503)
        finally:
            stop(proc)


if __name__ == "__main__":
    unittest.main()
