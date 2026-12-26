"""The rendezvous: where a page and a radio behind NAT find each other.

A radio (remote.py) asks here for callers and holds the question open; a page posts its WebRTC offer
for one radio and gets that radio's answer. Then the two talk to each other directly: no spectrum,
no audio and no tuning passes through here, and nothing is written down. It runs anywhere Python
does, from the standard library alone, and is meant for a small public host.

  GET  /healthz                 the process answers
  GET  /radios                  the radios waiting now (remote-radio.schema.json); ?covers=<MHz>,
                                ?mode=<wfm|nfm|am>, ?listen=all and ?simulated=0 keep those that can
  POST /radios/<id>/call        {"sdp", "proof"?} from a page; the radio's {"sdp", "proof"?}
  POST /radios/<id>/wait        from the radio, with its secret: what it says of itself, held until
                                somebody calls ({"call", "sdp", "proof"?}) or WAIT_S passed (204)
  POST /radios/<id>/answer      from the radio, with its secret: {"call", "sdp", "proof"?} or
                                {"call", "error"}

Only the radios of WAVEGLASS_RADIOS (id:sha256-of-its-secret, separated by commas) may wait here, so
nobody else can put a name on the public page. What a caller can cause is bounded: the size of a body,
the calls a radio has open and gets in a minute, and the requests held at once.
"""

import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from collections import deque
from contextlib import suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

try:
    from .contract import Absent, Busy, ContractError, Denied, ParamError, Refused, check, schema
except ImportError:  # run as a script
    from contract import Absent, Busy, ContractError, Denied, ParamError, Refused, check, schema

LISTED = "waveglass-rendezvous/1"
RADIO_SCHEMA = schema("remote-radio")
WAIT_S = 25          # a radio's question is held this long, under a proxy's own limit
ANSWER_S = 20        # a page waits this long for the radio's answer
SEEN_S = WAIT_S + 10  # a radio that has not asked for longer is gone
BODY_MAX = 32 * 1024
OPEN_MAX = 4         # calls one radio has not answered yet
PER_MINUTE = 30      # calls one radio gets
HELD_MAX = 80        # requests held at once
CODES = {ParamError: 400, Denied: 401, Busy: 429, Absent: 503}


class Seat:
    """One enrolled radio: what it said last, and who calls it."""

    def __init__(self, digest):
        self.digest = digest
        self.about, self.seen = None, float("-inf")
        self.calls = deque()     # called and not yet handed to the radio
        self.open = {}           # call id -> [event, answer]
        self.asking = 0          # which of its questions is the newest
        self.times = deque()     # when it was called, the last minute


class Desk:
    def __init__(self, enrolled, now=time.monotonic):
        self.seats = {}
        for item in filter(None, (e.strip() for e in enrolled.split(","))):
            radio, _, digest = item.partition(":")
            if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,31}", radio) or not re.fullmatch(r"[0-9a-f]{64}", digest):
                raise ValueError("WAVEGLASS_RADIOS is id:sha256-of-its-secret, separated by commas")
            self.seats[radio] = Seat(digest)
        self.now = now
        self.turn = threading.Condition()

    def radios(self, wants=None):
        """What the radios waiting now say of themselves, those that can do what `wants` asks."""
        wants = wants or {}
        with self.turn:
            here = [s.about for s in self.seats.values() if s.about and self.now() - s.seen < SEEN_S]
        try:
            at = float(wants["covers"]) if "covers" in wants else None
        except ValueError:
            raise ParamError("covers is a frequency in MHz") from None
        return [a for a in here
                if (at is None or a["covers"][0] <= at <= a["covers"][1])
                and wants.get("mode", a["modes"][0]) in a["modes"]
                and wants.get("listen", a["listen"]) == a["listen"]
                and not (wants.get("simulated") == "0" and a["simulated"])]

    def seat(self, radio, secret):
        """The seat of an enrolled radio that proves it is that one."""
        seat = self.seats.get(radio)
        given = hashlib.sha256(secret.encode()).hexdigest()
        if not hmac.compare_digest(given, seat.digest if seat else "0" * 64):
            raise Denied("no radio of that id and secret is enrolled here")
        return seat

    def wait(self, radio, secret, about):
        """The next caller of the radio, or None when none came in WAIT_S."""
        seat = self.seat(radio, secret)
        try:
            check(about, RADIO_SCHEMA, "the radio")
        except ContractError as exc:
            raise ParamError(str(exc)) from None
        if about["id"] != radio:
            raise ParamError("the radio says another id")
        with self.turn:
            seat.about, seat.seen = about, self.now()
            # a radio that started again, or whose connection broke, asks anew: its older question has
            # nobody behind it, and a caller handed to that one would be lost
            seat.asking += 1
            mine = seat.asking
            self.turn.notify_all()
            self.turn.wait_for(lambda: seat.calls or seat.asking != mine, WAIT_S)
            if seat.asking != mine:
                return None
            seat.seen = self.now()
            return seat.calls.popleft() if seat.calls else None

    def answer(self, radio, secret, said):
        seat = self.seat(radio, secret)
        with self.turn:
            waiting = seat.open.get(said.get("call"))
            if waiting:  # else the caller has left
                waiting[1] = said
                waiting[0].set()

    def call(self, radio, offer):
        """The radio's answer to a page's offer."""
        if not isinstance(offer.get("sdp"), str) or not offer["sdp"].startswith("v=0"):
            raise ParamError("a call carries an SDP offer")
        with self.turn:
            seat = self.seats.get(radio)
            now = self.now()
            if not seat or not seat.about or now - seat.seen >= SEEN_S:
                raise Absent("that radio is not here now")
            while seat.times and now - seat.times[0] > 60:
                seat.times.popleft()
            if len(seat.open) >= OPEN_MAX or len(seat.times) >= PER_MINUTE:
                raise Busy("many are calling that radio: try again in a minute")
            seat.times.append(now)
            name = secrets.token_hex(8)
            waiting = seat.open[name] = [threading.Event(), None]
            seat.calls.append({"call": name, "sdp": offer["sdp"], "proof": str(offer.get("proof", ""))[:128]})
            self.turn.notify_all()
        try:
            waiting[0].wait(ANSWER_S)
        finally:
            with self.turn:
                del seat.open[name]
                seat.calls = deque(c for c in seat.calls if c["call"] != name)
        said = waiting[1]
        if not said:
            raise Absent("that radio did not answer")
        if "error" in said:
            with self.turn:  # a radio that is full costs its next caller nothing
                with suppress(ValueError):
                    seat.times.remove(now)
            raise Busy(str(said["error"])[:200])
        return {"sdp": str(said.get("sdp", "")), "proof": str(said.get("proof", ""))[:128]}


def make_handler(desk):
    held = threading.BoundedSemaphore(HELD_MAX)

    class Handler(BaseHTTPRequestHandler):
        server_version = "waveglass-rendezvous/1"
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            pass  # who calls whom is nobody's record

        def _send(self, code, obj=None):
            body = b"" if obj is None else json.dumps(obj).encode()
            self.send_response(code)
            # any page may ask: the page is on another origin, and nothing here depends on cookies
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")
            self.send_header("Cache-Control", "no-store")
            if code != 204:
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _answer(self, work):
            if not held.acquire(blocking=False):
                self._send(429, {"error": "too many requests at once"})
                return
            try:
                said = work()
                self._send(204 if said is None else 200, said)
            except Refused as exc:
                self._send(CODES[type(exc)], {"error": str(exc)})
            except OSError:
                self.close_connection = True  # the reader left
            finally:
                held.release()

        def do_OPTIONS(self):
            self._send(204)

        def do_GET(self):
            url = urlsplit(self.path)
            if url.path == "/radios":
                wants = {k: v[0] for k, v in parse_qs(url.query).items()}
                self._answer(lambda: {"schema": LISTED, "radios": desk.radios(wants)})
            elif url.path in ("/", "/healthz"):
                self._send(200, {"ok": True, "what": "the rendezvous of waveglass", "radios": "/radios"})
            else:
                self._send(404, {"error": "not found"})

        def do_POST(self):
            found = re.fullmatch(r"/radios/([a-z0-9-]{1,32})/(call|wait|answer)", urlsplit(self.path).path)
            length = self.headers.get("Content-Length", "")
            if not found or not length.isdigit() or int(length) > BODY_MAX:
                self.close_connection = True  # its body is left unread
                self._send(404 if not found else 413, {"error": "not found" if not found else f"a body has a length, at most {BODY_MAX} bytes"})
                return
            try:
                body = json.loads(self.rfile.read(int(length)))
            except (ValueError, RecursionError):
                body = None
            if not isinstance(body, dict):
                self._send(400, {"error": "the body is a JSON object"})
                return
            radio, act = found.groups()
            secret = self.headers.get("Authorization", "").removeprefix("Bearer ")

            def work():
                if act == "call":
                    return desk.call(radio, body)
                if act == "wait":
                    return desk.wait(radio, secret, body)
                return desk.answer(radio, secret, body)
            self._answer(work)

    return Handler


def serve(argv=None):
    env = os.environ.get
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--addr", default=env("WAVEGLASS_ADDR", "0.0.0.0"))
    ap.add_argument("--port", type=int, default=int(env("PORT", "8075")))
    ap.add_argument("--radios", default=env("WAVEGLASS_RADIOS", ""), help="id:sha256-of-its-secret, separated by commas")
    args = ap.parse_args(argv)
    server = ThreadingHTTPServer((args.addr, args.port), make_handler(Desk(args.radios)))
    server.daemon_threads = True
    print(f"rendezvous on http://{args.addr}:{server.server_address[1]}", flush=True)
    return server


if __name__ == "__main__":
    serve().serve_forever()
