"""waveglass MCP server (stdio): lets an agent see and tune the radio through the HTTP API.

    WAVEGLASS_URL=http://127.0.0.1:8073 python3 server/mcp_server.py

Tools: status, tune, spectrum, peaks, presets, listen. Every tool reads or changes the one shared
radio through the same endpoints the page uses, so an agent and a person see the same thing.
Receive only. Protocol: JSON-RPC 2.0, one message per line (MCP stdio transport).
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request

import numpy as np

PROTOCOL = "2025-06-18"
PRESETS = [
    {"label": "FM broadcast", "mhz": 98.0}, {"label": "Airband", "mhz": 125.0},
    {"label": "2 m", "mhz": 145.0}, {"label": "433 ISM", "mhz": 433.92},
    {"label": "PMR446", "mhz": 446.1}, {"label": "GSM 900", "mhz": 947.0},
    {"label": "ADS-B", "mhz": 1090.0}, {"label": "Wi-Fi 2.4", "mhz": 2437.0},
]

TOOLS = [
    {"name": "status", "description": "Device, versions, worker state, current tuning and limits.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "tune", "description": "Change the shared tuning. Any subset of: freq_mhz, span_mhz, fft, lna, vga, amp, listen_mhz (0 stops), deemph (50 or 75), blend (WFM high blend: cut a weak station's hiss), stereo (WFM stereo, mixed in as far as the SNR allows).",
     "inputSchema": {"type": "object", "properties": {
         "freq_mhz": {"type": "number"}, "span_mhz": {"type": "number"}, "fft": {"type": "integer"},
         "lna": {"type": "integer"}, "vga": {"type": "integer"}, "amp": {"type": "boolean"},
         "listen_mhz": {"type": "number"}, "deemph": {"type": "integer", "enum": [50, 75]},
         "blend": {"type": "boolean"}, "stereo": {"type": "boolean"}}}},
    {"name": "spectrum", "description": "One fresh spectrum frame, summarised: centre, span, RBW, floor, peaks, and the power per bin downsampled to `points` values.",
     "inputSchema": {"type": "object", "properties": {"points": {"type": "integer", "minimum": 16, "maximum": 1024, "default": 128}}}},
    {"name": "peaks", "description": "The strongest signals in the tuned band, with level above the noise floor.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "presets", "description": "Named bands the page offers, with their centre frequency.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "listen", "description": "Demodulate the FM channel at `listen_mhz` (or the current one) for `seconds` and describe the audio: level, dominant frequency, how much is speech-band energy.",
     "inputSchema": {"type": "object", "properties": {"listen_mhz": {"type": "number"},
                                                      "seconds": {"type": "number", "minimum": 0.5, "maximum": 10, "default": 2}}}},
]


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")
        self.token = os.environ.get("WAVEGLASS_TOKEN", "")

    def get(self, path, timeout=15):
        with urllib.request.urlopen(self.base + path, timeout=timeout) as res:
            return json.loads(res.read())

    def post(self, path, body):
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        req = urllib.request.Request(self.base + path, data=json.dumps(body).encode(), headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=15) as res:
                return json.loads(res.read())
        except urllib.error.HTTPError as err:
            raise ToolError(json.loads(err.read() or b"{}").get("error", str(err))) from None

    def audio(self, seconds):
        need = int(seconds * 48_000) * 4  # two channels of 16 bits
        raw = b""
        with urllib.request.urlopen(self.base + "/api/audio", timeout=seconds + 15) as res:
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


def call_tool(api, name, args):
    if name == "status":
        return api.get("/api/status")
    if name == "presets":
        return PRESETS
    if name == "tune":
        update = {}
        for key, (target, scale) in {"freq_mhz": ("freq", 1e6), "span_mhz": ("rate", 1e6),
                                     "listen_mhz": ("listen", 1e6)}.items():
            if key in args:
                update[target] = round(float(args[key]) * scale)
        for key in ("fft", "lna", "vga", "amp", "deemph", "blend", "stereo"):
            if key in args:
                update[key] = args[key]
        return api.post("/api/tune", update)
    if name in ("spectrum", "peaks"):
        f = fresh_frame(api)
        peaks = [{"mhz": round(p["hz"] / 1e6, 4), "dbfs": p["db"], "above_floor_db": round(p["db"] - f["floor"], 1)}
                 for p in f["peaks"]]
        if name == "peaks":
            return {"centre_mhz": f["freq"] / 1e6, "floor_dbfs": f["floor"], "peaks": peaks, "simulated": f["simulated"]}
        points = int(args.get("points", 128))
        db = np.asarray(f["db"]).reshape(points, -1).max(axis=1) if f["bins"] % points == 0 else np.asarray(f["db"])
        return {"centre_mhz": f["freq"] / 1e6, "span_mhz": f["rate"] / 1e6, "rbw_hz": f["rbw"], "averages": f["averages"],
                "floor_dbfs": f["floor"], "simulated": f["simulated"], "peaks": peaks,
                "db": [round(float(v), 1) for v in db]}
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
