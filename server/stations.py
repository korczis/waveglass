"""The stations heard: what RDS said on each frequency, whoever listened to it.

One store per server, so every page, script and agent names the same stations. Two sources feed it:
the receiver someone listens to, and the scout, a second receiver that reads the RDS of the other
strong stations in the band the radio captures anyway. A name is a fact with a time, never a guess:
it counts once it has stood for CONFIRM_S, and a frequency nothing was read on has no name.
"""

import queue
import threading
import time

import numpy as np

try:
    from . import fm
except ImportError:  # run as a script
    import fm

BROADCAST_HZ = (87_500_000, 108_000_000)  # the band whose stations send RDS
STEP_HZ = 100_000         # broadcast channels stand on this raster
CONFIRM_S = 0.75          # a name stands this long before it counts: a misread one does not
NAMES_KEPT = 8            # a station that scrolls text through its name sends many
SCOUT_MARGIN_DB = 15.0    # RDS needs a signal this far above the noise floor
DWELL_S = 5.0             # how long the scout listens to one station, in the radio's own time
AGAIN_NAMED_S = 120.0     # when it returns to a station it has named
AGAIN_UNNAMED_S = 30.0    # and to one it could not read
SCOUT_RATE_MAX = 10_000_000  # above this the scout's receiver costs more than half a core


class Stations:
    """What was heard, by frequency."""

    def __init__(self):
        self.lock = threading.Lock()
        self.heard = {}

    def hear(self, hz, rds, now=None):
        """One reading of the RDS decoder on `hz`; True when the station has a confirmed name."""
        if not rds or not rds.get("pi"):
            return False
        now = time.time() if now is None else now
        with self.lock:
            s = self.heard.get(hz)
            if s is None or s["pi"] != rds["pi"]:  # another programme took the frequency
                s = self.heard[hz] = {"pi": rds["pi"], "pty": 0, "rt": "", "at": now, "names": {}, "last": None}
            gap = min(0.5, max(0.0, now - s["at"]))
            s["at"] = now
            s["pty"] = rds.get("pty") or s["pty"]
            s["rt"] = (rds.get("rt") or "").strip() or s["rt"]
            ps = (rds.get("ps") or "").strip()
            if ps:
                stood = s["names"].get(ps, 0.0) + (gap if s["last"] == ps else 0.0)
                s["names"][ps] = stood
                if len(s["names"]) > NAMES_KEPT:
                    del s["names"][min((n for n in s["names"] if n != ps), key=s["names"].get)]
            s["last"] = ps
            return self._name(s) is not None

    @staticmethod
    def _name(s):
        """The name that stood longest: a station that scrolls its text keeps the one it shows most."""
        name = max(s["names"], key=s["names"].get, default=None)
        return name if name is not None and s["names"][name] >= CONFIRM_S else None

    def at(self, hz):
        with self.lock:
            s = self.heard.get(hz)
            return None if s is None else {"hz": hz, "pi": s["pi"], "name": self._name(s), "pty": s["pty"],
                                           "rt": s["rt"], "at": round(s["at"], 1)}

    def within(self, low, high):
        """The stations heard between two frequencies, lowest first."""
        return [self.at(hz) for hz in sorted(h for h in list(self.heard) if low <= h <= high)]


def candidates(peaks, floor):
    """The broadcast channels worth reading, strongest first: a peak beside a stronger one is
    that station's own sideband."""
    out = []
    for p in sorted(peaks, key=lambda p: -p["db"]):
        hz = int(round(p["hz"] / STEP_HZ) * STEP_HZ)
        if (BROADCAST_HZ[0] <= hz <= BROADCAST_HZ[1] and p["db"] - floor >= SCOUT_MARGIN_DB
                and all(abs(hz - k) >= 2 * STEP_HZ for k in out)):
            out.append(hz)
    return out


class Scout:
    """Reads the RDS of stations nobody listens to, one at a time, in a thread of its own: the
    radio's thread only offers it blocks and never waits. A block it has no time for is lost to
    it, and to nobody else."""

    def __init__(self, stations):
        self.stations = stations
        self.blocks = queue.Queue(maxsize=8)
        self.tried = {}      # hz -> when the scout left it
        self.target = None   # (rate, centre, hz) it reads now
        self.thread = None
        self.lost = 0

    def choose(self, peaks, floor, rate, freq, listening, now=None):
        """The next station to read, or None: a new one first, then the one left longest ago."""
        now = time.time() if now is None else now
        if rate > SCOUT_RATE_MAX or rate % fm.COMPOSITE_RATE:
            return None
        due = []
        for hz in candidates(peaks, floor):
            if hz == listening or abs(hz - freq) > fm.reach(rate) or abs(hz - freq) < STEP_HZ:
                continue
            left = self.tried.get(hz)
            known = self.stations.at(hz)
            wait = AGAIN_NAMED_S if known and known["name"] else AGAIN_UNNAMED_S
            if left is None or now - left >= wait:
                due.append((left or 0.0, hz))
        return min(due, key=lambda d: d[0])[1] if due else None

    def look(self, frame, listening):
        """Once a frame, from the radio's thread: keep the target, or take the next."""
        t = self.target
        if t and t[:2] == (frame["rate"], frame["freq"]) and t[2] != listening:
            return
        hz = self.choose(frame["peaks"], frame["floor"], frame["rate"], frame["freq"], listening)
        self.target = (frame["rate"], frame["freq"], hz) if hz else None
        if hz and (self.thread is None or not self.thread.is_alive()):
            self.thread = threading.Thread(target=self._run, name="scout", daemon=True)
            self.thread.start()

    def offer(self, block, rate, freq):
        """One block of the radio's IQ, from its thread; copied, since the radio reuses it."""
        t = self.target
        if t and t[:2] == (rate, freq):
            try:
                self.blocks.put_nowait((t, np.array(block, np.complex64)))
            except queue.Full:
                self.lost += 1

    def _run(self):
        """The receiver lives and dies in this thread, as algoglyph's handles must."""
        demod = target = None
        heard = since = 0.0  # seconds of the radio's time, and when they began
        while True:
            try:
                t, block = self.blocks.get(timeout=3.0)
            except queue.Empty:
                return  # the radio stopped, or nothing is left to read
            if t != self.target:
                continue  # offered before the target moved on
            if t != target:
                demod, target, heard, since = fm.Demod(t[0], t[2] - t[1], "wfm"), t, 0.0, time.time()
            demod.process(block)
            heard += len(block) / t[0]
            known = self.stations.hear(t[2], demod.quality()["rds"], since + heard)
            if (known and self.stations.at(t[2])["rt"]) or heard >= DWELL_S:
                self.tried[t[2]] = time.time()
                demod = target = None
                if self.target == t:
                    self.target = None


def named(peaks, heard):
    """Peaks with the names of the stations they belong to."""
    near = {s["hz"]: s["name"] for s in heard if s["name"]}
    return [dict(p, name=near.get(int(round(p["hz"] / STEP_HZ) * STEP_HZ))) for p in peaks]
