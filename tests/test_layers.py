"""The layers stay apart (rule project.layers-stay-apart): each module of server/ imports only what
its layer may, read from the imports themselves, those inside functions included."""

import ast
import sys
import unittest
from pathlib import Path

SERVER = Path(__file__).resolve().parent.parent / "server"
OWN = {p.stem for p in SERVER.glob("*.py")}
# What each module may import of waveglass and of what is not in Python's own library. A module that
# is not here is refused too: a new one says where it belongs.
MAY = {
    "contract": set(),
    "drivers": {"contract", "sim", "SoapySDR"},
    "dsp": {"agdsp", "numpy"},
    "agdsp": {"numpy"},
    "fm": {"agdsp", "numpy"},
    "stations": {"fm", "numpy"},
    "devices": {"agdsp", "numpy"},
    "sim": {"numpy"},
    "radio": {"contract", "drivers", "dsp", "fm", "stations", "devices", "numpy", "SoapySDR"},
    "web": {"contract"},
    "discovery": {"contract"},
    "gateway": {"contract"},
    "rendezvous": {"contract"},
    "remote": {"contract", "gateway", "aiortc"},
    "waveglass": {"web", "gateway", "discovery", "radio"},
    "mcp_server": {"numpy"},
    "fmbench": {"fm", "numpy", "scipy"},
}
# Python's own, but a layer's: the radio speaks no HTTP and opens no socket, and the web has no radio.
NOT = {"radio": {"http", "socket", "socketserver", "urllib"}, "drivers": {"http", "socket", "socketserver", "urllib"},
       "contract": {"http", "socket", "socketserver", "urllib"}, "discovery": {"http", "urllib"}}


def imports(source):
    """The top names a module imports, wherever in it."""
    out = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            out |= {a.name.split(".")[0] for a in node.names}
        elif isinstance(node, ast.ImportFrom) and node.module:
            out.add(node.module.split(".")[0])
        elif isinstance(node, ast.ImportFrom):  # from . import x
            out |= {a.name for a in node.names}
    return out


def findings(name, source):
    if name not in MAY:
        return [f"{name} has no layer"]
    got = imports(source)
    foreign = {i for i in got if i in OWN or i not in sys.stdlib_module_names}
    return sorted(f"{name} imports {i}" for i in (foreign - MAY[name]) | (got & NOT.get(name, set())))


class LayersTest(unittest.TestCase):
    def test_no_layer_reaches_up_or_sideways(self):
        self.assertEqual([f for p in sorted(SERVER.glob("*.py")) for f in findings(p.stem, p.read_text())], [])

    def test_the_check_refuses_what_it_must(self):
        self.assertEqual(findings("web", "import numpy as np\nfrom . import radio\ndef f():\n    import SoapySDR"),
                         ["web imports SoapySDR", "web imports numpy", "web imports radio"])
        self.assertEqual(findings("web", "from .fm import MODES"), ["web imports fm"])
        self.assertEqual(findings("radio", "from http.server import HTTPServer\nimport web, gateway"),
                         ["radio imports gateway", "radio imports http", "radio imports web"])
        self.assertEqual(findings("extra", ""), ["extra has no layer"])


if __name__ == "__main__":
    unittest.main()
