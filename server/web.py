"""The web server: the page, the HTTP API and its streams, over whatever radios it is given.

It knows no radio: a contract.Directory finds the one a request names (?bridge=<id>), the radio of
this process (Own) or a bridge elsewhere (gateway.Gateway), and every answer comes from its
contract.RadioPort. So it runs where there is no radio, no NumPy and no SoapySDR.

  GET  /                  the page
  GET  /healthz           the process answers
  GET  /readyz            the radio is present (and, while streaming, delivering frames)
  GET  /api/bridges       the radios this server reaches, the default one first
  GET  /api/status        device, services, versions, worker state, limits, revision
  GET  /api/params        current tuning
  GET  /api/dsp-chain     the receiver's DSP stages and the algoglyph plate explaining each
  GET  /api/bands         the bands as their scripts say (server/bands.json)
  GET  /api/protocols     the device protocols as their scripts say (server/protocols.json)
  GET  /api/entities      every entity of the site, each with its page (server/entities.json)
  POST /api/tune          change tuning (validated; shared: last change wins; token if configured)
  GET  /api/spectrum      the latest frame (frame/1), for scripts and agents
  GET  /api/stream        Server-Sent Events, one frame/1 JSON per event, about 10 per second; with ?smooth=1 about 30,
                          the ones between marked `between`: a spectrum to draw, with no peaks or stations
  GET  /api/audio         the channel at `listen`, demodulated in `mode`, 48 kHz stereo PCM (audio/L16, L then R), while connected
  GET  /api/iq            the channel at `listen` itself, 400 kS/s little-endian 16-bit I and Q, for a receiver in the browser
  GET  /openapi.json      this API, described
"""

import hmac
import ipaddress
import json
import re
from contextlib import closing
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

try:
    from .contract import FRAME, STREAMS, Absent, Busy, Denied, ParamError, Refused
except ImportError:  # run as a script
    from contract import FRAME, STREAMS, Absent, Busy, Denied, ParamError, Refused

HERE = Path(__file__).resolve().parent
CODES = {ParamError: 400, Denied: 401, Busy: 429, Absent: 503}
# The documents a server answers from its own files, whatever its radio.
DOCUMENTS = {"/openapi.json": "openapi.json", "/api/dsp-chain": "algoglyph-plates.json",
             "/api/entities": "entities.json", "/api/bands": "bands.json",
             "/api/protocols": "protocols.json"}
# One item of a stream as it goes out; None is the radio saying nothing, sent on so that a reader
# that left is noticed. The IQ has no such filler: zeros would be demodulated as signal.
def event(f):
    return b": keepalive\n\n" if f is None else b"data: " + f.encode() + b"\n\n"


WIRE = {"frames": event, "smooth": event,
        "audio": lambda b: b"\x00\x00" * 100 if b is None else b,
        "iq": lambda b: b}


class Own:
    """The directory of a server with its own radio."""

    def __init__(self, radio):
        self.radio = radio

    def health(self):
        """How the device fares, without asking it."""
        return {k: self.radio.state[k] for k in ("streaming", "error")}

    def bridges(self):
        return [{**self.radio.about(), "source": "self", "online": True, "last_seen_s": 0.0}]

    def find(self, bridge):
        if bridge not in ("", self.radio.about()["id"]):
            raise Absent(f"no radio bridge {bridge} is known here")
        return self.radio


def page_in(page_path, url):
    """The radio's page in the language `url` asks for: ?lang=cs is dist/cs/app/index.html beside
    dist/app/index.html, where the build wrote it; any other language, or none, is the page itself."""
    page = Path(page_path)
    lang = parse_qs(urlsplit(url).query).get("lang", [""])[0]
    other = page.parent.parent / lang / page.parent.name / page.name
    return other if re.fullmatch(r"[a-z]{2}", lang) and other.is_file() else page


def own_page(origin, host):
    """Whether a page of `origin` is one this server served, asked at `host`.

    The two agree for a page of a stranger's name too, once that name is pointed at this machine (DNS
    rebinding). A certificate rules that out, so https is enough. Over plain http the name must be one no
    stranger can own: an address, a name without a dot, .local, or .ts.net (Tailscale's own).
    """
    try:
        at = urlsplit(origin)
        name = at.hostname or ""
    except ValueError:
        return False
    if at.scheme not in ("http", "https") or at.netloc.lower() != host.lower():
        return False
    if at.scheme == "https" or "." not in name.strip(".") or name.endswith((".local", ".ts.net")):
        return True
    try:
        return bool(ipaddress.ip_address(name))
    except ValueError:
        return False


def make_handler(directory, page_path=None, origins=(), secret=""):
    """The request handler over `directory`; without a page (a bridge) `/` is not found.

    `origins` are the sites whose pages may read this server's answers and tune it from a browser.
    None is named by default, and then a browser keeps every other site out. With a `secret` (a worker of
    native/server/supervisor.rs) every request must carry it.
    """

    class Handler(BaseHTTPRequestHandler):
        server_version = "waveglass/1"
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            pass

        def end_headers(self):
            asks = self.headers.get("Origin", "") if self.headers else ""
            if origins:
                self.send_header("Vary", "Origin")
            if asks in origins:
                self.send_header("Access-Control-Allow-Origin", asks)
            super().end_headers()

        def parse_request(self):
            if not super().parse_request():
                return False
            if secret and not hmac.compare_digest(self.headers.get("X-Waveglass-Worker", "").encode(), secret.encode()):
                self.close_connection = True
                self._json(401, {"error": "this radio answers its own server only"})
                return False
            return True

        def do_OPTIONS(self):
            """A browser asks before another site's page sends a tune."""
            if self.headers.get("Origin", "") not in origins:
                self._json(403, {"error": "this site may not use this radio: --origins names those that may"})
                return
            self.send_response(204)
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Max-Age", "600")
            self.end_headers()

        def _send(self, code, body, ctype):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _json(self, code, obj):
            self._send(code, json.dumps(obj).encode(), "application/json")

        def _refuse(self, exc):
            self._json(CODES[type(exc)], {"error": str(exc), **exc.detail})

        def _bridge(self):
            return parse_qs(urlsplit(self.path).query).get("bridge", [""])[0][:64]

        def _radio(self):
            return directory.find(self._bridge())

        def do_GET(self):
            path, query = urlsplit(self.path)[2:4]
            smooth = parse_qs(query).get("smooth") == ["1"]
            streams = {"/api/stream": "smooth" if smooth else "frames", "/api/audio": "audio", "/api/iq": "iq"}
            try:
                if path in ("/", "/index.html") and page_path:
                    self._send(200, page_in(page_path, self.path).read_bytes(), "text/html; charset=utf-8")
                elif path == "/rhai.wasm" and page_path and (Path(page_path).parent / "rhai.wasm").is_file():
                    self._send(200, (Path(page_path).parent / "rhai.wasm").read_bytes(), "application/wasm")
                elif path == "/healthz":
                    self._json(200, {"ok": True, **(directory.health() if secret else {})})
                elif path == "/readyz":
                    ok, why = self._radio().ready()
                    self._json(200 if ok else 503, why)
                elif path == "/api/bridges":
                    self._json(200, self._bridges())
                elif path == "/api/status":
                    self._json(200, self._radio().status())
                elif path == "/api/params":
                    self._json(200, self._radio().tuning())
                elif path == "/api/spectrum":
                    self._send(200, self._radio().snapshot().encode(), "application/json")
                elif path in DOCUMENTS:
                    self._json(200, json.loads((HERE / DOCUMENTS[path]).read_text()))
                elif path in streams:
                    self._stream(streams[path])
                else:
                    self._json(404, {"error": "not found"})
            except Refused as exc:
                self._refuse(exc)

        def do_POST(self):
            if urlsplit(self.path).path != "/api/tune":
                self._json(404, {"error": "not found"})
                return
            length = min(int(self.headers.get("Content-Length", 0)), 4096)
            raw = self.rfile.read(length) if length else b""
            # a browser sends a plain POST for any site without asking first, and names the site; a program names none
            asks = self.headers.get("Origin", "")
            if asks and asks not in origins and not own_page(asks, self.headers.get("Host", "")):
                self._json(403, {"error": "this site may not tune this radio: --origins names those that may"})
                return
            try:
                self._json(200, self._radio().tune(json.loads(raw or b"{}"), self.headers.get("Authorization", "")))
            except Refused as exc:
                self._refuse(exc)
            except ValueError as exc:  # no JSON
                self._json(400, {"error": str(exc)})

        def _bridges(self):
            every = directory.bridges()
            default = every[0]["id"] if every else None
            chosen = self._bridge() or default
            return {"schema": "waveglass-bridges/1",
                    "bridges": [{**b, "default": b["id"] == default, "chosen": b["id"] == chosen} for b in every]}

        def _stream(self, kind):
            try:
                items = self._radio().stream(kind)
            except Absent as exc:
                if kind not in ("frames", "smooth"):
                    raise
                # an EventSource gives up on any other answer than a stream: told in one, it asks again
                items = (f for f in [json.dumps({"schema": FRAME, "error": str(exc)})])
            with closing(items):
                try:
                    self.send_response(HTTPStatus.OK)
                    self.send_header("Content-Type", STREAMS[kind])
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("X-Accel-Buffering", "no")
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.close_connection = True
                    for item in items:
                        self.wfile.write(WIRE[kind](item))
                        self.wfile.flush()
                except OSError:
                    pass  # the reader left

    return Handler
