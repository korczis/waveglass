"""The unit suite with line coverage of server/ (rule project.new-code-tested).

    python3 test/pycov.py <out.json>      runs `unittest discover -s tests`

It records, through sys.monitoring (Python 3.12+: each line is reported once, then disabled),
which lines of server/*.py ran, and lists each file's executable lines from its compiled code
objects; scripts/coverage.mjs judges a change's lines against both. A server script a test runs
as a subprocess (the MCP server) is recorded too: the test starts it through test/pycov_child.py
when WAVEGLASS_PYCOV_DIR is set, and its reading is merged here. The exit code is the suite's.
"""

import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT / "server"


def executable(path):
    """Every line number a code object of the file maps an instruction to."""
    lines = set()

    def walk(code):
        if code.co_name == "__annotate__":  # PEP 649: runs only when read
            return
        for _, _, line in code.co_lines():
            if line is not None:
                lines.add(line)
        for const in code.co_consts:
            if isinstance(const, types.CodeType):
                walk(const)

    try:
        walk(compile(path.read_text(encoding="utf-8"), str(path), "exec"))
    except SyntaxError:
        return []
    return sorted(lines)


def monitor(prefix):
    """Start recording the lines that run in files under `prefix`; returns the dict it fills."""
    mon = sys.monitoring
    tool = mon.COVERAGE_ID
    ran = {}

    def on_line(code, line):
        if code.co_filename.startswith(prefix):
            ran.setdefault(code.co_filename, set()).add(line)
        return mon.DISABLE

    mon.use_tool_id(tool, "pycov")
    mon.register_callback(tool, mon.events.LINE, on_line)
    mon.set_events(tool, mon.events.LINE)
    return ran


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    children = tempfile.mkdtemp(prefix="pycov-")
    os.environ["WAVEGLASS_PYCOV_DIR"] = children
    ran = monitor(str(SERVER) + "/")
    sys.path.insert(0, str(ROOT / "tests"))
    try:
        suite = unittest.defaultTestLoader.discover(str(ROOT / "tests"))
        result = unittest.TextTestRunner(verbosity=1).run(suite)
    finally:
        sys.monitoring.set_events(sys.monitoring.COVERAGE_ID, 0)
        sys.monitoring.free_tool_id(sys.monitoring.COVERAGE_ID)
    for name in os.listdir(children):
        for file, lines in json.loads(Path(children, name).read_text()).items():
            ran.setdefault(file, set()).update(lines)
    if out:
        report = {}
        for path in sorted(SERVER.glob("*.py")):
            report[path.relative_to(ROOT).as_posix()] = {
                "executable": executable(path),
                "executed": sorted(ran.get(str(path), set())),
            }
        out.write_text(json.dumps(report), encoding="utf-8")
        print(f"pycov: {len(report)} file(s), {sum(len(v) for v in ran.values())} line(s) ran -> {out}")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
