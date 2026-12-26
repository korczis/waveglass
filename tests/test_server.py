"""The HTTP server, end to end over real sockets, with the simulated radio (driver=sim)."""

import json
import os
import queue
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "server"), str(ROOT / "tests")]

import contract  # noqa: E402
import fm  # noqa: E402
import procs  # noqa: E402
import sim as layer_sim  # noqa: E402
import radio as layer  # noqa: E402  (a test's own `radio` is a Radio)
import waveglass  # noqa: E402
import web  # noqa: E402
from contract import ParamError  # noqa: E402
from drivers import Driver  # noqa: E402
from radio import validate_params  # noqa: E402


def start(token="", origins=()):
    os.environ["WAVEGLASS_TOKEN"] = token
    page = ROOT / "tests" / "fixture-page.html"
    page.write_text("<!DOCTYPE html><title>fixture</title>")
    radio = layer.Radio("driver=sim")
    os.environ["WAVEGLASS_TOKEN"] = ""
    server = ThreadingHTTPServer(("127.0.0.1", 0), web.make_handler(web.Own(radio), str(page), origins))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, radio, f"http://127.0.0.1:{server.server_address[1]}"


def call(url, body=None, headers=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None,
                                 headers=headers or {}, method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            return res.status, res.headers, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.headers, err.read()


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server, cls.radio, cls.base = start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        self.radio.tunes = []
        self.radio.params = layer.defaults(self.radio.driver)

    def test_page_health_and_404(self):
        code, headers, body = call(self.base + "/")
        self.assertEqual(code, 200)
        self.assertIn(b"fixture", body)
        self.assertEqual(json.loads(call(self.base + "/healthz")[2]), {"ok": True})
        self.assertEqual(call(self.base + "/nope")[0], 404)
        self.assertEqual(call(self.base + "/nope", {})[0], 404)

    def test_status_describes_the_simulated_station(self):
        code, _, body = call(self.base + "/api/status")
        s = json.loads(body)
        self.assertEqual(code, 200)
        self.assertTrue(s["simulated"])
        self.assertEqual(s["devices"][0]["driver"], "sim")
        self.assertEqual(s["services"], {})
        self.assertIn(8_000_000, s["limits"]["rates"])
        self.assertEqual(s["limits"]["audio_rate"], 48_000)
        self.assertFalse(s["tune_needs_token"])
        self.assertTrue(s["revision"])

    def test_openapi_describes_every_route(self):
        spec = json.loads(call(self.base + "/openapi.json")[2])
        for route in ("/healthz", "/readyz", "/api/status", "/api/params", "/api/tune",
                      "/api/spectrum", "/api/stream", "/api/audio", "/api/iq", "/api/dsp-chain", "/api/entities", "/api/bands", "/api/protocols", "/api/bridges"):
            self.assertIn(route, spec["paths"])
        self.assertEqual(spec["components"]["schemas"]["Frame"]["properties"]["schema"]["const"],
                         contract.FRAME)

    def test_dsp_chain_serves_the_stages_and_their_algoglyph_plates(self):
        code, _, body = call(self.base + "/api/dsp-chain")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body), json.loads((ROOT / "server" / "algoglyph-plates.json").read_text()))

    def test_protocols_are_what_their_scripts_say(self):
        code, _, body = call(self.base + "/api/protocols")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body), json.loads((ROOT / "server" / "protocols.json").read_text()))

    def test_bands_and_the_interpreter_beside_the_page(self):
        code, _, body = call(self.base + "/api/bands")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body), json.loads((ROOT / "server" / "bands.json").read_text()))
        self.assertEqual(call(self.base + "/rhai.wasm")[0], 404, "a page without the module beside it")
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "index.html").write_text("page")
            (Path(tmp) / "rhai.wasm").write_bytes(b"\0asm")
            server = ThreadingHTTPServer(("127.0.0.1", 0), web.make_handler(web.Own(self.radio), str(Path(tmp) / "index.html")))
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                code, headers, body = call(f"http://127.0.0.1:{server.server_address[1]}/rhai.wasm")
            finally:
                server.shutdown()
                server.server_close()
        self.assertEqual((code, headers["Content-Type"], body), (200, "application/wasm", b"\0asm"))

    def test_entities_serves_every_entity_with_its_page(self):
        code, _, body = call(self.base + "/api/entities")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body), json.loads((ROOT / "server" / "entities.json").read_text()))

    def test_tune_validates_and_answers_the_tuning_in_force(self):
        code, _, body = call(self.base + "/api/tune", {"freq": 99e6, "listen": 99.1e6})
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["listen"], 99_100_000)
        self.assertEqual(json.loads(call(self.base + "/api/params")[2])["freq"], 99_000_000)
        code, _, body = call(self.base + "/api/tune", {"freq": 10})
        self.assertEqual(code, 400)
        self.assertIn("freq", json.loads(body)["error"])
        self.assertEqual(call(self.base + "/api/tune", [1])[0], 400)
        req = urllib.request.Request(self.base + "/api/tune", data=b"{", method="POST")
        with self.assertRaises(urllib.error.HTTPError) as err:
            urllib.request.urlopen(req, timeout=5)
        self.assertEqual(err.exception.code, 400)

    def test_tunes_are_rate_limited(self):
        codes = [call(self.base + "/api/tune", {"lna": 8 * (i % 5)})[0] for i in range(layer.TUNE_PER_SECOND + 3)]
        self.assertIn(429, codes)
        self.assertEqual(codes[:layer.TUNE_PER_SECOND], [200] * layer.TUNE_PER_SECOND)

    def test_spectrum_snapshot_is_a_frame(self):
        code, _, body = call(self.base + "/api/spectrum")
        f = json.loads(body)
        self.assertEqual(code, 200)
        self.assertEqual(f["schema"], "frame/1")
        self.assertTrue(f["simulated"])
        self.assertEqual(len(f["db"]), f["bins"])
        self.assertAlmostEqual(f["rbw"], f["rate"] / f["fft"])
        self.assertTrue(any(abs(p["hz"] - 99.1e6) < 150e3 for p in f["peaks"]))
        code, _, body = call(self.base + "/readyz")
        self.assertIn(code, (200, 503))

    def test_stream_sends_frames_as_server_sent_events(self):
        with urllib.request.urlopen(self.base + "/api/stream", timeout=15) as res:
            self.assertEqual(res.headers["Content-Type"], "text/event-stream")
            line = res.readline()
            while not line.startswith(b"data: "):
                line = res.readline()
            self.assertEqual(json.loads(line[6:])["schema"], "frame/1")
        code, _, body = call(self.base + "/readyz")
        self.assertEqual(code, 200)
        self.assertTrue(json.loads(body)["ok"])

    def test_audio_streams_the_listened_station(self):
        code, _, body = call(self.base + "/api/tune", {"freq": 98.8e6, "rate": 2e6, "listen": 99.1e6})
        self.assertEqual(code, 200, body)
        with urllib.request.urlopen(self.base + "/api/audio", timeout=15) as res:
            self.assertEqual(res.headers["Content-Type"], "audio/L16; rate=48000; channels=2")
            raw = b""
            deadline = time.time() + 12
            while len(raw) < 4 * 40_000 and time.time() < deadline:
                raw += res.read1(65536)
            # While someone listens, every frame carries the channel's S-meter reading.
            f = json.loads(call(self.base + "/api/spectrum")[2])
            self.assertEqual(f["channel"]["bandwidth"], 220_000)
            # WFM: the receiver's audio SNR and the high blend's cutoff ride along
            self.assertIsInstance(f["channel"]["snr"], float)
            self.assertTrue(3_000 <= f["channel"]["cutoff"] <= 15_000)
            self.assertGreater(f["channel"]["db"], -60)
            # 99.1 MHz sends a pilot and RDS: stereo locks, and the station's PI arrives
            self.assertAlmostEqual(f["channel"]["pilot"], 0.09, delta=0.02)
            self.assertIn("rds", f["channel"])
        frames = np.frombuffer(raw[: len(raw) // 4 * 4], "<i2").astype(np.float32).reshape(-1, 2)
        # the left-only stereo test: the tone on the left, the right quieter while the stereo
        # share glides in (test_fm measures the settled separation)
        rms = np.sqrt(np.mean(frames[-10_000:] ** 2, axis=0))
        self.assertLess(rms[1], 0.5 * rms[0])
        a = frames[:, 0][5000:]
        spec = np.abs(np.fft.rfft(a * np.hanning(len(a))))
        spec[:5] = 0
        self.assertAlmostEqual(np.argmax(spec) * 48_000 / len(a), 880, delta=15)


    def test_iq_streams_the_listened_channel_for_a_receiver_in_the_browser(self):
        code, _, body = call(self.base + "/api/tune", {"freq": 98.8e6, "rate": 2e6, "listen": 99.1e6})
        self.assertEqual(code, 200, body)
        with urllib.request.urlopen(self.base + "/api/iq", timeout=15) as res:
            self.assertEqual(res.headers["Content-Type"], "application/octet-stream")
            raw = b""
            started = time.time()
            while len(raw) < 4 * 800_000 and time.time() < started + 12:
                raw += res.read1(1 << 16)
            took = time.time() - started
            status = json.loads(call(self.base + "/api/status")[2])
            self.assertEqual(status["radio"]["iq_listeners"], 1)
            self.assertGreater(status["radio"]["iq_seconds"], 1.0)
            # whole 20 ms blocks, though a 2 MS/s read makes more than one
            q = self.radio.iq.add()
            try:
                sizes = {len(q.get(timeout=5)) for _ in range(10)}
            finally:
                self.radio.iq.remove(q)
            self.assertEqual(sizes, {layer.IQ_BLOCK})
            self.assertEqual(status["limits"]["iq_rate"], 400_000)
            # while only a browser demodulates, the server runs no receiver of its own
            self.assertIsNone(json.loads(call(self.base + "/api/spectrum")[2])["channel"])
        # two seconds of the channel, in about two seconds: real time
        self.assertGreaterEqual(len(raw), 4 * 800_000)
        self.assertLess(took, 4.0)
        iq = np.frombuffer(raw[: len(raw) // 4 * 4], "<i2").astype(np.float32) / 32768
        rx = fm.Demod(400_000, 0, "wfm")
        c = iq.view(np.complex64)
        # in the blocks a browser takes (50 ms), as the page's Worker does
        a = np.concatenate([rx.process(c[i:i + 20_000]) for i in range(0, len(c), 20_000)])[20_000:]
        spec = np.abs(np.fft.rfft(a * np.hanning(len(a))))
        spec[:5] = 0
        self.assertAlmostEqual(np.argmax(spec) * 48_000 / len(a), 880, delta=15)
        self.assertEqual(rx.quality()["rds"]["ps"], "SIM FM 3")


    def test_iq_ends_when_the_radio_delivers_none(self):
        # nothing listened to: no channel, no IQ; the stream ends rather than sending zeros
        self.assertEqual(call(self.base + "/api/tune", {"listen": 0})[0], 200)
        stall, layer.IQ_STALL_S = layer.IQ_STALL_S, 0.5
        try:
            with urllib.request.urlopen(self.base + "/api/iq", timeout=15) as res:
                started = time.time()
                self.assertEqual(res.read(), b"")
                self.assertLess(time.time() - started, 5)
        finally:
            layer.IQ_STALL_S = stall


class TokenTest(unittest.TestCase):
    def test_tuning_needs_the_bearer_token_when_one_is_set(self):
        server, _radio, base = start(token="t0ken")
        try:
            self.assertEqual(call(base + "/api/tune", {"lna": 8})[0], 401)
            ok = call(base + "/api/tune", {"lna": 8}, {"Authorization": "Bearer t0ken"})
            self.assertEqual(ok[0], 200)
            self.assertTrue(json.loads(call(base + "/api/status")[2])["tune_needs_token"])
        finally:
            server.shutdown()


class ListenParamsTest(unittest.TestCase):
    def test_listen_must_lie_inside_the_band(self):
        self.assertEqual(validate_params({"listen": 99e6})["listen"], 99_000_000)
        with self.assertRaises(ParamError):
            validate_params({"listen": 110e6})

    def test_a_retune_away_drops_the_channel(self):
        p = validate_params({"listen": 99e6})
        self.assertEqual(validate_params({"freq": 433.92e6}, p)["listen"], 0)

    def test_mode_is_wfm_nfm_or_am(self):
        self.assertEqual(validate_params({"mode": "nfm"})["mode"], "nfm")
        with self.assertRaises(ParamError):
            validate_params({"mode": "usb"})

    def test_blend_is_a_boolean_and_on_by_default(self):
        self.assertIs(validate_params({})["blend"], True)
        self.assertIs(validate_params({"blend": False})["blend"], False)
        with self.assertRaises(ParamError):
            validate_params({"blend": 1})

    def test_deemphasis_is_50_or_75(self):
        self.assertEqual(validate_params({"deemph": 75})["deemph"], 75)
        with self.assertRaises(ParamError):
            validate_params({"deemph": 60})

    def test_width_is_within_the_modes_range_and_a_new_mode_starts_from_its_own(self):
        p = validate_params({})
        self.assertEqual(p["width"], 220_000)
        self.assertEqual(validate_params({"width": 150_000}, p)["width"], 150_000)
        with self.assertRaises(ParamError) as e:
            validate_params({"width": 50_000}, p)
        self.assertIn("width for wfm must be 100000..260000 Hz", str(e.exception))
        narrow = validate_params({"width": 150_000}, p)
        self.assertEqual(validate_params({"lna": 16}, narrow)["width"], 150_000)
        nfm = validate_params({"mode": "nfm"}, narrow)
        self.assertEqual(nfm["width"], 12_000)
        self.assertEqual(validate_params({"mode": "nfm"}, nfm)["width"], 12_000)
        self.assertEqual(validate_params({"mode": "am", "width": 6_000}, nfm)["width"], 6_000)
        with self.assertRaises(ParamError):
            validate_params({"mode": "am", "width": 20_000})
        with self.assertRaises(ParamError):
            validate_params({"mode": "nfm", "width": 150_000})
        # kept on the mode's step, so the page's slider and its label agree
        self.assertEqual(validate_params({"width": 153_000})["width"], 150_000)
        self.assertEqual(validate_params({"mode": "nfm", "width": 8_300})["width"], 8_500)


class DeviceErrorTest(unittest.TestCase):
    def test_a_missing_radio_is_reported_to_viewers(self):
        radio = layer.Radio("driver=sim")
        orig = radio.driver.open

        def broken(_args):
            raise RuntimeError("no device matches")

        radio.driver.open = broken
        try:
            q = radio.subscribe(radio.frames)
            msg = json.loads(q.get(timeout=5))
            self.assertIn("no device matches", msg["error"])
            # still watched: the radio is tried again, and comes back when the device does
            radio.driver.open = orig
            deadline = time.time() + layer.RETRY_S + 8
            frame = {}
            while time.time() < deadline and "db" not in frame:
                frame = json.loads(q.get(timeout=10))
            self.assertIn("db", frame)
            self.assertEqual(radio.state["error"], None)
        finally:
            radio.driver.open = orig
            radio.frames.remove(q)

    def test_the_tuned_station_is_named_while_nobody_plays_it(self):
        """The main receiver reads the tuned station only while somebody listens; until then the scout does."""
        radio = layer.Radio("driver=sim")
        q = radio.subscribe(radio.frames)
        try:
            json.loads(q.get(timeout=10))
            hz = radio.tune({"listen": 99_100_000})["listen"]
            looks, was = [], radio.scout.look
            radio.scout.look = lambda frame, listening: (looks.append(listening), was(frame, listening))
            while len(looks) < 5:
                q.get(timeout=5)
            self.assertEqual(looks[1:], [0] * (len(looks) - 1), "nobody listens: the scout may read it")
            a = radio.audio.add()
            deadline = time.time() + 10
            while time.time() < deadline and hz not in looks:
                q.get(timeout=5)
            radio.audio.remove(a)
            self.assertIn(hz, looks, "the main receiver has it now")
        finally:
            radio.frames.remove(q)

    def test_a_radio_that_falls_silent_right_after_a_frame_is_reported_as_silent(self):
        from sim import SimDevice, StreamResult
        radio = layer.Radio("driver=sim")
        read, silent = SimDevice.readStream, layer.SILENT_S
        layer.SILENT_S = 0.2
        SimDevice.readStream = lambda *a, **k: (time.sleep(0.02) or StreamResult(-1)) if radio.state["frames"] else read(*a, **k)
        q = radio.subscribe(radio.frames)
        try:
            msg = {}
            deadline = time.time() + 10
            while time.time() < deadline and "error" not in msg:
                msg = json.loads(q.get(timeout=5))
            self.assertIn("the radio stopped sending samples", msg.get("error", ""))
        finally:
            layer.SILENT_S, SimDevice.readStream = silent, read
            radio.frames.remove(q)

    def test_an_unplugged_radio_is_reported_and_picked_up_again(self):
        """libhackrf answers a pulled cable with timeouts, never with an error of its own."""
        from sim import SimDevice, StreamResult
        radio = layer.Radio("driver=sim")
        read, silent = SimDevice.readStream, layer.SILENT_S
        q = radio.subscribe(radio.frames)
        try:
            self.assertIn("db", json.loads(q.get(timeout=10)))
            layer.SILENT_S = 0.2
            SimDevice.readStream = lambda *_a, **_k: time.sleep(0.02) or StreamResult(-1)
            msg = {}
            deadline = time.time() + 10
            while time.time() < deadline and "error" not in msg:
                msg = json.loads(q.get(timeout=5))
            self.assertIn("the radio stopped sending samples", msg.get("error", ""))
            layer.SILENT_S, SimDevice.readStream = silent, read
            deadline = time.time() + layer.RETRY_S + 8
            while time.time() < deadline and "db" not in msg:
                msg = json.loads(q.get(timeout=10))
            self.assertIn("db", msg)
        finally:
            layer.SILENT_S, SimDevice.readStream = silent, read
            radio.frames.remove(q)

    def test_a_slow_search_for_devices_does_not_hold_the_status(self):
        calls, answer = [], [{"driver": "hackrf", "label": "HackRF One", "secret": "x"}]

        class Device:
            @staticmethod
            def enumerate(args):
                calls.append(args)
                time.sleep(0.6)
                if isinstance(answer[0], Exception):
                    raise answer[0]
                return answer

        class Hackrf:
            simulated, device_args, driver = False, "driver=hackrf", Driver("hackrf")

        kept, module = dict(layer._DEVICES), sys.modules.get("SoapySDR")
        sys.modules["SoapySDR"] = type("SoapySDR", (), {"Device": Device})
        try:
            layer._DEVICES.update(at=0.0, list=[], looking=None)
            start = time.monotonic()
            self.assertEqual(layer.devices(Hackrf, wait=0.05), [])
            self.assertEqual(layer.devices(Hackrf, wait=0.05), [])
            self.assertLess(time.monotonic() - start, 0.5)
            self.assertEqual(layer.devices(Hackrf, wait=5), [{"driver": "hackrf", "label": "HackRF One"}])
            self.assertEqual(calls, ["driver=hackrf"], "one search at a time")
            answer[0] = RuntimeError("the bus is gone")
            layer._DEVICES["at"] = 0.0
            self.assertEqual(layer.devices(Hackrf, wait=5), [{"error": "the bus is gone"}])
        finally:
            layer._DEVICES.clear()
            layer._DEVICES.update(kept)
            if module is None:
                del sys.modules["SoapySDR"]
            else:
                sys.modules["SoapySDR"] = module


class RetuneTest(unittest.TestCase):
    def test_a_retune_at_the_same_offset_starts_a_new_receiver(self):
        """Seen on a real radio: with only the offset in its key, the receiver outlived the retune
        and named the new frequency after the last station."""
        built = []

        class Demod(layer.fm.Demod):
            def __init__(self, rate, offset, *a, **k):
                built.append(offset)
                super().__init__(rate, offset, *a, **k)

        radio = layer.Radio("driver=sim")
        radio.scout = None
        kept, layer.fm.Demod = layer.fm.Demod, Demod
        frames, audio = radio.subscribe(radio.frames), radio.subscribe(radio.audio)

        def until(hz):
            deadline = time.time() + 10
            while time.time() < deadline:
                f = json.loads(frames.get(timeout=10))
                if f.get("listen") == hz and f["channel"]:
                    return f
            raise AssertionError(f"no frame of {hz}")

        try:
            radio.tune({"freq": 98_100_000, "listen": 99_100_000, "rate": 4_000_000, "mode": "wfm"})
            until(99_100_000)
            radio.tune({"freq": 96_700_000, "listen": 97_700_000})
            until(97_700_000)
            self.assertEqual(built[-2:], [1e6, 1e6])
        finally:
            layer.fm.Demod = kept
            radio.frames.remove(frames)
            radio.audio.remove(audio)

    def test_a_smooth_stream_has_two_spectra_between_looks_and_changes_no_other(self):
        radio = layer.Radio("driver=sim")
        smooth, plain = radio.stream("smooth"), radio.stream("frames")
        try:
            self.assertFalse(json.loads(next(plain)).get("between", False))
            seen = [json.loads(next(smooth)) for _ in range(31)]
            looks = [i for i, f in enumerate(seen) if not f.get("between")]
            self.assertEqual({b - a for a, b in zip(looks[1:], looks[2:])}, {3})
            drawn = next(f for f in seen if f.get("between"))
            self.assertEqual((len(drawn["db"]), drawn["peaks"], drawn["schema"]), (drawn["bins"], [], "frame/1"))
            self.assertNotIn("devices", drawn)
            pace = 30 / (seen[-1]["t"] - seen[0]["t"])
            self.assertTrue(20 < pace < 45, pace)
            self.assertEqual(len(radio.frames), 2)
            self.assertFalse(any(json.loads(next(plain)).get("between") for _ in range(4)))
        finally:
            smooth.close()
            plain.close()
        self.assertEqual((len(radio.frames), len(radio.between)), (0, 0))

    def test_no_frame_shows_the_old_frequency_under_the_new_ones_name(self):
        """Measured on an RTL-SDR: its buffers hold up to a frame of the old frequency after a retune."""
        class Late(layer_sim.SimDevice):
            until, coming = 0.0, None

            def setFrequency(self, _dir, _ch, freq):
                self.until, self.coming = time.monotonic() + 0.1, float(freq)

            def readStream(self, *a, **k):
                if self.coming and time.monotonic() >= self.until:
                    self.freq, self.coming = self.coming, None
                return (super().readStream(*a, **k), time.sleep(0.07))[0]  # a busy machine: the block is handled late

        radio = layer.Radio("driver=sim")
        radio.scout = None
        radio.driver.open = lambda _args: (Late(paced=True), layer_sim.SOAPY_SDR_RX)
        radio.tune({"freq": 98_100_000, "rate": 4_000_000})
        frames = radio.subscribe(radio.frames)
        try:
            for hz in (98_600_000, 98_100_000, 98_600_000):
                time.sleep(0.4)
                radio.tune({"freq": hz})
                frame = {}
                while frame.get("freq") != hz:
                    frame = json.loads(frames.get(timeout=10))
                self.assertTrue(any(abs(p["hz"] - 99_100_000) < 60_000 for p in frame["peaks"]), frame["peaks"])
        finally:
            radio.frames.remove(frames)


class WorkerTest(unittest.TestCase):
    def test_a_slow_reader_loses_its_oldest_items_and_no_one_elses(self):
        hub = layer.Hub(2)
        slow, quick = hub.add(), hub.add()
        for n in range(4):
            hub.publish(n)
            self.assertEqual(quick.get_nowait(), n)
        self.assertEqual([slow.get_nowait(), slow.get_nowait()], [2, 3])

        class Raced(queue.Queue):
            def put_nowait(self, _item):  # another item came in between
                raise queue.Full
        raced = Raced()
        hub.subs = {raced, quick}
        hub.publish(5)
        self.assertEqual(quick.get_nowait(), 5)

    def test_a_request_for_a_frame_waits_only_so_long(self):
        radio = layer.Radio("driver=sim")
        radio.driver.open = lambda _args: time.sleep(0.4)
        kept, layer.SNAPSHOT_S = layer.SNAPSHOT_S, 0.1
        try:
            with self.assertRaisesRegex(contract.Absent, "no frame within 0.1 s") as e:
                radio.snapshot()
        finally:
            layer.SNAPSHOT_S = kept
        self.assertIn("radio", e.exception.detail)

    def test_a_new_width_goes_to_the_running_receiver(self):
        radio = layer.Radio("driver=sim")
        radio.scout = None
        frames, audio = radio.subscribe(radio.frames), radio.subscribe(radio.audio)
        try:
            radio.tune({"freq": 98_100_000, "listen": 99_100_000, "rate": 4_000_000})
            for width in (220_000, 150_000):
                radio.tune({"width": width})
                deadline = time.time() + 10
                while ((f := json.loads(frames.get(timeout=10)))["channel"] or {}).get("bandwidth") != width:
                    self.assertLess(time.time(), deadline, f["channel"])
        finally:
            radio.frames.remove(frames)
            radio.audio.remove(audio)

    def test_a_quiet_stream_says_so_and_silent_iq_ends(self):
        """A radio that never delivers: frames and audio give None, so a reader that left is noticed;
        the IQ stream ends, because no sample may be made up."""
        radio = layer.Radio("driver=sim")
        radio._ensure_running = lambda: None
        kept, layer.QUIET_S, layer.IQ_STALL_S = (layer.QUIET_S, layer.IQ_STALL_S), 0.02, 0.02
        try:
            for kind in ("frames", "audio"):
                items = radio.stream(kind)
                self.assertEqual([next(items), next(items)], [None, None], kind)
                items.close()
            self.assertEqual(list(radio.stream("iq")), [])
        finally:
            layer.QUIET_S, layer.IQ_STALL_S = kept

    def test_a_viewer_who_comes_as_the_radio_is_let_go_gets_it_back(self):
        from sim import SimDevice
        radio = layer.Radio("driver=sim")
        kept, layer.IDLE_RELEASE_S = layer.IDLE_RELEASE_S, 0.05
        late = []

        class Closing(SimDevice):
            def closeStream(self, _stream):
                late.append(radio.subscribe(radio.frames))
                radio.driver.open = opens
                raise RuntimeError("the device would not close")

        opens, radio.driver.open = radio.driver.open, lambda _args: (Closing(paced=True), 1)
        try:
            radio.frames.remove(radio.subscribe(radio.frames))
            deadline = time.time() + 10
            while not late and time.time() < deadline:
                time.sleep(0.02)
            self.assertIn("db", json.loads(late[0].get(timeout=10)))
        finally:
            layer.IDLE_RELEASE_S = kept
            radio.frames.remove(late[0])

    def test_a_tool_the_machine_lacks_says_nothing(self):
        self.assertEqual(layer._run_cmd(["echo", " here "]), "here")
        self.assertEqual(layer._run_cmd(["no-such-tool-here"]), "")


class Main(unittest.TestCase):
    def test_the_modules_run_as_a_package_too(self):
        import importlib
        sys.path.insert(0, str(ROOT))
        try:
            package = importlib.import_module("server.waveglass")
            servers = package.serve(package.settings(["--device", "driver=sim", "--port", "0"]))
            servers[0].server_close()
        finally:
            sys.path.remove(str(ROOT))
        self.assertEqual(package.web.__name__, "server.web")

    def test_the_page_in_the_language_the_address_asks_for(self):
        with tempfile.TemporaryDirectory() as tmp:
            page, czech = Path(tmp) / "app" / "index.html", Path(tmp) / "cs" / "app" / "index.html"
            for p in (page, czech):
                p.parent.mkdir(parents=True)
                p.write_text(str(p))
            self.assertEqual(web.page_in(page, "/?f=98&lang=cs"), czech)
            for url in ("/", "/?lang=en", "/?lang=de", "/?lang=../cs", "/?lang="):
                self.assertEqual(web.page_in(page, url), page, url)

    def test_page_serves_the_app_by_default(self):
        """The root serves the radio (dist/app/index.html); dist/index.html is the landing."""
        page = os.environ.pop("WAVEGLASS_PAGE", None)
        try:
            args = waveglass.settings(["--device", "driver=sim"])
        finally:
            if page is not None:
                os.environ["WAVEGLASS_PAGE"] = page
        self.assertEqual(Path(args.page), ROOT / "dist" / "app" / "index.html")
        self.assertEqual((args.role, args.port, args.discover), ("all", 8073, False))

    def test_origins_are_sites_and_nothing_else(self):
        args = waveglass.settings(["--origins", "https://a.example, http://127.0.0.1:8076"])
        self.assertEqual(args.origins, ("https://a.example", "http://127.0.0.1:8076"))
        self.assertEqual(waveglass.settings([]).origins, ())
        kept, sys.stderr = sys.stderr, open(os.devnull, "w")
        try:
            for bad in ("*", "https://a.example/app/", "a.example", "https://*.example"):
                with self.subTest(origin=bad), self.assertRaises(SystemExit):
                    waveglass.settings(["--origins", bad])
        finally:
            sys.stderr.close()
            sys.stderr = kept


class OriginsTest(unittest.TestCase):
    """A page of another site uses the radio from a browser only when the owner named that site."""
    SITE = "https://site.example"

    def ask(self, base, path, origin, method="GET", body=None):
        req = urllib.request.Request(base + path, headers={"Origin": origin} if origin else {}, method=method, data=body)
        try:
            with urllib.request.urlopen(req, timeout=15) as res:
                return res.status, res.headers
        except urllib.error.HTTPError as err:
            return err.code, err.headers

    def test_a_named_site_reads_streams_and_tunes_and_another_one_is_told_nothing(self):
        server, _, base = start(origins=(self.SITE,))
        try:
            for path in ("/api/status", "/api/stream", "/nowhere"):
                with self.subTest(path=path):
                    _, heads = self.ask(base, path, self.SITE)
                    self.assertEqual((heads["Access-Control-Allow-Origin"], heads["Vary"]), (self.SITE, "Origin"))
                    for other in ("https://other.example", ""):
                        self.assertIsNone(self.ask(base, path, other)[1]["Access-Control-Allow-Origin"])
            code, heads = self.ask(base, "/api/tune", self.SITE, "OPTIONS")
            self.assertEqual((code, heads["Access-Control-Allow-Headers"]), (204, "Authorization, Content-Type"))
            self.assertEqual(self.ask(base, "/api/tune", "https://other.example", "OPTIONS")[0], 403)
            code, heads = self.ask(base, "/api/tune", self.SITE, "POST", b"{}")
            self.assertEqual((code, heads["Access-Control-Allow-Origin"]), (200, self.SITE))
        finally:
            server.shutdown()

    def test_no_site_is_let_in_unless_named(self):
        server, _, base = start()
        try:
            _, heads = self.ask(base, "/api/status", self.SITE)
            self.assertIsNone(heads["Access-Control-Allow-Origin"])
            self.assertIsNone(heads["Vary"])
            self.assertEqual(self.ask(base, "/api/tune", self.SITE, "OPTIONS")[0], 403)
        finally:
            server.shutdown()

    def test_a_strangers_page_does_not_tune_the_radio_of_the_browser_that_opened_it(self):
        server, radio, base = start()
        try:
            here = base.removeprefix("http://")
            was = radio.params["freq"]
            tune = b'{"freq": 99000000, "switches": {}}'
            for origin in (self.SITE, "null", "http://other.example", f"http://{here}.other.example", "http://[", f"ftp://{here}"):
                with self.subTest(origin=origin):
                    self.assertEqual(self.ask(base, "/api/tune", origin, "POST", tune)[0], 403)
            self.assertEqual(radio.params["freq"], was)
            # the radio's own page, and a program, which names no site
            for origin in (base, ""):
                self.assertEqual(self.ask(base, "/api/tune", origin, "POST", tune)[0], 200)
            self.assertEqual(radio.params["freq"], 99_000_000)
        finally:
            server.shutdown()

    def test_a_page_is_the_radios_own_only_under_a_name_no_stranger_can_own(self):
        for origin, host, own in (
                ("http://192.0.2.5:8073", "192.0.2.5:8073", True), ("http://[2001:db8::1]:8073", "[2001:db8::1]:8073", True),
                ("http://localhost:8073", "localhost:8073", True), ("http://attic", "attic", True),
                ("http://attic.local:8073", "Attic.local:8073", True), ("http://attic.tail1.ts.net", "attic.tail1.ts.net", True),
                ("https://radio.example:8443", "radio.example:8443", True),
                # a stranger's name pointed at this machine, and one made to look like it
                ("http://stranger.example:8073", "stranger.example:8073", False), ("http://192.0.2.5.example", "192.0.2.5.example", False),
                ("http://attic.local.example", "attic.local.example", False), ("https://other.example", "radio.example", False),
                ("http://192.0.2.5:8080", "192.0.2.5:8073", False), ("http://192.0.2.5", "", False)):
            with self.subTest(origin=origin, host=host):
                self.assertIs(web.own_page(origin, host), own)


class WorkerProcessTest(unittest.TestCase):
    """The radio as a process of the server in Rust (native/server/supervisor.rs holds the contract)."""

    def test_a_worker_says_its_port_answers_its_server_only_and_ends_with_its_input(self):
        proc = procs.program("waveglass.py", "--port", "0", "--role", "bridge", "--device", "driver=sim",
                             env={"WAVEGLASS_WORKER_SECRET": "s3cret"}, stdin=subprocess.PIPE)
        try:
            said = json.loads(proc.stdout.readline())
            self.assertEqual(said["waveglass"], "worker/1")
            base, mine = f"http://127.0.0.1:{said['port']}", {"X-Waveglass-Worker": "s3cret"}
            for headers in ({}, {"X-Waveglass-Worker": "other"}):
                for path, body in (("/healthz", None), ("/api/status", None), ("/api/tune", {"freq": 1})):
                    code, _, text = call(base + path, body, headers)
                    self.assertEqual((path, code, json.loads(text)["error"]), (path, 401, "this radio answers its own server only"))
            self.assertEqual(json.loads(call(base + "/healthz", None, mine)[2]), {"ok": True, "streaming": False, "error": None})
            self.assertEqual(json.loads(call(base + "/api/tune", {"freq": 99_600_000}, mine)[2])["freq"], 99_600_000)
            self.assertTrue(json.loads(call(base + "/api/spectrum", None, mine)[2])["db"])
            self.assertTrue(json.loads(call(base + "/healthz", None, mine)[2])["streaming"])
            proc.stdin.close()
            self.assertEqual(proc.wait(timeout=10), 0)
        finally:
            proc.kill()
            proc.wait()
            for pipe in (proc.stdout, proc.stderr):
                pipe.close()


if __name__ == "__main__":
    unittest.main()
