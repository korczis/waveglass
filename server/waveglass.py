"""waveglass: a browser window onto a software-defined radio, and a WFM, NFM and AM receiver.

The entry point: it reads the settings and joins the layers, in one process or in two.

  --role all      the radio, its HTTP API and the page (the default)
  --role bridge   the radio and its HTTP API, for a web server elsewhere (radio.py, web.py)
  --role web      the page and the API of the bridges it reaches (web.py, gateway.py); no radio,
                  so neither NumPy nor SoapySDR is needed

With --discover a radio announces itself by UDP broadcast and a web server listens for such radios
(discovery.py). Receive only: no code path transmits.
"""

import argparse
import json
import os
import re
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
try:
    from . import discovery, gateway, web
except ImportError:  # run as a script
    import discovery
    import gateway
    import web

ROLES = ("all", "bridge", "web")
WORKER_SECRET = "WAVEGLASS_WORKER_SECRET"  # set by native/server/supervisor.rs, which holds the contract


def settings(argv=None):
    env = os.environ.get
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--role", choices=ROLES, default=env("WAVEGLASS_ROLE", "all"),
                    help="all: radio, API and page; bridge: radio and API; web: page and the bridges' API")
    ap.add_argument("--addr", default=env("WAVEGLASS_ADDR", "127.0.0.1"),
                    help="address to listen on; several separated by commas")
    ap.add_argument("--port", type=int, default=int(env("WAVEGLASS_PORT", "8073")))
    ap.add_argument("--page", default=env("WAVEGLASS_PAGE", str(HERE.parent / "dist" / "app" / "index.html")),
                    help="the page served at /: the radio (dist/app/index.html), not the landing")
    ap.add_argument("--device", default=env("WAVEGLASS_DEVICE", "driver=hackrf"),
                    help="SoapySDR device arguments, or driver=sim for the simulated radio; the driver is a record of drivers/")
    ap.add_argument("--discover", action="store_true", default=env("WAVEGLASS_DISCOVERY", "0") == "1",
                    help="announce this radio by UDP broadcast, or (web) find the radios that do")
    ap.add_argument("--discovery-port", type=int, default=int(env("WAVEGLASS_DISCOVERY_PORT", str(discovery.PORT))))
    ap.add_argument("--discovery-addr", default=env("WAVEGLASS_DISCOVERY_ADDR", discovery.BROADCAST),
                    help="where the beacon goes: the broadcast address of the network, or one web server")
    ap.add_argument("--bridges", default=env("WAVEGLASS_BRIDGES", ""),
                    help="web: radio bridges to reach without discovery, http://host:port separated by commas")
    ap.add_argument("--origins", default=env("WAVEGLASS_ORIGINS", ""),
                    help="sites whose pages may use this radio from a browser that reaches it, https://host separated by commas")
    ap.add_argument("--bridge-id", default=env("WAVEGLASS_BRIDGE_ID", ""),
                    help="the id a page's address names this radio by; random for each start when not set")
    ap.add_argument("--find", action="store_true", help="print the devices plugged in that a driver knows, as JSON, and end")
    args = ap.parse_args(argv)
    if args.role not in ROLES:
        ap.error(f"WAVEGLASS_ROLE must be one of {', '.join(ROLES)}")
    args.bridges = [b.strip() for b in args.bridges.split(",") if b.strip()]
    args.origins = tuple(o.strip() for o in args.origins.split(",") if o.strip())
    for origin in args.origins:
        if not re.fullmatch(r"https?://[^/\s*]+", origin):
            ap.error(f"--origins: {origin} is no origin, such as https://korczis.github.io")
    if args.role == "web" and not (args.discover or args.bridges):
        ap.error("the web role needs radios: --discover, --bridges, or both")
    return args


def directory(args):
    """The radios of the role: this process's own, or the bridges a web server reaches."""
    if args.role == "web":
        table = discovery.Table()
        if args.discover:
            discovery.Listener(table, args.discovery_port)
        return gateway.Gateway(args.bridges, table)
    try:
        from .radio import Radio
    except ImportError:  # run as a script
        from radio import Radio
    return web.Own(Radio(args.device, args.bridge_id))


def serve(args):
    """The servers of `args`, bound and with everything beside them running."""
    radios = directory(args)
    handler = web.make_handler(radios, None if args.role == "bridge" else args.page, args.origins,
                               os.environ.get(WORKER_SECRET, ""))
    servers = []
    for addr in [a.strip() for a in args.addr.split(",") if a.strip()]:
        server = ThreadingHTTPServer((addr, args.port), handler)
        server.daemon_threads = True
        servers.append(server)
        what = "web" if args.role == "web" else args.device
        if os.environ.get(WORKER_SECRET):
            print(json.dumps({"waveglass": "worker/1", "port": server.server_address[1]}), flush=True)
            continue
        print(f"waveglass on http://{addr}:{server.server_address[1]} ({what})", flush=True)
    if args.discover and args.role != "web":
        about, to = radios.radio.about(), (args.discovery_addr, args.discovery_port)
        ways = {(way, s.server_address[1]) for s in servers for way in discovery.routes(s.server_address[0], to)}
        for (source, dest), port in ways:
            discovery.Announcer(about, port, dest, source=source)
        if all(s.server_address[0].startswith("127.") for s in servers):
            print("waveglass: announced on this computer only; --addr lets the network reach this radio", flush=True)
    return servers


def found():
    """The devices plugged in whose driver has a record."""
    try:
        from . import drivers
    except ImportError:  # run as a script
        import drivers
    return drivers.found()


def main():
    try:
        args = settings()
        if args.find:
            print(json.dumps(found()), flush=True)
            return
        servers = serve(args)
    except ValueError as exc:  # a setting that breaks a contract, said in one line
        raise SystemExit(f"waveglass: {exc}") from None
    if os.environ.get(WORKER_SECRET):  # the server that started this radio is gone when its pipe ends
        threading.Thread(target=lambda: (sys.stdin.buffer.read(), servers[0].shutdown()), daemon=True).start()
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    servers[0].serve_forever()


if __name__ == "__main__":
    main()
