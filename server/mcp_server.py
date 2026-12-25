"""waveglass MCP server (stdio): lets an agent see and tune the radio through the HTTP API.

    WAVEGLASS_URL=http://127.0.0.1:8073 python3 server/mcp_server.py

Tools (server/mcp.json): status, bridges, tune, spectrum, peaks, presets, receiver, listen, dsp_chain, entity. Every tool reads or
changes the one shared radio through the same endpoints the page uses, so an agent and a person see the same thing; dsp_chain
answers from server/algoglyph-plates.json (scripts/plates.mjs), the file the page's DSP chain is built from, and entity from
server/entities.json (scripts/routes.mjs), the routes the site's entity pages are built from.
WAVEGLASS_BRIDGE=<id> asks that radio of a web server that reaches several (GET /api/bridges).
Receive only. Protocol: JSON-RPC 2.0, one message per line (MCP stdio transport).
"""

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

PROTOCOL = "2025-06-18"
# The bands and the tools, from the one file the page reads too.
SPEC = json.loads((Path(__file__).resolve().parent / "mcp.json").read_text())
PRESETS = [{k: b[k] for k in ("label", "mhz", "mode", "step")} for b in json.loads((Path(__file__).resolve().parent / "bands.json").read_text())["bands"]]
TOOLS = SPEC["tools"]
# The DSP stages and the algoglyph plate of each, the snapshot the page is built from.
PLATES = Path(__file__).resolve().parent / "algoglyph-plates.json"
# Every entity of the site, each with its page (scripts/routes.mjs derives it).
ENTITIES = Path(__file__).resolve().parent / "entities.json"
TUNE_ARGS = next(t for t in TOOLS if t["name"] == "tune")["inputSchema"]["properties"]

class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")
        self.token = os.environ.get("WAVEGLASS_TOKEN", "")
        bridge = os.environ.get("WAVEGLASS_BRIDGE", "")
        self.query = "?" + urllib.parse.urlencode({"bridge": bridge}) if bridge else ""

    def get(self, path, timeout=15):
        return self._answer(urllib.request.Request(self.base + path + self.query), timeout)

    def post(self, path, body):
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        req = urllib.request.Request(self.base + path + self.query, data=json.dumps(body).encode(), headers=headers, method="POST")
        return self._answer(req, 15)

    @staticmethod
    def _answer(req, timeout):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return json.loads(res.read())
        except urllib.error.HTTPError as err:
            raise ToolError(json.loads(err.read() or b"{}").get("error", str(err))) from None

    def audio(self, seconds):
        need = int(seconds * 48_000) * 4  # two channels of 16 bits
        raw = b""
        with urllib.request.urlopen(self.base + "/api/audio" + self.query, timeout=seconds + 15) as res:
            while len(raw) < need:
                chunk = res.read1(65536)
                if not chunk:
                    break
                raw += chunk
        a = np.frombuffer(raw[: len(raw) // 4 * 4], "<i2").astype(np.float32) / 32768
        return a.reshape(-1, 2)


class ToolError(Exception):
    pass


def describe_audio(a, rate=48_000):
    stereo = None
    if a.ndim == 2:
        l, r = a[rate // 10:, 0], a[rate // 10:, 1]
        diff = float(np.sqrt(np.mean((l - r) ** 2))) if len(l) else 0.0
        stereo = {"left_rms": round(float(np.sqrt(np.mean(l ** 2))), 4) if len(l) else 0.0,
                  "right_rms": round(float(np.sqrt(np.mean(r ** 2))), 4) if len(r) else 0.0,
                  "difference_rms": round(diff, 4)}
        a = a.mean(axis=1)
    if len(a) < rate // 10:
        raise ToolError("no audio arrived")
    a = a[rate // 10:]  # skip the filters settling
    spec = np.abs(np.fft.rfft(a * np.hanning(len(a)))) ** 2
    f = np.fft.rfftfreq(len(a), 1 / rate)
    spec[f < 30] = 0
    total = float(spec.sum()) or 1.0
    band = lambda lo, hi: round(100 * float(spec[(f >= lo) & (f < hi)].sum()) / total, 1)
    return {"seconds": round(len(a) / rate, 2), "rms": round(float(np.sqrt(np.mean(a ** 2))), 4),
            "peak": round(float(np.max(np.abs(a))), 4), "dominant_hz": round(float(f[np.argmax(spec)]), 1),
            "energy_percent": {"30-300 Hz": band(30, 300), "300-3000 Hz": band(300, 3000),
                               "3-8 kHz": band(3000, 8000), "8-15 kHz": band(8000, 15000)},
            **({"stereo": stereo} if stereo else {})}


def fresh_frame(api, wait=5.0):
    """The newest frame of the current tuning: just after a retune the newest frame can still be
    of the old band, so wait (up to `wait` seconds) for one whose centre and rate match."""
    p = api.get("/api/status")["params"]
    deadline = time.monotonic() + wait
    while True:
        f = api.get("/api/spectrum")
        if "error" in f:
            raise ToolError(f["error"])
        if (f["freq"], f["rate"]) == (p["freq"], p["rate"]) or time.monotonic() > deadline:
            return f
        time.sleep(0.05)


def entity(args):
    """The kinds, one kind's entities, or one entity, as the page's WebMCP tool answers too."""
    data = json.loads(ENTITIES.read_text())
    if not args.get("kind"):
        return {"site": data["site"], "kinds": data["kinds"]}
    kind = next((k for k in data["kinds"] if args["kind"] in (k["kind"], k["plural"])), None)
    if kind is None:
        raise ToolError(f"unknown kind: {args['kind']} (one of {', '.join(k['plural'] for k in data['kinds'])})")
    every = [e for e in data["entities"] if e["kind"] == kind["kind"]]
    if not args.get("id"):
        return {**kind, "entities": [{k: e[k] for k in ("id", "title", "summary", "page")} for e in every]}
    found = next((e for e in every if e["id"] == args["id"]), None)
    if found is None:
        raise ToolError(f"no {kind['kind']} {args['id']} (one of {', '.join(e['id'] for e in every)})")
    return found


def call_tool(api, name, args):
    if name == "status":
        return api.get("/api/status")
    if name == "bridges":
        return api.get("/api/bridges")
    if name == "presets":
        return PRESETS
    if name == "dsp_chain":
        return json.loads(PLATES.read_text())
    if name == "entity":
        return entity(args)
    if name == "tune":
        update = {}
        scaled = {"freq_mhz": ("freq", 1e6), "span_mhz": ("rate", 1e6),
                  "listen_mhz": ("listen", 1e6), "width_khz": ("width", 1e3)}
        for key, (target, scale) in scaled.items():
            if key in args:
                update[target] = round(float(args[key]) * scale)
        unknown = set(args) - set(TUNE_ARGS)
        if unknown:
            raise ToolError(f"unknown argument(s): {', '.join(sorted(unknown))}")
        for key in ("fft", "lna", "vga", "amp", "gains", "switches", "mode", "deemph", "blend", "stereo"):
            if key in args:
                update[key] = args[key]
        return api.post("/api/tune", update)
    if name in ("spectrum", "peaks"):
        f = fresh_frame(api)
        peaks = [{"mhz": round(p["hz"] / 1e6, 4), "dbfs": p["db"], "above_floor_db": round(p["db"] - f["floor"], 1),
                  "station": p.get("name")}
                 for p in f["peaks"]]
        if name == "peaks":
            return {"centre_mhz": f["freq"] / 1e6, "floor_dbfs": f["floor"], "peaks": peaks, "simulated": f["simulated"]}
        points = max(16, min(1024, int(args.get("points", 128))))
        db = np.maximum.reduceat(np.asarray(f["db"]), (np.arange(points) * f["bins"]) // points)
        return {"centre_mhz": f["freq"] / 1e6, "span_mhz": f["rate"] / 1e6, "rbw_hz": f["rbw"], "averages": f["averages"],
                "floor_dbfs": f["floor"], "simulated": f["simulated"], "peaks": peaks,
                "db": [round(float(v), 1) for v in db]}
    if name == "devices":
        f = fresh_frame(api)
        if not f.get("devices"):
            raise ToolError("no device of a known protocol sends in this span: tune freq_mhz 434, span_mhz 2")
        return {"centre_mhz": f["freq"] / 1e6, "simulated": f["simulated"], **f["devices"]}
    if name == "receiver":
        f = fresh_frame(api)
        if not f.get("channel"):
            raise ToolError("no channel: tune listen_mhz and listen first; the receiver runs while someone listens")
        return {"listen_mhz": f["listen"] / 1e6, "mode": f["mode"], "simulated": f["simulated"],
                "demodulated_in": "server", **f["channel"]}
    if name == "listen":
        if "listen_mhz" in args:
            api.post("/api/tune", {"listen": round(float(args["listen_mhz"]) * 1e6)})
        params = api.get("/api/params")
        if not params["listen"]:
            raise ToolError("no channel: pass listen_mhz inside the tuned band")
        out = describe_audio(api.audio(float(args.get("seconds", 2))))
        out["listen_mhz"] = params["listen"] / 1e6
        return out
    raise ToolError(f"unknown tool: {name}")


def handle(api, msg):
    """One JSON-RPC message in, the response out (None for notifications)."""
    method, mid = msg.get("method"), msg.get("id")
    if mid is None:
        return None
    if method == "initialize":
        result = {"protocolVersion": PROTOCOL, "capabilities": {"tools": {}},
                  "serverInfo": {"name": "waveglass", "version": "1"},
                  "instructions": "One shared, receive-only software-defined radio. Tune, read the spectrum and peaks, and listen to FM."}
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        p = msg.get("params") or {}
        try:
            value = call_tool(api, p.get("name"), p.get("arguments") or {})
            result = {"content": [{"type": "text", "text": json.dumps(value)}], "isError": False}
        except (ToolError, urllib.error.URLError, OSError, ValueError) as exc:
            result = {"content": [{"type": "text", "text": str(exc)}], "isError": True}
    else:
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"method not found: {method}"}}
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def main(stdin=sys.stdin, stdout=sys.stdout):
    api = Api(os.environ.get("WAVEGLASS_URL", "http://127.0.0.1:8073"))
    for line in stdin:
        if not line.strip():
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            out = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}
        else:
            out = handle(api, msg)
        if out is not None:
            stdout.write(json.dumps(out) + "\n")
            stdout.flush()


if __name__ == "__main__":
    main()
