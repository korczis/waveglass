"""Bridges found by UDP broadcast: a radio bridge announces itself, a web server listens and keeps a table.

Both are opt-in. The beacon is server/bridge-beacon.schema.json. A beacon is untrusted input: it is
read only up to a size, must match its schema, enters a table of bounded length and leaves it soon
after the last one. It says on which port the bridge answers and never where: the address is the
datagram's own source. That source can be forged, so an entry of the table is a claim and not yet a
bridge: gateway.py asks the machine there who it is before it lists it, and nothing here
authenticates a network.
"""

import json
import socket
import threading
import time

try:
    from .contract import ABOUT, BEACON, ContractError, check, schema
except ImportError:  # run as a script
    from contract import ABOUT, BEACON, ContractError, check, schema

PORT = 8074
BROADCAST = "255.255.255.255"
EVERY_S = 2.0
EXPIRE_S = 7.0     # three beacons lost in a row, and a little
SIZE_MAX = 1024    # bytes of a datagram
BRIDGES_MAX = 32   # a table no flood fills

SCHEMA = schema("bridge-beacon")


def beacon(about, port):
    """The datagram of a bridge that answers on `port`; ContractError for one no listener would take."""
    data = {"schema": BEACON, "port": port, **{k: about[k] for k in ABOUT}}
    raw = json.dumps(check(data, SCHEMA, "the beacon"), ensure_ascii=False, separators=(",", ":")).encode()
    if len(raw) > SIZE_MAX:
        raise ContractError(f"the beacon is {len(raw)} bytes, over {SIZE_MAX}")
    return raw


def read(raw):
    """The beacon in a datagram, or None for anything else."""
    if len(raw) > SIZE_MAX:
        return None
    try:
        return check(json.loads(raw), SCHEMA, "the beacon")
    except (ValueError, RecursionError):  # not UTF-8, not JSON, not a beacon
        return None


class Announcer:
    """Sends the beacon every EVERY_S until stop()."""

    def __init__(self, about, port, to=(BROADCAST, PORT), every=EVERY_S):
        self.raw, self.to, self.every = beacon(about, port), to, every
        self.stopped = threading.Event()
        self.error = None
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        self.thread = threading.Thread(target=self._run, name="announcer", daemon=True)
        self.thread.start()

    def _run(self):
        while True:
            try:
                self.sock.sendto(self.raw, self.to)
                self.error = None
            except OSError as exc:  # no network now: said once, tried again at the next beat
                if self.error is None:
                    print(f"waveglass: the beacon was not sent: {exc}", flush=True)
                self.error = exc
            if self.stopped.wait(self.every):
                break
        self.sock.close()

    def stop(self):
        self.stopped.set()
        self.thread.join()


class Table:
    """The bridges heard lately, the first heard first."""

    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.Lock()
        self.seen = {}

    def _expire(self):
        now = self.clock()
        self.seen = {k: e for k, e in self.seen.items() if now - e["at"] <= EXPIRE_S}

    def hear(self, raw, address):
        """One datagram from `address`; True when it is a bridge's and the table took it."""
        b = read(raw)
        if b is None:
            return False
        with self.lock:
            self._expire()
            known = self.seen.get(b["id"])
            if known is None and len(self.seen) >= BRIDGES_MAX:
                return False
            if known and known["address"] != address:
                return False  # an id belongs to whoever announced it first, until it falls silent
            if known:
                known.update(beacon=b, at=self.clock())
            else:
                self.seen[b["id"]] = {"beacon": b, "address": address, "at": self.clock()}
            return True

    def bridges(self):
        """[{"beacon", "address", "age"}], the first heard first."""
        with self.lock:
            self._expire()
            now = self.clock()
            return [{"beacon": e["beacon"], "address": e["address"], "age": now - e["at"]} for e in self.seen.values()]


class Listener:
    """Feeds a Table from the beacons that arrive on `port` until stop()."""

    def __init__(self, table, port=PORT, addr=""):
        self.table = table
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        # several web servers of one machine may listen, each hearing every broadcast
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        self.sock.bind((addr, port))
        self.sock.settimeout(0.5)
        self.port = self.sock.getsockname()[1]
        self.stopped = threading.Event()
        self.thread = threading.Thread(target=self._run, name="listener", daemon=True)
        self.thread.start()

    def _run(self):
        while not self.stopped.is_set():
            try:
                raw, (address, _port) = self.sock.recvfrom(SIZE_MAX + 1)
            except OSError:  # nothing within the timeout, or the network went away for a moment
                continue
            self.table.hear(raw, address)
        self.sock.close()

    def stop(self):
        self.stopped.set()
        self.thread.join()
