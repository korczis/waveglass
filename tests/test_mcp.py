"""The MCP server, as a client drives it: a real subprocess over stdio, against the sim server."""

import json
import os
import subprocess
import sys
import threading
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import mcp_server  # noqa: E402
from test_server import start  # noqa: E402


class McpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server, cls.radio, cls.base = start()
        cmd = [sys.executable, str(ROOT / "server" / "mcp_server.py")]
        env = {"WAVEGLASS_URL": cls.base, "PATH": "/usr/bin:/bin"}
        if os.environ.get("WAVEGLASS_PYCOV_DIR"):  # test/pycov.py records the server's lines too
            cmd.insert(1, str(ROOT / "test" / "pycov_child.py"))
            env["WAVEGLASS_PYCOV_DIR"] = os.environ["WAVEGLASS_PYCOV_DIR"]
        cls.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
                                    env=env)
        cls.next_id = 0

    @classmethod
    def tearDownClass(cls):
        cls.proc.stdin.close()
        cls.proc.wait(timeout=10)
        cls.server.shutdown()

    def rpc(self, method, params=None, notify=False):
        msg = {"jsonrpc": "2.0", "method": method, "params": params or {}}
        if not notify:
            McpTest.next_id += 1
            msg["id"] = McpTest.next_id
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()
        return None if notify else json.loads(self.proc.stdout.readline())

    def tool(self, name, args=None):
        res = self.rpc("tools/call", {"name": name, "arguments": args or {}})["result"]
        return res["isError"], (json.loads(res["content"][0]["text"]) if not res["isError"] else res["content"][0]["text"])

    def setUp(self):
        self.radio.tunes = []
        # the server lets a listener go at its next write: the one before is gone before this test
        deadline = time.monotonic() + 10
        while self.radio.audio and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertFalse(self.radio.audio, "the listener of the test before is still there")

    def test_handshake_and_tool_list(self):
        init = self.rpc("initialize", {"protocolVersion": mcp_server.PROTOCOL, "capabilities": {}})
        self.assertEqual(init["result"]["serverInfo"]["name"], "waveglass")
        self.rpc("notifications/initialized", notify=True)
        self.assertEqual(self.rpc("ping")["result"], {})
        names = {t["name"] for t in self.rpc("tools/list")["result"]["tools"]}
        self.assertEqual(names, {"status", "bridges", "tune", "spectrum", "peaks", "presets", "receiver", "listen",
                                 "dsp_chain", "entity", "devices"})
        self.assertEqual(self.rpc("nope")["error"]["code"], -32601)

    def test_status_presets_and_tune(self):
        err, s = self.tool("status")
        self.assertFalse(err)
        self.assertTrue(s["simulated"])
        self.assertEqual(self.tool("presets")[1][0]["label"], "FM broadcast")
        err, p = self.tool("tune", {"freq_mhz": 98.5, "span_mhz": 8, "lna": 16, "vga": 20, "amp": False,
                                    "fft": 4096, "deemph": 50, "listen_mhz": 99.1, "blend": False})
        self.assertFalse(err)
        self.assertEqual((p["freq"], p["listen"], p["lna"]), (98_500_000, 99_100_000, 16))
        self.assertIs(p["blend"], False)
        err, msg = self.tool("tune", {"freq_mhz": 0.001})
        self.assertTrue(err)
        self.assertIn("freq", msg)
        self.assertTrue(self.tool("nonexistent")[0])
        err, msg = self.tool("tune", {"frequency": 99.1})
        self.assertTrue(err)
        self.assertIn("unknown argument(s): frequency", msg)
        err, p = self.tool("tune", {"mode": "nfm"})
        self.assertEqual((p["mode"], p["width"]), ("nfm", 12_000))
        err, p = self.tool("tune", {"width_khz": 8.5})
        self.assertFalse(err)
        self.assertEqual(p["width"], 8_500)
        err, msg = self.tool("tune", {"width_khz": 100})
        self.assertTrue(err)
        self.assertIn("width for nfm must be 4000..16000 Hz", msg)
        p = self.tool("tune", {"mode": "wfm"})[1]
        self.assertEqual((p["mode"], p["width"]), ("wfm", 220_000))

    def test_spectrum_and_peaks(self):
        self.tool("tune", {"freq_mhz": 98, "span_mhz": 8})
        err, f = self.tool("spectrum", {"points": 128})
        self.assertFalse(err)
        self.assertEqual(len(f["db"]), 128)
        self.assertEqual(f["span_mhz"], 8)
        self.assertEqual(len(self.tool("spectrum", {"points": 100})[1]["db"]), 100)
        err, p = self.tool("peaks")
        self.assertTrue(any(abs(x["mhz"] - 99.1) < 0.15 for x in p["peaks"]))

    def test_listen_hears_the_station_tone(self):
        self.tool("tune", {"freq_mhz": 98.8, "span_mhz": 2})
        err, a = self.tool("listen", {"listen_mhz": 99.1, "seconds": 1.5})
        self.assertFalse(err, a)
        self.assertAlmostEqual(a["dominant_hz"], 880, delta=15)
        self.assertEqual(a["listen_mhz"], 99.1)
        # the left-only stereo test: the tone on the left, the right quieter while the stereo
        # share glides in (test_fm measures the settled separation)
        self.assertLess(a["stereo"]["right_rms"], 0.5 * a["stereo"]["left_rms"])
        self.tool("tune", {"listen_mhz": 0})
        err, msg = self.tool("listen", {})
        self.assertTrue(err)
        self.assertIn("no channel", msg)

    def test_receiver_reads_the_channel_while_someone_listens(self):
        self.tool("tune", {"freq_mhz": 98.5, "span_mhz": 8, "listen_mhz": 99.1, "stereo": True})
        err, msg = self.tool("receiver")
        self.assertTrue(err)
        self.assertIn("no channel", msg)
        api = mcp_server.Api(self.base)
        heard = threading.Thread(target=api.audio, args=(6.0,))
        heard.start()
        try:
            deadline = time.monotonic() + 6
            while True:
                err, r = self.tool("receiver")
                if not err and (r.get("rds") or {}).get("ps") or time.monotonic() > deadline:
                    break
                time.sleep(0.3)
        finally:
            heard.join()
        self.assertFalse(err, r)
        self.assertEqual((r["listen_mhz"], r["mode"], r["demodulated_in"]), (99.1, "wfm", "server"))
        self.assertEqual(r["rds"]["ps"].strip(), "SIM FM 3")
        self.assertGreater(r["pilot"], 0.05)
        self.assertGreater(r["snr"], 20)

    def test_devices_are_those_of_the_tuned_band(self):
        self.tool("tune", {"freq_mhz": 98, "span_mhz": 2})
        deadline = time.monotonic() + 20
        while "no device of a known protocol" not in str(self.tool("devices")[1]) and time.monotonic() < deadline:
            time.sleep(0.1)
        err, msg = self.tool("devices")
        self.assertTrue(err)
        self.assertIn("tune freq_mhz 434", msg)
        self.tool("tune", {"freq_mhz": 434, "span_mhz": 2})
        api = mcp_server.Api(self.base)
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            err, told = self.tool("devices")
            if not err and told["devices"]:
                break
            api.get("/api/spectrum")  # someone watches: the radio runs
        self.assertFalse(err, told)
        self.assertIn(told["devices"][0]["protocol"], {"nexus-th", "ev1527"})
        self.assertNotIn("id", told["devices"][0]["values"])
        self.assertTrue(told["simulated"])

    def test_presets_are_the_pages_bands(self):
        bands = json.loads((ROOT / "server" / "bands.json").read_text())["bands"]
        self.assertEqual(self.tool("presets")[1], [{k: b[k] for k in ("label", "mhz", "mode", "step")} for b in bands])

    def test_dsp_chain_is_the_snapshot_the_page_is_built_from(self):
        snap = json.loads((ROOT / "server" / "algoglyph-plates.json").read_text())
        err, chain = self.tool("dsp_chain")
        self.assertFalse(err)
        self.assertEqual(chain, snap)
        live = {i for i, e in snap["entries"].items() if e["status"] == "live"}
        for s in chain["stages"]:
            linked = s["plate"]["id"] in live
            self.assertEqual(s["plate"]["url"] is not None, linked, s["id"])
            if linked:
                self.assertEqual(s["plate"]["url"], snap["base"] + "#/p/" + s["plate"]["id"])

    def test_entity_answers_the_index_the_pages_are_built_from(self):
        index = json.loads((ROOT / "server" / "entities.json").read_text())
        err, kinds = self.tool("entity")
        self.assertFalse(err)
        self.assertEqual(kinds, {"site": index["site"], "kinds": index["kinds"]})
        self.assertIn("stations", {k["plural"] for k in kinds["kinds"]})
        # a kind by its singular or its plural: every entity of it, each with its page
        err, stations = self.tool("entity", {"kind": "station"})
        self.assertFalse(err)
        self.assertEqual(stations, self.tool("entity", {"kind": "stations"})[1])
        self.assertEqual(len(stations["entities"]), stations["count"])
        self.assertTrue(all(e["page"].startswith(index["site"] + "stations/") for e in stations["entities"]))
        # one entity: its facts, relations, page and the link that tunes the radio to it
        err, st = self.tool("entity", {"kind": "station", "id": "99-1-mhz"})
        self.assertFalse(err)
        self.assertEqual(st["facts"]["frequency_mhz"], 99.1)
        self.assertEqual(st["relations"]["mode"], ["wfm"])
        self.assertIn("listen=99.1", st["app"])
        self.assertEqual(st, next(e for e in index["entities"] if e["kind"] == "station" and e["id"] == "99-1-mhz"))
        err, msg = self.tool("entity", {"kind": "planet"})
        self.assertTrue(err)
        self.assertIn("unknown kind: planet (one of guides, stations, bands", msg)
        # a guide: the entities it explains, each of which names it back
        err, g = self.tool("entity", {"kind": "guide", "id": "principle"})
        self.assertFalse(err)
        self.assertIn("fm-discriminator", g["relations"]["stage"])
        err, stage = self.tool("entity", {"kind": "stage", "id": "fm-discriminator"})
        self.assertIn("principle", stage["relations"]["guide"])
        err, msg = self.tool("entity", {"kind": "mode", "id": "ssb"})
        self.assertTrue(err)
        self.assertEqual(msg, "no mode ssb (one of wfm, nfm, am)")

    def test_parse_error_and_blank_lines(self):
        self.proc.stdin.write("\nnot json\n")
        self.proc.stdin.flush()
        self.assertEqual(json.loads(self.proc.stdout.readline())["error"]["code"], -32700)


class FreshFrameTest(unittest.TestCase):
    class Fake:
        def __init__(self, frames):
            self.frames = list(frames)

        def get(self, path):
            if path == "/api/status":
                return {"params": {"freq": 98_000_000, "rate": 8_000_000}}
            return self.frames.pop(0) if len(self.frames) > 1 else self.frames[0]

    def test_waits_past_a_frame_of_the_old_tuning(self):
        old, new = {"freq": 99_000_000, "rate": 8_000_000}, {"freq": 98_000_000, "rate": 8_000_000}
        self.assertIs(mcp_server.fresh_frame(self.Fake([old, old, new])), new)
        # a tuning that never shows up: after the wait, the newest frame, as it is
        self.assertIs(mcp_server.fresh_frame(self.Fake([old]), wait=0.1), old)
        with self.assertRaises(mcp_server.ToolError):
            mcp_server.fresh_frame(self.Fake([{"error": "no device"}]))


class DescribeAudioTest(unittest.TestCase):
    def test_too_little_audio_is_an_error(self):
        with self.assertRaises(mcp_server.ToolError):
            mcp_server.describe_audio(mcp_server.np.zeros(100, mcp_server.np.float32))

    def test_stereo_audio_reports_each_channel(self):
        np = mcp_server.np
        t = np.arange(48_000) / 48_000
        a = np.stack([0.5 * np.sin(2 * np.pi * 440 * t), np.zeros_like(t)], axis=1).astype(np.float32)
        d = mcp_server.describe_audio(a)
        self.assertAlmostEqual(d["stereo"]["left_rms"], 0.354, delta=0.01)
        self.assertEqual(d["stereo"]["right_rms"], 0.0)
        self.assertAlmostEqual(d["stereo"]["difference_rms"], 0.354, delta=0.01)
        self.assertAlmostEqual(d["dominant_hz"], 440, delta=2)
        self.assertNotIn("stereo", mcp_server.describe_audio(a[:, 0]))


if __name__ == "__main__":
    unittest.main()
