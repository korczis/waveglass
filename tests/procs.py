"""waveglass processes for the tests: a real `python server/waveglass.py`, its lines recorded."""

import os
import re
import signal
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def spawn(*args, bare=False, env=None):
    """A running server and its address, read from what it prints. `bare`: without site-packages,
    so without NumPy."""
    cmd = [sys.executable, *(["-S"] if bare else [])]
    full = {"PATH": "/usr/bin:/bin", "PYTHONUNBUFFERED": "1", **(env or {})}
    if os.environ.get("WAVEGLASS_PYCOV_DIR"):  # test/pycov.py records the server's lines too
        cmd.append(str(ROOT / "test" / "pycov_child.py"))
        full["WAVEGLASS_PYCOV_DIR"] = os.environ["WAVEGLASS_PYCOV_DIR"]
    cmd += [str(ROOT / "server" / "waveglass.py"), "--port", "0", *args]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=full)
    line = proc.stdout.readline()
    found = re.search(r"http://[\d.]+:\d+", line)
    if not found:
        proc.kill()
        out, err = proc.communicate()
        raise AssertionError(f"the server did not start: {line}{out}{err}")
    return proc, found[0]


def stop(proc):
    """Ctrl-C, as a person stops it: the coverage of the process is written on the way out."""
    proc.send_signal(signal.SIGINT)
    proc.communicate(timeout=20)
