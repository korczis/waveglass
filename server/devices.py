"""The devices heard: remotes and thermometers near a frequency of the protocol records.

All of it is Rust (native/devices.rs, through ctypes): this module only decides when the band can
hold such a device and hands the radio's blocks over in a thread of its own, so the radio never
waits. A block it has no time for is lost to it, and counted.
"""

import ctypes
import json
import queue
import threading
import time
from pathlib import Path

import numpy as np

try:
    from . import agdsp
except ImportError:  # run as a script
    import agdsp

RECORDS = Path(__file__).resolve().parent / "protocols.json"
RATE_MAX = 10_000_000  # above this the receiver costs more than half a core
WAITING = 32           # blocks kept for it before one is lost


class Devices:
    """One table for the server, whoever watches."""

    def __init__(self, records=None):
        self.records = json.loads(RECORDS.read_text())["protocols"] if records is None else records
        self.blocks = queue.Queue(maxsize=WAITING)
        self.thread = None
        self.lost = 0
        self.epoch = self.count = 0  # which samples these are: native/core/block.rs
        self.latest = None

    def receives(self, rate, freq):
        """Whether a device of some record would be heard in this band."""
        return rate <= RATE_MAX and any(abs(r["radio"]["mhz"] * 1e6 - freq) < rate / 2 for r in self.records)

    def offer(self, block, rate, freq):
        """One block of the radio's IQ, from its thread; copied, since the radio reuses it."""
        first, self.count = self.count, self.count + len(block)
        if not self.receives(rate, freq):
            return
        try:
            self.blocks.put_nowait((rate, freq, time.time(), self.epoch, first, np.array(block, np.complex64)))
        except queue.Full:
            self.lost += 1
        if self.thread is None or not self.thread.is_alive():
            self.latest = None  # the devices of an earlier watch are not these
            self.thread = threading.Thread(target=self._run, name="devices", daemon=True)
            self.thread.start()

    def broken(self):
        """Samples were lost and nobody knows how many: from the radio's thread."""
        self.epoch, self.count = self.epoch + 1, 0

    def heard(self, rate, freq):
        """What a frame says of this band: None where no record has a device, else the table."""
        if not self.receives(rate, freq):
            return None
        return {**(self.latest or {"schema": "waveglass-devices/1", "bursts": 0, "read": 0, "devices": []}), "lost": self.lost}

    def _run(self):
        """The receiver lives and dies in this thread, as its handle must. The table outlives a
        retune, and not a pause: who comes back later starts with an empty one."""
        lib, handle, tuned = agdsp.LIB, 0, 0
        try:
            while True:
                try:
                    rate, freq, now, epoch, first, block = self.blocks.get(timeout=3.0)
                except queue.Empty:
                    return
                if tuned != rate:
                    lib.wg_devices_free(handle)
                    handle, tuned = lib.wg_devices_new(int(rate)), rate
                    text = json.dumps(self.records).encode()
                    ctypes.memmove(lib.wg_devices_text(handle, len(text)), text, len(text))
                    lib.wg_devices_records(handle)
                ctypes.memmove(lib.wg_devices_input(handle, len(block)), block.ctypes.data, block.nbytes)
                lib.wg_devices_run(handle, 0, epoch, first, freq, now)
                n = lib.wg_devices_report(handle)
                self.latest = json.loads(ctypes.string_at(lib.wg_devices_answer(handle), n))
        finally:
            lib.wg_devices_free(handle)
