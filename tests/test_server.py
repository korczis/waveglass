"""The HTTP server, end to end over real sockets, with the simulated radio (driver=sim)."""

import json
import os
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
sys.path.insert(0, str(ROOT / "server"))

import fm  # noqa: E402
import waveglass  # noqa: E402
from waveglass import ParamError, validate_params  # noqa: E402


def start(token=""):
    os.environ["WAVEGLASS_TOKEN"] = token
    page = ROOT / "tests" / "fixture-page.html"
    page.write_text("<!DOCTYPE html><title>fixture</title>")
    radio = waveglass.Radio("driver=sim")
    server = ThreadingHTTPServer(("127.0.0.1", 0), waveglass.make_handler(radio, str(page)))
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
        self.radio.params = dict(waveglass.DEFAULTS)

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
                      "/api/spectrum", "/api/stream", "/api/audio", "/api/iq", "/api/dsp-chain", "/api/entities", "/api/bands"):
            self.assertIn(route, spec["paths"])
        self.assertEqual(spec["components"]["schemas"]["Frame"]["properties"]["schema"]["const"],
                         waveglass.SCHEMA)

    def test_dsp_chain_serves_the_stages_and_their_algoglyph_plates(self):
        code, _, body = call(self.base + "/api/dsp-chain")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body), json.loads((ROOT / "server" / "algoglyph-plates.json").read_text()))

    def test_bands_and_the_interpreter_beside_the_page(self):
        code, _, body = call(self.base + "/api/bands")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body), json.loads((ROOT / "server" / "bands.json").read_text()))
        self.assertEqual(call(self.base + "/rhai.wasm")[0], 404, "a page without the module beside it")
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "index.html").write_text("page")
            (Path(tmp) / "rhai.wasm").write_bytes(b"\0asm")
            server = ThreadingHTTPServer(("127.0.0.1", 0), waveglass.make_handler(self.radio, str(Path(tmp) / "index.html")))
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
        codes = [call(self.base + "/api/tune", {"lna": 8 * (i % 5)})[0] for i in range(waveglass.TUNE_PER_SECOND + 3)]
        self.assertIn(429, codes)
        self.assertEqual(codes[:waveglass.TUNE_PER_SECOND], [200] * waveglass.TUNE_PER_SECOND)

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
            self.assertEqual(sizes, {waveglass.IQ_BLOCK})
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
        stall, waveglass.IQ_STALL_S = waveglass.IQ_STALL_S, 0.5
        try:
            with urllib.request.urlopen(self.base + "/api/iq", timeout=15) as res:
                started = time.time()
                self.assertEqual(res.read(), b"")
                self.assertLess(time.time() - started, 5)
        finally:
            waveglass.IQ_STALL_S = stall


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
            os.environ["WAVEGLASS_TOKEN"] = ""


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
        radio = waveglass.Radio("driver=sim")
        radio.device_args = "driver=sim,broken"
        orig = waveglass.open_device

        def broken(_args):
            raise RuntimeError("no device matches")

        waveglass.open_device = broken
        try:
            q = radio.watch()
            msg = json.loads(q.get(timeout=5))
            self.assertIn("no device matches", msg["error"])
            # still watched: the radio is tried again, and comes back when the device does
            waveglass.open_device = orig
            deadline = time.time() + waveglass.RETRY_S + 8
            frame = {}
            while time.time() < deadline and "db" not in frame:
                frame = json.loads(q.get(timeout=10))
            self.assertIn("db", frame)
            self.assertEqual(radio.state["error"], None)
            radio.frames.remove(q)
        finally:
            waveglass.open_device = orig

    def test_the_tuned_station_is_named_while_nobody_plays_it(self):
        """The main receiver reads the tuned station only while somebody listens; until then the scout does."""
        radio = waveglass.Radio("driver=sim")
        q = radio.watch()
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
        radio = waveglass.Radio("driver=sim")
        read, silent = SimDevice.readStream, waveglass.SILENT_S
        waveglass.SILENT_S = 0.2
        SimDevice.readStream = lambda *a, **k: (time.sleep(0.02) or StreamResult(-1)) if radio.state["frames"] else read(*a, **k)
        q = radio.watch()
        try:
            msg = {}
            deadline = time.time() + 10
            while time.time() < deadline and "error" not in msg:
                msg = json.loads(q.get(timeout=5))
            self.assertIn("the radio stopped sending samples", msg.get("error", ""))
        finally:
            waveglass.SILENT_S, SimDevice.readStream = silent, read
            radio.frames.remove(q)

    def test_an_unplugged_radio_is_reported_and_picked_up_again(self):
        """libhackrf answers a pulled cable with timeouts, never with an error of its own."""
        from sim import SimDevice, StreamResult
        radio = waveglass.Radio("driver=sim")
        read, silent = SimDevice.readStream, waveglass.SILENT_S
        q = radio.watch()
        try:
            self.assertIn("db", json.loads(q.get(timeout=10)))
            waveglass.SILENT_S = 0.2
            SimDevice.readStream = lambda *_a, **_k: time.sleep(0.02) or StreamResult(-1)
            msg = {}
            deadline = time.time() + 10
            while time.time() < deadline and "error" not in msg:
                msg = json.loads(q.get(timeout=5))
            self.assertIn("the radio stopped sending samples", msg.get("error", ""))
            waveglass.SILENT_S, SimDevice.readStream = silent, read
            deadline = time.time() + waveglass.RETRY_S + 8
            while time.time() < deadline and "db" not in msg:
                msg = json.loads(q.get(timeout=10))
            self.assertIn("db", msg)
        finally:
            waveglass.SILENT_S, SimDevice.readStream = silent, read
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
            simulated, device_args = False, "driver=hackrf"

        kept, module = dict(waveglass._DEVICES), sys.modules.get("SoapySDR")
        sys.modules["SoapySDR"] = type("SoapySDR", (), {"Device": Device})
        try:
            waveglass._DEVICES.update(at=0.0, list=[], looking=None)
            start = time.monotonic()
            self.assertEqual(waveglass.devices(Hackrf, wait=0.05), [])
            self.assertEqual(waveglass.devices(Hackrf, wait=0.05), [])
            self.assertLess(time.monotonic() - start, 0.5)
            self.assertEqual(waveglass.devices(Hackrf, wait=5), [{"driver": "hackrf", "label": "HackRF One"}])
            self.assertEqual(calls, ["driver=hackrf"], "one search at a time")
            answer[0] = RuntimeError("the bus is gone")
            waveglass._DEVICES["at"] = 0.0
            self.assertEqual(waveglass.devices(Hackrf, wait=5), [{"error": "the bus is gone"}])
        finally:
            waveglass._DEVICES.clear()
            waveglass._DEVICES.update(kept)
            if module is None:
                del sys.modules["SoapySDR"]
            else:
                sys.modules["SoapySDR"] = module


class RetuneTest(unittest.TestCase):
    def test_a_retune_at_the_same_offset_starts_a_new_receiver(self):
        """Seen on a real radio: with only the offset in its key, the receiver outlived the retune
        and named the new frequency after the last station."""
        built = []

        class Demod(waveglass.fm.Demod):
            def __init__(self, rate, offset, *a, **k):
                built.append(offset)
                super().__init__(rate, offset, *a, **k)

        radio = waveglass.Radio("driver=sim")
        radio.scout = None
        kept, waveglass.fm.Demod = waveglass.fm.Demod, Demod
        frames, audio = radio.watch(), radio.listen()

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
            waveglass.fm.Demod = kept
            radio.frames.remove(frames)
            radio.audio.remove(audio)


class Main(unittest.TestCase):
    def test_the_page_in_the_language_the_address_asks_for(self):
        with tempfile.TemporaryDirectory() as tmp:
            page, czech = Path(tmp) / "app" / "index.html", Path(tmp) / "cs" / "app" / "index.html"
            for p in (page, czech):
                p.parent.mkdir(parents=True)
                p.write_text(str(p))
            self.assertEqual(waveglass.page_in(page, "/?f=98&lang=cs"), czech)
            for url in ("/", "/?lang=en", "/?lang=de", "/?lang=../cs", "/?lang="):
                self.assertEqual(waveglass.page_in(page, url), page, url)

    def test_page_serves_the_app_by_default(self):
        """The root serves the radio (dist/app/index.html); dist/index.html is the landing."""
        seen = {}

        class Stop(Exception):
            pass

        def handler(radio, page):
            seen["page"] = page
            raise Stop

        saved = (sys.argv, os.environ.pop("WAVEGLASS_PAGE", None), waveglass.Radio, waveglass.make_handler)
        sys.argv = ["waveglass.py", "--device", "driver=sim"]
        waveglass.Radio = lambda device: device
        waveglass.make_handler = handler
        try:
            with self.assertRaises(Stop):
                waveglass.main()
        finally:
            sys.argv, page, waveglass.Radio, waveglass.make_handler = saved
            if page is not None:
                os.environ["WAVEGLASS_PAGE"] = page
        self.assertEqual(Path(seen["page"]), ROOT / "dist" / "app" / "index.html")


if __name__ == "__main__":
    unittest.main()
