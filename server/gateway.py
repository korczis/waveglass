"""The web server's way to radios elsewhere: each bridge as a contract.RadioPort, over its HTTP API.

Gateway is the contract.Directory of a web server without a radio. It reaches two kinds of bridge
and no other address: those of its configuration, and those discovery.py hears. A bridge that does
not answer is Absent, with a sentence that says so.
"""

import http.client
import json
import threading
import time
from contextlib import closing
from urllib.parse import urlsplit

try:
    from .contract import ABOUT, BEACON, FRAME, Absent, Busy, ContractError, Denied, ParamError, check, schema
except ImportError:  # run as a script
    from contract import ABOUT, BEACON, FRAME, Absent, Busy, ContractError, Denied, ParamError, check, schema

CONNECT_S = 3
READ_S = 15          # past a bridge's own word of silence, every 5 s
READY_S = 25         # a bridge looks for its device for up to 20 s
ASK_S = 5            # how often a configured bridge is asked who it is
ANSWER_MAX = 1 << 20  # bytes of an answer or of one frame
REFUSALS = {400: ParamError, 401: Denied, 429: Busy}
PATHS = {"frames": "/api/stream", "audio": "/api/audio", "iq": "/api/iq"}
BEACON_SCHEMA = schema("bridge-beacon")


class Bridge:
    """A radio behind the HTTP API at `base` (http://host:port or https://)."""

    def __init__(self, base, name):
        url = urlsplit(base)
        if url.scheme not in ("http", "https") or not url.hostname or url.path.strip("/") or url.query or url.username:
            raise ContractError(f"a bridge is http://host:port, not {base}")
        self.secure, self.host, self.port, self.name = url.scheme == "https", url.hostname, url.port, name

    def _ask(self, path, body=None, headers=None, wait=READ_S):
        """The connection and its answer, whose reads wait at most `wait` seconds."""
        kind = http.client.HTTPSConnection if self.secure else http.client.HTTPConnection
        conn = kind(self.host, self.port, timeout=CONNECT_S)
        try:
            conn.connect()
            conn.sock.settimeout(wait)
            conn.request("GET" if body is None else "POST", path, body, {"Connection": "close", **(headers or {})})
            return Answer(conn, conn.getresponse(), self.name)
        except (OSError, http.client.HTTPException) as exc:
            conn.close()
            raise self._silent() from exc

    def _silent(self):
        return Absent(f"the radio bridge {self.name} does not answer")

    def _json(self, path, also=(), **ask):
        """The object the bridge answers with; its refusal, raised as the radio itself raises it."""
        with closing(self._ask(path, **ask)) as answer:
            try:
                data = json.loads(answer.read())
            except (OSError, http.client.HTTPException, ValueError, RecursionError) as exc:
                raise self._silent() from exc
        if not isinstance(data, dict):
            raise self._silent()
        if answer.status != 200 and answer.status not in also:
            raise REFUSALS.get(answer.status, Absent)(str(data.pop("error", "") or self._silent()), **data)
        return data

    def about(self):
        """Who it says it is, held to the beacon's schema; ContractError for a server that is no bridge."""
        every = self._json("/api/bridges").get("bridges")
        if not isinstance(every, list) or len(every) != 1 or not isinstance(every[0], dict):
            raise ContractError(f"{self.name} is not one radio's server")
        about = {k: every[0].get(k) for k in ABOUT}
        check({"schema": BEACON, "port": 8073, **about}, BEACON_SCHEMA, self.name)
        return about

    def status(self):
        return self._json("/api/status")

    def tuning(self):
        return self._json("/api/params")

    def ready(self):
        why = self._json("/readyz", also=(503,), wait=READY_S)
        return why.get("ok") is True, why

    def snapshot(self):
        return json.dumps(self._json("/api/spectrum"))

    def tune(self, update, authorization=""):
        headers = {"Content-Type": "application/json", **({"Authorization": authorization} if authorization else {})}
        return self._json("/api/tune", body=json.dumps(update).encode(), headers=headers)

    def stream(self, kind):
        answer = self._ask(PATHS[kind])
        if answer.status != 200:
            answer.close()
            raise self._silent()
        answer.items = answer.frames() if kind == "frames" else answer.blocks()
        return answer


class Answer:
    """One answer of a bridge; as a stream, an iterator that ends when the bridge does and whose
    close() ends the connection to it, so the bridge knows that nobody listens."""

    def __init__(self, conn, res, name):
        self.conn, self.res, self.name, self.status = conn, res, name, res.status
        self.items = iter(())

    def read(self):
        raw = self.res.read(ANSWER_MAX + 1)
        if len(raw) > ANSWER_MAX:
            raise OSError(f"over {ANSWER_MAX} bytes")
        return raw

    def close(self):
        self.res.close()
        self.conn.close()

    def __iter__(self):
        return self

    def __next__(self):
        try:
            return next(self.items)
        except (OSError, http.client.HTTPException):
            raise StopIteration from None  # it fell silent or broke off: the stream ends here

    def blocks(self):
        while block := self.res.read1(1 << 16):  # what has come, at once
            yield block

    def frames(self):
        """The frames of an event stream: JSON text, and None for its keepalives."""
        while (line := self.res.readline(ANSWER_MAX)).endswith(b"\n"):  # one cut short is no frame
            if line.startswith(b"data: "):
                yield line[6:].decode("utf-8", "replace").rstrip("\r\n")
            elif line.startswith(b":"):
                yield None


class Configured:
    """A bridge of the configuration, asked every ASK_S who it is."""

    def __init__(self, base, n):
        self.id = f"configured-{n}"
        self.port = Bridge(base, f"{n}")
        self.about, self.online, self.at = None, False, None

    def ask(self):
        try:
            self.about = self.port.about()
            self.port.name = self.about["name"]
            self.online, self.at = True, time.monotonic()
        except (Absent, ContractError):
            self.online = False


class Gateway:
    """The bridges a web server without a radio reaches: the configured ones, then those heard."""

    def __init__(self, configured, table):
        self.configured = [Configured(base, n) for n, base in enumerate(configured, 1)]
        self.table = table
        self.stopped = threading.Event()
        for c in self.configured:
            threading.Thread(target=self._watch, args=(c,), name=c.id, daemon=True).start()

    def _watch(self, configured):
        while True:
            configured.ask()
            if self.stopped.wait(ASK_S):
                return

    def stop(self):
        self.stopped.set()

    def _known(self):
        """[(entry of bridges(), its Bridge)], the default first."""
        out = []
        for c in self.configured:
            about = c.about or {"name": f"bridge {c.port.name}", "driver": "", "device": "", "simulated": False,
                                "frame": FRAME, "tune_needs_token": False}
            seen = None if c.at is None else round(time.monotonic() - c.at, 1)
            out.append(({**about, "id": c.id, "source": "config", "online": c.online, "last_seen_s": seen},
                        c.port))
        same = {c.about["id"] for c in self.configured if c.about}  # heard as well as configured
        for e in self.table.bridges():
            b = e["beacon"]
            if b["id"] in same or any(b["id"] == entry["id"] for entry, _ in out):
                continue
            port = Bridge(f"http://{e['address']}:{b['port']}", b["name"])
            out.append(({**{k: b[k] for k in ABOUT}, "source": "beacon", "online": True,
                         "last_seen_s": round(e["age"], 1)}, port))
        return sorted(out, key=lambda pair: not pair[0]["online"])

    def bridges(self):
        return [entry for entry, _ in self._known()]

    def find(self, bridge):
        every = self._known()
        if not every:
            raise Absent("no radio bridge is known yet")
        found = next((pair for pair in every if bridge in ("", pair[0]["id"])), None)
        if found is None:
            raise Absent(f"no radio bridge {bridge} is known here")
        entry, port = found
        if entry["frame"] != FRAME:
            raise Absent(f"the radio bridge {entry['name']} sends {entry['frame']}, and this server reads {FRAME}")
        return port
