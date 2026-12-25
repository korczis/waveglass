"""waveglass: a browser window onto a software-defined radio, and a WFM, NFM and AM receiver.

One shared radio worker opens the device when the first viewer or listener connects and releases
it a few seconds after the last one leaves, so other SDR software can use the device otherwise.
Receive only: no code path transmits.

  GET  /                  the page
  GET  /healthz           the process answers
  GET  /readyz            the radio is present (and, while streaming, delivering frames)
  GET  /api/status        device, services, versions, worker state, limits, revision
  GET  /api/params        current tuning
  GET  /api/dsp-chain     the receiver's DSP stages and the algoglyph plate explaining each
  GET  /api/entities      every entity of the site, each with its page (server/entities.json)
  POST /api/tune          change tuning (validated; shared: last change wins; token if configured)
  GET  /api/spectrum      the latest frame (frame/1), for scripts and agents
  GET  /api/stream        Server-Sent Events, one frame/1 JSON per event, about 10 per second
  GET  /api/audio         the channel at `listen`, demodulated in `mode`, 48 kHz stereo PCM (audio/L16, L then R), while connected
  GET  /api/iq            the channel at `listen` itself, 400 kS/s little-endian 16-bit I and Q, for a receiver in the browser
  GET  /openapi.json      this API, described
"""

import argparse
import json
import os
import platform
import queue
import re
import subprocess
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import numpy as np

HERE = Path(__file__).resolve().parent
try:
    from . import dsp, fm, stations
except ImportError:  # run as a script
    import dsp
    import fm
    import stations

SCHEMA = "frame/1"
SAMPLE_RATES = (2_000_000, 4_000_000, 8_000_000, 10_000_000, 16_000_000, 20_000_000)
FFT_SIZES = (1024, 2048, 4096, 8192, 16384)
FREQ_MIN, FREQ_MAX = 1_000_000, 6_000_000_000
DEFAULTS = {"freq": 98_000_000, "rate": 8_000_000, "lna": 24, "vga": 20, "amp": False,
            "fft": 4096, "listen": 0, "deemph": 50, "mode": "wfm", "blend": True, "stereo": True,
            "width": fm.MODES["wfm"]["bandwidth"]}
FRAME_INTERVAL = 0.1
IDLE_RELEASE_S = 3.0
TUNE_PER_SECOND = 20  # a knob turned by hand; the page coalesces to about 8 per second
RETRY_S = 2.0
SILENT_S = 3.0  # a radio that sends no sample for this long is gone (unplugged): reported, then retried
IQ_BLOCK = fm.IQ_RATE // 50 * 4  # 20 ms of the channel's IQ, in bytes
IQ_STALL_S = 10  # no IQ for this long ends /api/iq (opening the device takes about 1 s)
SERVICES = tuple(s for s in os.environ.get("WAVEGLASS_SERVICES", "waveglass").split(",") if s)


class ParamError(ValueError):
    pass


def validate_params(update, current=None):
    """Merge `update` into `current` (or DEFAULTS) and return the validated result."""
    out = dict(current or DEFAULTS)
    update = update or {}
    if "mode" in update and update["mode"] != out["mode"] and "width" not in update:
        # another mode's width means nothing here: start from the new mode's own
        out["width"] = fm.MODES.get(update["mode"], {}).get("bandwidth", out["width"])
    for key, value in update.items():
        if key not in DEFAULTS:
            raise ParamError(f"unknown parameter: {key}")
        if key == "mode":
            if value not in fm.MODES:
                raise ParamError(f"mode must be one of {tuple(fm.MODES)}")
            out[key] = value
            continue
        if key in ("amp", "blend", "stereo"):
            if not isinstance(value, bool):
                raise ParamError(f"{key} must be true or false")
            out[key] = value
            continue
        try:
            num = int(round(float(value)))
        except (TypeError, ValueError):
            raise ParamError(f"{key} must be a number") from None
        if key == "freq" and not FREQ_MIN <= num <= FREQ_MAX:
            raise ParamError(f"freq must be within {FREQ_MIN}..{FREQ_MAX} Hz")
        if key == "rate" and num not in SAMPLE_RATES:
            raise ParamError(f"rate must be one of {SAMPLE_RATES}")
        if key == "fft" and num not in FFT_SIZES:
            raise ParamError(f"fft must be one of {FFT_SIZES}")
        if key == "lna" and num not in range(0, 41, 8):
            raise ParamError("lna must be 0..40 in steps of 8 dB")
        if key == "vga" and num not in range(0, 63, 2):
            raise ParamError("vga must be 0..62 in steps of 2 dB")
        if key == "deemph" and num not in (50, 75):
            raise ParamError("deemph must be 50 (Europe) or 75 (Americas) microseconds")
        out[key] = num
    try:
        out["width"] = fm.check_width(out["mode"], out["width"])
    except ValueError as e:
        raise ParamError(str(e)) from None
    if out["listen"]:
        half = out["rate"] / 2 * 0.9
        if abs(out["listen"] - out["freq"]) > half:
            if "listen" in update:
                raise ParamError("listen must lie inside the tuned band (centre ± 45% of the span)")
            out["listen"] = 0  # a retune left the channel behind: stop listening
    return out


def open_device(args):
    if args.startswith("driver=sim"):
        import sim
        return sim.SimDevice(paced=True), sim.SOAPY_SDR_RX, sim.SOAPY_SDR_CF32
    import SoapySDR
    from SoapySDR import SOAPY_SDR_CF32, SOAPY_SDR_RX
    return SoapySDR.Device(args), SOAPY_SDR_RX, SOAPY_SDR_CF32


class Hub:
    """A set of bounded subscriber queues; slow subscribers lose their oldest items."""

    def __init__(self, size):
        self.size = size
        self.subs = set()
        self.lock = threading.Lock()

    def add(self):
        q = queue.Queue(maxsize=self.size)
        with self.lock:
            self.subs.add(q)
        return q

    def remove(self, q):
        with self.lock:
            self.subs.discard(q)

    def __len__(self):
        return len(self.subs)

    def publish(self, item):
        with self.lock:
            subs = list(self.subs)
        for q in subs:
            try:
                q.put_nowait(item)
            except queue.Full:
                try:
                    q.get_nowait()
                    q.put_nowait(item)
                except (queue.Empty, queue.Full):
                    pass


class Radio:
    """The shared radio worker."""

    def __init__(self, device_args="driver=hackrf"):
        self.device_args = device_args
        self.simulated = device_args.startswith("driver=sim")
        self.params = dict(DEFAULTS)
        self.lock = threading.Lock()
        self.frames = Hub(4)
        self.audio = Hub(64)
        self.iq = Hub(128)  # 20 ms blocks: 2.5 s before a slow reader loses its oldest
        self.thread = None
        self.dirty = set()
        self.last_frame = None
        self.tunes = []
        self.stations = stations.Stations()
        self.scout = stations.Scout(self.stations) if os.environ.get("WAVEGLASS_SCOUT", "1") != "0" else None
        self.state = {"streaming": False, "frames": 0, "overflows": 0, "error": None,
                      "since": None, "audio_seconds": 0.0, "iq_seconds": 0.0}

    def _ensure_running(self):
        with self.lock:
            if self.thread is None or not self.thread.is_alive():
                self.thread = threading.Thread(target=self._run, name="radio", daemon=True)
                self.thread.start()

    def watch(self):
        q = self.frames.add()
        self._ensure_running()
        return q

    def listen(self):
        q = self.audio.add()
        self._ensure_running()
        return q

    def take_iq(self):
        q = self.iq.add()
        self._ensure_running()
        return q

    def tune(self, update):
        now = time.monotonic()
        with self.lock:
            self.tunes = [t for t in self.tunes if now - t < 1.0]
            if len(self.tunes) >= TUNE_PER_SECOND:
                raise ParamError(f"too many tunes: at most {TUNE_PER_SECOND} per second")
            new = validate_params(update, self.params)
            self.tunes.append(now)
            self.dirty |= {k for k in new if new[k] != self.params[k]}
            self.params = new
            return dict(new)

    def _run(self):
        dev = stream = None
        idle_since = None
        demod = None
        demod_key = None
        chan = chan_key = None
        held = b""  # the channel's IQ not yet sent: less than one block of IQ_BLOCK bytes
        try:
            dev, RX, CF32 = open_device(self.device_args)
            with self.lock:
                p = dict(self.params)
                self.dirty.clear()
            self._configure(dev, p, RX)
            stream = dev.setupStream(RX, CF32)
            dev.activateStream(stream)
            self.state.update(streaming=True, error=None, since=time.time(), frames=0, overflows=0, retries=0)
            win = dsp.window(p["fft"])
            chunk = np.empty(p["fft"] * 8, np.complex64)
            next_frame = heard = time.monotonic()
            while True:
                with self.lock:
                    busy = len(self.frames) + len(self.audio) + len(self.iq)
                    dirty, self.dirty = self.dirty, set()
                    p = dict(self.params)
                if busy == 0:
                    idle_since = idle_since or time.monotonic()
                    if time.monotonic() - idle_since > IDLE_RELEASE_S:
                        break
                else:
                    idle_since = None
                if dirty & {"rate", "fft", "freq", "lna", "vga", "amp"}:
                    restart = bool(dirty & {"rate", "fft"})
                    if restart:
                        dev.deactivateStream(stream)
                    self._configure(dev, p, RX, dirty)
                    if restart:
                        win = dsp.window(p["fft"])
                        chunk = np.empty(p["fft"] * 8, np.complex64)
                        dev.activateStream(stream)
                sr = dev.readStream(stream, [chunk], len(chunk), timeoutUs=500_000)
                if sr.ret <= 0:
                    if sr.ret < 0:
                        self.state["overflows"] += 1
                    if time.monotonic() - heard > SILENT_S:
                        raise RuntimeError("the radio stopped sending samples")
                    continue
                heard = time.monotonic()
                block = chunk[:sr.ret]
                if self.scout and len(self.frames):
                    self.scout.offer(block, p["rate"], p["freq"])
                # FM: one shared demodulator for the listen channel, fed every sample
                # a new width goes to the running receiver; anything else builds another. The key holds
                # both frequencies: with their difference alone, a retune that keeps the offset would
                # keep the receiver, and show the last station's RDS name on the new frequency
                key = (p["rate"], p["freq"], p["listen"], p["mode"], p["deemph"], p["blend"],
                       p["stereo"]) if p["listen"] else None
                if len(self.audio) and key:
                    if key != demod_key:
                        demod, demod_key = fm.Demod(p["rate"], p["listen"] - p["freq"], *key[3:], width=p["width"]), key
                    elif demod.width != p["width"]:
                        demod.set_width(p["width"])
                    pcm = fm.to_frames(demod.process(block))
                    if len(pcm):
                        self.state["audio_seconds"] += len(pcm) / fm.AUDIO_RATE
                        self.audio.publish(fm.to_pcm16(pcm))
                else:
                    demod = demod_key = None
                # the channel itself, for receivers in browsers; a retune starts another
                ckey = (p["rate"], p["freq"], p["listen"]) if p["listen"] else None
                if len(self.iq) and ckey:
                    if ckey != chan_key:
                        chan, chan_key, held = fm.Channel(p["rate"], p["listen"] - p["freq"]), ckey, b""
                    held += chan.process(block)
                    # whole 20 ms blocks, whatever the radio's read size: the queue's length
                    # is then its age, and a slow reader loses the oldest 20 ms at a time
                    while len(held) >= IQ_BLOCK:
                        self.state["iq_seconds"] += IQ_BLOCK / 4 / fm.IQ_RATE
                        self.iq.publish(held[:IQ_BLOCK])
                        held = held[IQ_BLOCK:]
                else:
                    chan = chan_key = None
                    held = b""
                now = time.monotonic()
                if now < next_frame or sr.ret < p["fft"]:
                    continue
                next_frame = now + FRAME_INTERVAL
                usable = (sr.ret // p["fft"]) * p["fft"]
                blocks = block[:usable].reshape(-1, p["fft"])
                db = dsp.decimate_bins(dsp.power_spectrum_db(blocks, win))
                self.state["frames"] += 1
                quality = demod.quality() if demod is not None else {}
                if quality.get("rds"):
                    self.stations.hear(p["listen"], quality["rds"])
                on_air = self.stations.within(p["freq"] - p["rate"] / 2, p["freq"] + p["rate"] / 2)
                frame = {
                    "schema": SCHEMA, "t": time.time(), "seq": self.state["frames"],
                    "freq": p["freq"], "rate": p["rate"], "fft": p["fft"], "bins": int(db.shape[0]),
                    "rbw": p["rate"] / p["fft"], "averages": int(blocks.shape[0]),
                    "gain": {"lna": p["lna"], "vga": p["vga"], "amp": p["amp"]},
                    "listen": p["listen"], "mode": p["mode"], "simulated": self.simulated,
                    "channel": {"db": demod.level_db, "bandwidth": demod.width,
                                **quality}
                    if demod is not None else None,
                    "floor": round(float(np.median(db)), 1),
                    "peaks": stations.named(dsp.find_peaks(db, p["freq"], p["rate"]), on_air),
                    "stations": on_air,
                    "db": np.round(db, 1).tolist(),
                }
                if self.scout:
                    # the tuned station is the main receiver's only while somebody listens
                    self.scout.look(frame, p["listen"] if demod is not None else 0)
                self.last_frame = frame
                self.frames.publish(json.dumps(frame))
        except Exception as exc:  # reported to viewers, then retried every RETRY_S while anyone is here
            self.state["error"] = f"{type(exc).__name__}: {exc}"
            self.state["retries"] = self.state.get("retries", 0) + 1
            self.frames.publish(json.dumps({"schema": SCHEMA, "error": self.state["error"]}))
        finally:
            if stream is not None:
                try:
                    dev.deactivateStream(stream)
                    dev.closeStream(stream)
                except Exception:
                    pass
            dev = None
            self.state.update(streaming=False)
            with self.lock:
                self.thread = None
                again = (len(self.frames) + len(self.audio) + len(self.iq)) > 0
            if again and self.state["error"] is None:
                self._ensure_running()
            elif again:  # the radio failed: try again while someone still watches or listens
                timer = threading.Timer(RETRY_S, self._ensure_running)
                timer.daemon = True
                timer.start()

    @staticmethod
    def _configure(dev, p, rx, keys=None):
        keys = keys or set(p)
        if "rate" in keys:
            dev.setSampleRate(rx, 0, p["rate"])
            dev.setBandwidth(rx, 0, p["rate"] * 0.75)
        if "freq" in keys:
            dev.setFrequency(rx, 0, p["freq"])
        if "lna" in keys:
            dev.setGain(rx, 0, "LNA", p["lna"])
        if "vga" in keys:
            dev.setGain(rx, 0, "VGA", p["vga"])
        if "amp" in keys:
            dev.setGain(rx, 0, "AMP", 14 if p["amp"] else 0)


def _run_cmd(args):
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


_DEVICES = {"at": 0.0, "list": [], "looking": None}
_DEVICES_LOCK = threading.Lock()


def _look_for_devices(device_args):
    try:
        import SoapySDR
        found = SoapySDR.Device.enumerate(device_args)
        _DEVICES["list"] = [{k: str(d[k]) for k in ("driver", "label", "serial", "version") if k in d}
                            for d in found]
    except Exception as exc:
        _DEVICES["list"] = [{"error": str(exc)}]
    _DEVICES["at"] = time.time()


def devices(radio, wait=0.3):
    """The devices last seen. Looking takes SoapySDR seconds while the radio is missing, so one
    thread looks, at most every 10 s, and a caller waits `wait` seconds for it, not to its end."""
    if radio.simulated:
        return [{"driver": "sim", "label": "Simulated radio (sim/stations.json)"}]
    with _DEVICES_LOCK:
        look = _DEVICES["looking"]
        if time.time() - _DEVICES["at"] > 10 and not (look and look.is_alive()):
            look = _DEVICES["looking"] = threading.Thread(
                target=_look_for_devices, args=(radio.device_args,), daemon=True)
            look.start()
    if look:
        look.join(wait)
    return _DEVICES["list"]


def revision():
    f = HERE.parent / "REVISION"
    return f.read_text().strip() if f.exists() else os.environ.get("WAVEGLASS_REVISION", "dev")


def status(radio):
    libhackrf = _run_cmd(["hackrf_info"]).splitlines()[:2] if not radio.simulated else []
    return {
        "name": "waveglass",
        "revision": revision(),
        "station": os.environ.get("WAVEGLASS_STATION") or platform.node(),
        "kernel": platform.release(),
        "simulated": radio.simulated,
        "devices": devices(radio),
        "services": {s: _run_cmd(["systemctl", "is-active", s]) or "unknown" for s in SERVICES}
        if not radio.simulated else {},
        "versions": {"libhackrf": next((line.split(":", 1)[1].strip() for line in libhackrf
                                        if line.startswith("libhackrf")), "")},
        "radio": dict(radio.state, viewers=len(radio.frames), listeners=len(radio.audio),
                      iq_listeners=len(radio.iq)),
        "params": radio.params,
        "limits": {"rates": SAMPLE_RATES, "ffts": FFT_SIZES, "freq": [FREQ_MIN, FREQ_MAX],
                   "audio_rate": fm.AUDIO_RATE, "audio_channels": 2, "iq_rate": fm.IQ_RATE,
                   "tunes_per_second": TUNE_PER_SECOND,
                   "modes": {k: dict(v) for k, v in fm.MODES.items()}},
        "tune_needs_token": bool(os.environ.get("WAVEGLASS_TOKEN")),
    }


def openapi():
    return json.loads((HERE / "openapi.json").read_text())


def page_in(page_path, url):
    """The radio's page in the language `url` asks for: ?lang=cs is dist/cs/app/index.html beside
    dist/app/index.html, where the build wrote it; any other language, or none, is the page itself."""
    page = Path(page_path)
    lang = parse_qs(urlsplit(url).query).get("lang", [""])[0]
    other = page.parent.parent / lang / page.parent.name / page.name
    return other if re.fullmatch(r"[a-z]{2}", lang) and other.is_file() else page


def make_handler(radio, page_path):
    token = os.environ.get("WAVEGLASS_TOKEN", "")

    class Handler(BaseHTTPRequestHandler):
        server_version = "waveglass/1"
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            pass

        def _send(self, code, body, ctype, extra=None):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def _json(self, code, obj):
            self._send(code, json.dumps(obj).encode(), "application/json")

        def do_GET(self):
            path = self.path.split("?", 1)[0]
            if path in ("/", "/index.html"):
                self._send(200, page_in(page_path, self.path).read_bytes(), "text/html; charset=utf-8")
            elif path == "/rhai.wasm" and (Path(page_path).parent / "rhai.wasm").is_file():
                self._send(200, (Path(page_path).parent / "rhai.wasm").read_bytes(), "application/wasm")
            elif path == "/healthz":
                self._json(200, {"ok": True})
            elif path == "/readyz":
                devs = devices(radio, wait=20)
                fresh = (radio.last_frame is not None and time.time() - radio.last_frame["t"] < 5)
                present = bool(devs) and "error" not in devs[0]
                ok = fresh if radio.state["streaming"] else present
                self._json(200 if ok else 503, {"ok": ok, "device": devs[0] if devs else None,
                                                "streaming": radio.state["streaming"]})
            elif path == "/api/status":
                self._json(200, status(radio))
            elif path == "/api/params":
                self._json(200, radio.params)
            elif path == "/api/spectrum":
                self._spectrum()
            elif path == "/openapi.json":
                self._json(200, openapi())
            elif path == "/api/dsp-chain":
                self._json(200, json.loads((HERE / "algoglyph-plates.json").read_text()))
            elif path == "/api/bands":
                self._json(200, json.loads((HERE / "bands.json").read_text()))
            elif path == "/api/entities":
                self._json(200, json.loads((HERE / "entities.json").read_text()))
            elif path == "/api/stream":
                self._events()
            elif path == "/api/audio":
                self._audio()
            elif path == "/api/iq":
                self._iq()
            else:
                self._json(404, {"error": "not found"})

        def do_POST(self):
            if self.path.split("?", 1)[0] != "/api/tune":
                self._json(404, {"error": "not found"})
                return
            length = min(int(self.headers.get("Content-Length", 0)), 4096)
            raw = self.rfile.read(length) if length else b""
            if token and self.headers.get("Authorization", "") != f"Bearer {token}":
                self._json(401, {"error": "tuning needs the bearer token"})
                return
            try:
                update = json.loads(raw or b"{}")
                if not isinstance(update, dict):
                    raise ParamError("body must be a JSON object")
                self._json(200, radio.tune(update))
            except (ParamError, json.JSONDecodeError) as exc:
                self._json(429 if "too many" in str(exc) else 400, {"error": str(exc)})

        def _spectrum(self):
            q = radio.watch()  # make sure the radio runs, then wait for a fresh frame
            try:
                payload = q.get(timeout=10)
                self._send(200, payload.encode(), "application/json")
            except queue.Empty:
                self._json(503, {"error": "no frame within 10 s", "radio": radio.state})
            finally:
                radio.frames.remove(q)

        def _stream_headers(self, ctype):
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Accel-Buffering", "no")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True

        def _events(self):
            self._stream_headers("text/event-stream")
            q = radio.watch()
            try:
                while True:
                    try:
                        self.wfile.write(b"data: " + q.get(timeout=5).encode() + b"\n\n")
                    except queue.Empty:
                        self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
            except OSError:
                pass
            finally:
                radio.frames.remove(q)

        def _audio(self):
            self._stream_headers(f"audio/L16; rate={fm.AUDIO_RATE}; channels=2")
            q = radio.listen()
            try:
                while True:
                    try:
                        self.wfile.write(q.get(timeout=5))
                    except queue.Empty:
                        self.wfile.write(b"\x00\x00" * 100)  # keep the connection alive
                    self.wfile.flush()
            except OSError:
                pass
            finally:
                radio.audio.remove(q)

        def _iq(self):
            self._stream_headers("application/octet-stream")
            q = radio.take_iq()
            try:
                # no keepalive: zeros would be demodulated as signal. A radio that delivers no
                # IQ for IQ_STALL_S ends the stream, and the page says the stream ended.
                while True:
                    self.wfile.write(q.get(timeout=IQ_STALL_S))
                    self.wfile.flush()
            except (OSError, queue.Empty):
                pass
            finally:
                radio.iq.remove(q)

    return Handler


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--addr", default=os.environ.get("WAVEGLASS_ADDR", "127.0.0.1"),
                    help="address to listen on; several separated by commas")
    ap.add_argument("--port", type=int, default=int(os.environ.get("WAVEGLASS_PORT", "8073")))
    ap.add_argument("--page", default=os.environ.get("WAVEGLASS_PAGE", str(HERE.parent / "dist" / "app" / "index.html")),
                    help="the page served at /: the radio (dist/app/index.html), not the landing")
    ap.add_argument("--device", default=os.environ.get("WAVEGLASS_DEVICE", "driver=hackrf"),
                    help="SoapySDR device arguments, or driver=sim for the simulated radio")
    args = ap.parse_args()
    radio = Radio(args.device)
    handler = make_handler(radio, args.page)
    servers = []
    for addr in [a.strip() for a in args.addr.split(",") if a.strip()]:
        server = ThreadingHTTPServer((addr, args.port), handler)
        server.daemon_threads = True
        servers.append(server)
        print(f"waveglass on http://{addr}:{args.port} ({args.device})", flush=True)
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    servers[0].serve_forever()


if __name__ == "__main__":
    main()
