"""The radio: one shared worker that owns the device, cuts its samples into frames and feeds the receivers.

It opens the device when the first viewer or listener arrives and releases it a few seconds after
the last one leaves, so other SDR software can use the device otherwise. Receive only: no code path
transmits. It knows no HTTP: Radio is a contract.RadioPort, and web.py or a script serves it.
"""

import hmac
import json
import os
import platform
import queue
import secrets
import subprocess
import threading
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
try:
    from . import dsp, fm, stations
    from .contract import FRAME, Absent, Busy, Denied, ParamError
    from .devices import Devices
    from .drivers import Driver, driver_of, number
except ImportError:  # run as a script
    import dsp
    import fm
    import stations
    from contract import FRAME, Absent, Busy, Denied, ParamError
    from devices import Devices
    from drivers import Driver, driver_of, number

FFT_SIZES = (1024, 2048, 4096, 8192, 16384)
# The tuning a radio starts with; its sample rate, gains and switches come from its record.
DEFAULTS = {"freq": 98_000_000, "fft": 4096, "listen": 0, "deemph": 50, "mode": "wfm", "blend": True, "stereo": True,
            "width": fm.MODES["wfm"]["bandwidth"]}
FRAME_INTERVAL = 0.1  # between two looks: frames with peaks, stations and devices
BETWEEN = 3  # frames of a smooth stream for each look, the look among them
SETTLE_S = 0.12  # after a retune the device's buffers still hold the old frequency: an RTL-SDR's one frame, measured
IDLE_RELEASE_S = 3.0
TUNE_PER_SECOND = 20  # a knob turned by hand; the page coalesces to about 8 per second
RETRY_S = 2.0
SILENT_S = 3.0  # a radio that sends no sample for this long is gone (unplugged): reported, then retried
IQ_BLOCK = fm.IQ_RATE // 50 * 4  # 20 ms of the channel's IQ, in bytes
QUIET_S = 5   # a stream with nothing to send says so this often, so a reader that left is noticed
SNAPSHOT_S = 10  # how long a request for one frame waits
IQ_STALL_S = 10  # no IQ for this long ends the stream (opening the device takes about 1 s)
SERVICES = tuple(s for s in os.environ.get("WAVEGLASS_SERVICES", "waveglass").split(",") if s)


def defaults(driver):
    return {**DEFAULTS, "rate": driver.record["default_rate"], **driver.defaults()}


def validate_params(update, current=None, driver=None):
    """Merge `update` into `current` (or the driver's defaults) and return the validated result."""
    driver = driver or Driver("hackrf")
    out = dict(current or defaults(driver))
    update = update or {}
    if "mode" in update and update["mode"] != out["mode"] and "width" not in update:
        # another mode's width means nothing here: start from the new mode's own
        out["width"] = fm.MODES.get(str(update["mode"]), {}).get("bandwidth", out["width"])
    rates, span = driver.record["rates"], driver.record["freq"]
    for key, value in update.items():
        if driver.takes(key):
            continue  # the front end, below
        if key not in DEFAULTS and key != "rate":
            raise ParamError(f"unknown parameter: {key}")
        if key == "mode":
            if value not in tuple(fm.MODES):
                raise ParamError(f"mode must be one of {tuple(fm.MODES)}")
            out[key] = value
            continue
        if key in ("blend", "stereo"):
            if not isinstance(value, bool):
                raise ParamError(f"{key} must be true or false")
            out[key] = value
            continue
        num = number(key, value)
        if key == "freq" and not span["min"] <= num <= span["max"]:
            raise ParamError(f"freq must be within {span['min']}..{span['max']} Hz")
        if key == "rate" and num not in rates:
            raise ParamError(f"rate must be one of {tuple(rates)}")
        if key == "fft" and num not in FFT_SIZES:
            raise ParamError(f"fft must be one of {FFT_SIZES}")
        if key == "deemph" and num not in (50, 75):
            raise ParamError("deemph must be 50 (Europe) or 75 (Americas) microseconds")
        out[key] = num
    out.update(driver.front_end(update, out))
    try:
        out["width"] = fm.check_width(out["mode"], out["width"])
    except ValueError as e:
        raise ParamError(str(e)) from None
    if out["listen"]:
        if abs(out["listen"] - out["freq"]) > fm.reach(out["rate"]):
            if "listen" in update:
                raise ParamError("listen must lie inside the tuned band (centre ± 45% of the span, and 190 kHz from its edge)")
            out["listen"] = 0  # a retune left the channel behind: stop listening
    return out


class Hub:
    """A set of bounded subscriber queues; slow subscribers lose their oldest items."""

    def __init__(self, size):
        self.size = size
        self.subs = set()
        self.lock = threading.Lock()

    def add(self, q=None):
        """A new subscriber's queue; `q` is one that already reads another hub."""
        q = q or queue.Queue(maxsize=self.size)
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
    """The shared radio worker, and what it offers a web server (contract.RadioPort)."""

    def __init__(self, device_args="driver=hackrf", bridge_id=""):
        self.device_args = device_args
        given = os.environ.get("WAVEGLASS_DRIVER_RECORD")
        self.driver = Driver(driver_of(device_args), record=json.loads(given) if given else None)
        self.simulated = self.driver.id == "sim"
        self.id = bridge_id or secrets.token_hex(4)  # says nothing of the machine
        self.token = os.environ.get("WAVEGLASS_TOKEN", "")
        self.params = defaults(self.driver)
        self.lock = threading.Lock()
        self.frames = Hub(4)
        self.between = Hub(12)  # spectra only to draw, for the readers of a smooth stream
        self.audio = Hub(64)
        self.iq = Hub(128)  # 20 ms blocks: 2.5 s before a slow reader loses its oldest
        self.thread = None
        self.last_frame = None
        self.tunes = []
        self.stations = stations.Stations()
        self.scout = stations.Scout(self.stations) if os.environ.get("WAVEGLASS_SCOUT", "1") != "0" else None
        self.devices = Devices()
        self.state = {"streaming": False, "frames": 0, "overflows": 0, "error": None,
                      "since": None, "audio_seconds": 0.0, "iq_seconds": 0.0}

    def _ensure_running(self):
        with self.lock:
            if self.thread is None or not self.thread.is_alive():
                self.thread = threading.Thread(target=self._run, name="radio", daemon=True)
                self.thread.start()

    def subscribe(self, hub, q=None):
        """A queue of `hub`'s items from now on, with the radio running; hub.remove(q) ends it."""
        q = hub.add(q)
        self._ensure_running()
        return q

    def about(self):
        name = os.environ.get("WAVEGLASS_STATION", "")[:64] or self.driver.label
        return {"id": self.id, "name": name, "driver": self.driver.id, "device": self.driver.label,
                "simulated": self.simulated, "frame": FRAME, "tune_needs_token": bool(self.token)}

    def status(self):
        return status(self)

    def tuning(self):
        return self.params

    def ready(self):
        devs = devices(self, wait=20)
        streaming = self.state["streaming"]
        fresh = self.last_frame is not None and time.time() - self.last_frame["t"] < 5
        present = bool(devs) and "error" not in devs[0]
        ok = fresh if streaming else present
        return ok, {"ok": ok, "device": devs[0] if devs else None, "streaming": streaming}

    def snapshot(self):
        q = self.subscribe(self.frames)  # make sure the radio runs, then wait for a fresh frame
        try:
            return q.get(timeout=SNAPSHOT_S)
        except queue.Empty:
            raise Absent(f"no frame within {SNAPSHOT_S} s", radio=self.state) from None
        finally:
            self.frames.remove(q)

    def stream(self, kind):
        """No item is made up: zeros in the IQ would be demodulated as signal. A radio that delivers
        no IQ for IQ_STALL_S ends that stream, and the page says the stream ended."""
        hub = self.frames if kind == "smooth" else getattr(self, kind)
        q = self.subscribe(hub, self.between.add() if kind == "smooth" else None)
        try:
            while True:
                try:
                    yield q.get(timeout=IQ_STALL_S if kind == "iq" else QUIET_S)
                except queue.Empty:
                    if kind == "iq":
                        return
                    yield None
        finally:
            hub.remove(q)
            self.between.remove(q)

    def tune(self, update, authorization=""):
        if self.token and not hmac.compare_digest(authorization.encode(), f"Bearer {self.token}".encode()):
            raise Denied("tuning needs the bearer token")
        if not isinstance(update, dict):
            raise ParamError("body must be a JSON object")
        now = time.monotonic()
        with self.lock:
            self.tunes = [t for t in self.tunes if now - t < 1.0]
            if len(self.tunes) >= TUNE_PER_SECOND:
                raise Busy(f"too many tunes: at most {TUNE_PER_SECOND} per second")
            new = validate_params(update, self.params, self.driver)
            self.tunes.append(now)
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
            dev, RX = self.driver.open(self.device_args)
            p = self.params
            self.driver.configure(dev, RX, p)
            stream = dev.setupStream(RX, self.driver.record["sample"]["stream"])
            dev.activateStream(stream)
            self.state.update(streaming=True, error=None, since=time.time(), frames=0, overflows=0, retries=0)
            look = dsp.Analyzer(p["fft"], self.driver.record["dc_spike"])
            chunk = np.empty(p["fft"] * 8, np.complex64)
            next_frame = heard = time.monotonic()
            drawn = 0  # frames since the last look
            while True:
                with self.lock:
                    busy = len(self.frames) + len(self.audio) + len(self.iq)
                    was, p = p, self.params
                if busy == 0:
                    idle_since = idle_since or time.monotonic()
                    if time.monotonic() - idle_since > IDLE_RELEASE_S:
                        break
                else:
                    idle_since = None
                if p is not was:
                    restart = (p["rate"], p["fft"]) != (was["rate"], was["fft"])
                    if restart:
                        dev.deactivateStream(stream)
                    self.driver.configure(dev, RX, p, was)
                    if p["freq"] != was["freq"]:
                        next_frame = time.monotonic() + SETTLE_S
                    if restart:
                        look = dsp.Analyzer(p["fft"], self.driver.record["dc_spike"])
                        chunk = np.empty(p["fft"] * 8, np.complex64)
                        dev.activateStream(stream)
                now = time.monotonic()  # before the read: a block asked for while the radio settles is the old frequency's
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
                if len(self.frames):
                    self.devices.offer(block, p["rate"], p["freq"])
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
                if now < next_frame or sr.ret < p["fft"]:
                    continue
                # on a grid, so that a block's length does not add to each interval
                smooth = BETWEEN if len(self.between) else 1
                next_frame = max(next_frame + FRAME_INTERVAL / smooth, now)
                seen = look.look(block, p["freq"], p["rate"])
                self.state["frames"] += 1
                drawn = (drawn + 1) % smooth
                if drawn:
                    self.between.publish(json.dumps({
                        "schema": FRAME, "between": True, "t": time.time(), "seq": self.state["frames"],
                        "freq": p["freq"], "rate": p["rate"], "bins": len(seen["db"]), "listen": p["listen"],
                        "mode": p["mode"], "simulated": self.simulated, "floor": seen["floor"], "peaks": [], "db": seen["db"]}))
                    continue
                quality = demod.quality() if demod is not None else {}
                if quality.get("rds"):
                    self.stations.hear(p["listen"], quality["rds"])
                named = self.stations.within(p["freq"] - p["rate"] / 2, p["freq"] + p["rate"] / 2)
                frame = {
                    "schema": FRAME, "t": time.time(), "seq": self.state["frames"],
                    "freq": p["freq"], "rate": p["rate"], "fft": p["fft"], "bins": len(seen["db"]),
                    "rbw": p["rate"] / p["fft"], "averages": seen["averages"],
                    "gain": {**p["gains"], **p["switches"]},
                    "listen": p["listen"], "mode": p["mode"], "simulated": self.simulated,
                    "channel": {"db": demod.level_db, "bandwidth": demod.width,
                                **quality}
                    if demod is not None else None,
                    "floor": seen["floor"],
                    "peaks": stations.named(seen["peaks"], named),
                    "stations": named,
                    "devices": self.devices.heard(p["rate"], p["freq"]),
                    "db": seen["db"],
                }
                if self.scout:
                    # the tuned station is the main receiver's only while somebody listens
                    self.scout.look(frame, p["listen"] if demod is not None else 0)
                self.last_frame = frame
                self.frames.publish(json.dumps(frame))
        except Exception as exc:  # reported to viewers, then retried every RETRY_S while anyone is here
            self.state["error"] = f"{type(exc).__name__}: {exc}"
            self.state["retries"] = self.state.get("retries", 0) + 1
            self.frames.publish(json.dumps({"schema": FRAME, "error": self.state["error"]}))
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
        return [{"driver": "sim", "label": radio.driver.label}]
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


def _version(library):
    lines = _run_cmd(library["command"]).splitlines()[:2]
    return next((line.split(":", 1)[1].strip() for line in lines if line.startswith(library["name"])), "")


def status(radio):
    library = radio.driver.record.get("library")
    return {
        "name": "waveglass",
        "revision": revision(),
        "station": os.environ.get("WAVEGLASS_STATION") or platform.node(),
        "kernel": platform.release(),
        "simulated": radio.simulated,
        "devices": devices(radio),
        "services": {s: _run_cmd(["systemctl", "is-active", s]) or "unknown" for s in SERVICES}
        if not radio.simulated else {},
        "driver": {"id": radio.driver.id, "label": radio.driver.label, "tested": radio.driver.record["tested"]},
        "versions": {library["name"]: _version(library)} if library else {},
        "radio": dict(radio.state, viewers=len(radio.frames), listeners=len(radio.audio),
                      iq_listeners=len(radio.iq)),
        "params": radio.params,
        "limits": {**radio.driver.limits(), "ffts": FFT_SIZES,
                   "audio_rate": fm.AUDIO_RATE, "audio_channels": 2, "iq_rate": fm.IQ_RATE,
                   "tunes_per_second": TUNE_PER_SECOND,
                   "modes": {k: dict(v) for k, v in fm.MODES.items()}},
        "tune_needs_token": bool(radio.token),
    }
