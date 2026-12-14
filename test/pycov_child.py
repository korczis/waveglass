"""Run a server script as __main__ with line coverage, for test/pycov.py.

    python3 test/pycov_child.py server/mcp_server.py [args...]

Records the lines of server/*.py that run, as test/pycov.py does, and writes them at exit to
$WAVEGLASS_PYCOV_DIR/<pid>.json, where test/pycov.py merges them.
"""

import atexit
import json
import os
import runpy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pycov  # noqa: E402


def main():
    ran = pycov.monitor(str(pycov.SERVER) + "/")

    def write():
        out = Path(os.environ["WAVEGLASS_PYCOV_DIR"], f"{os.getpid()}.json")
        out.write_text(json.dumps({f: sorted(lines) for f, lines in ran.items()}))

    atexit.register(write)
    script = sys.argv[1]
    sys.argv = sys.argv[1:]
    sys.path.insert(0, str(Path(script).resolve().parent))
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
