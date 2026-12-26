"""The radio's side of a connection from anywhere: WebRTC to a page, HTTP to the radio beside it.

It asks the rendezvous (waveglass rendezvous) for callers and answers each with a direct, encrypted
connection through the NATs between them (ICE with STUN). It knows no hardware: it reaches the radio
as the web server does, by a bridge's HTTP API (gateway.Bridge), and offers a caller five things and
no address: the status, the tuning, the frames, the audio, and, with the key, a tune.

  the channel `api`      {"n", "do": "hello" | "status" | "tuning" | "tune", "update"?} -> {"n", "ok"} or
                         {"n", "error", "code"}
  the channel `frames`   frame/1 JSON, one message a frame, while it is open
  the channel `audio`    48 kHz stereo 16-bit PCM, BLOCK bytes a message, while it is open

The key never leaves the browser it is typed into. A caller proves to know it by an HMAC over the
fingerprint of its own end of the encrypted connection, so the proof is worth nothing to the
rendezvous or on another connection; the answer carries the radio's proof the same way.

What a caller without the key learns is what WAVEGLASS_REMOTE_LISTEN=all gives everybody: the
spectrum, the sound, the public name, and, as with any direct connection, this network's public
address. The addresses inside the network go only to a caller with the key.
"""

import argparse
import asyncio
import errno
import hashlib
import hmac
import json
import os
import random
import re
import socket
import threading
import time
import urllib.request
from contextlib import closing, suppress
from pathlib import Path

from aioice import ice
from aiortc import RTCConfiguration, RTCIceServer, RTCPeerConnection, RTCSessionDescription

from contract import Absent, Busy, ContractError, Denied, ParamError, Refused, check, schema
from gateway import Bridge

CONFIG = json.loads((Path(__file__).resolve().parent / "remote.json").read_text(encoding="utf-8"))
CODES = {ParamError: 400, Denied: 401, Busy: 429, Absent: 503}
KEY_MIN = 16          # characters of a key: a proof can be tried offline by whoever holds one
SECRET_MIN = 32
BLOCK = 3840          # 20 ms of audio: whole samples of both sides, so a dropped block shifts nothing
BEHIND = 256 * 1024   # bytes not yet sent on a channel: past it, what is live is dropped, not queued
HELD_S = 40           # the rendezvous holds a question for 25 s
CLOSE_S = 5           # a relay that does not answer keeps no connection from ending
CONNECT_S = 14        # a caller that has not connected by then is let go; its page gives up after 12 s
STUN_S = 2            # what the public address of one of this machine's own is waited for
RELAY_TRY_S = 2       # an address at the relay is asked for twice, each time this long
RETRY_S = (2, 60)     # after the rendezvous did not answer: the first pause and the longest
STREAMS = ("frames", "audio")
RELAY_API = "https://rtc.live.cloudflare.com/v1/turn/keys"
RELAY_TTL_S = 86400   # how long one caller's way through the relay may last
RELAY_WAIT_S = 5      # without an answer by then the caller is answered without a relay


def fingerprints(sdp):
    """What identifies one end of a connection: the hashes of its certificate."""
    return "\n".join(sorted(line.strip() for line in sdp.splitlines() if line.startswith("a=fingerprint:")))


def proof(key, side, sdp):
    """The proof that `side` (page or radio) knows the key, good for this connection alone."""
    return hmac.new(key.encode(), f"waveglass {side}\n{fingerprints(sdp)}".encode(), hashlib.sha256).hexdigest()


def public(sdp):
    """The answer without the addresses inside this network: its own candidates, what the outer ones
    say of them (raddr), and the default address of each part."""
    kept = "".join(line for line in sdp.splitlines(keepends=True)
                   if not line.startswith("a=candidate:") or " typ host" not in line)
    kept = re.sub(r" raddr \S+ rport \d+", " raddr 0.0.0.0 rport 0", kept)
    return re.sub(r"(?m)^c=IN IP[46] [^\r\n]+", "c=IN IP4 0.0.0.0", kept)


def aside(work):
    """What `work()` returns, awaited while it blocks a thread of its own: one the program's end does
    not wait for, as it would for a thread of asyncio's pool."""
    loop = asyncio.get_running_loop()
    done = loop.create_future()

    def tell(set_it, value):
        if not done.done():
            set_it(value)

    def run():
        try:
            said = (done.set_result, work())
        except Exception as exc:
            said = (done.set_exception, exc)
        with suppress(RuntimeError):  # the loop has ended meanwhile
            loop.call_soon_threadsafe(tell, *said)

    threading.Thread(target=run, name="aside", daemon=True).start()
    return done


def port_range(text):
    """"60100-60199" as the ports it names; "" as none, which leaves the choice to the system."""
    if not text:
        return range(0)
    first, _, last = text.partition("-")
    ports = range(int(first), int(last or first) + 1)
    if not ports or ports[0] < 1024 or ports[-1] > 65535:
        raise ValueError(text)
    return ports


def keep_to(loop, ports):
    """From now on `loop` opens its UDP sockets on `ports`, so a firewall can name them. aiortc asks
    for port 0, any port, and has no setting for it."""
    opened = loop.create_datagram_endpoint

    async def bound(factory, local_addr=None, **more):
        if not local_addr or local_addr[1]:
            return await opened(factory, local_addr=local_addr, **more)
        for port in random.sample(ports, len(ports)):
            try:
                return await opened(factory, local_addr=(local_addr[0], port), **more)
            except OSError as exc:
                if exc.errno != errno.EADDRINUSE:
                    raise
        raise OSError(errno.EADDRINUSE, f"every port of {ports[0]}-{ports[-1]} is taken")
    loop.create_datagram_endpoint = bound


def way_out(server):
    """The address of this machine that packets to `server` leave from."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect(server)  # sends nothing
        return probe.getsockname()[0]


def promptly(public_address, relayed_address):
    """aioice's two questions, asked so that an answer comes at once. It asks for the public address of
    every address of this machine and waits 5 s for all of them, and one on a private network
    (Tailscale, a bridge) may never be answered: every caller waited those 5 s. The address the way out
    leads from is the one that counts. The relay is asked twice within aioice's 5 s: a first question
    that is lost leaves a caller behind a closed network with no way at all."""
    async def asked(protocol, server):
        home = await asyncio.get_running_loop().run_in_executor(None, way_out, server)
        if protocol.local_candidate.host != home:
            raise OSError("not the way out")  # aioice leaves this one out and waits for the others
        return await asyncio.wait_for(public_address(protocol, server), STUN_S)

    async def twice(**how):
        with suppress(asyncio.TimeoutError):
            return await asyncio.wait_for(relayed_address(**how), RELAY_TRY_S)
        print("remote: the relay did not answer in time: asked once more", flush=True)
        return await asyncio.wait_for(relayed_address(**how), RELAY_TRY_S)
    return asked, twice


# aiortc has no setting for either; tests/test_remote.py holds the two names to the pinned aioice
ice.server_reflexive_candidate, ice.relayed_candidate = promptly(ice.server_reflexive_candidate, ice.relayed_candidate)


def without_names(sdp):
    """The offer without the page's `.local` names. A browser hides its addresses at home behind them, a
    page elsewhere cannot be found by one, and looking for it took every caller a second."""
    return "".join(line for line in sdp.splitlines(keepends=True) if not (line.startswith("a=candidate:") and ".local " in line))


class Relay:
    """The way for two networks that find no direct one: an address at a TURN service, opened by the
    radio's side alone, so a page needs nothing for it. What passes is encrypted from end to end."""

    def __init__(self, api, key, token):
        self.at, self.token = f"{api.rstrip('/')}/{key}/credentials/generate-ice-servers", token

    def servers(self):
        """The service with a credential for one caller, or none: then only a direct way is tried."""
        req = urllib.request.Request(self.at, json.dumps({"ttl": RELAY_TTL_S}).encode(), {
            "Content-Type": "application/json", "Authorization": f"Bearer {self.token}", "User-Agent": "waveglass/1"})
        try:
            with urllib.request.urlopen(req, timeout=RELAY_WAIT_S) as res:
                given = json.loads(res.read(1 << 16))["iceServers"]
            return [RTCIceServer(urls=s["urls"], username=s["username"], credential=s["credential"]) for s in given if "credential" in s]
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print(f"remote: no relay for this caller: {type(exc).__name__} {getattr(exc, 'code', '')}".rstrip(), flush=True)
            return []


class Rendezvous:
    """The radio's questions to the rendezvous. `about` is what it says of itself."""

    def __init__(self, base, secret, about):
        self.base, self.secret, self.about = f"{base.rstrip('/')}/radios/{about['id']}/", secret, about

    def _post(self, act, body):
        req = urllib.request.Request(self.base + act, json.dumps(body).encode(), {
            "Content-Type": "application/json", "Authorization": f"Bearer {self.secret}", "User-Agent": "waveglass/1"})
        with urllib.request.urlopen(req, timeout=HELD_S) as res:
            raw = res.read(1 << 17)
        return json.loads(raw) if raw else None

    def wait(self):
        """The next caller, or None."""
        return self._post("wait", self.about)

    def answer(self, said):
        self._post("answer", said)


class Host:
    """The radio as callers get it: what is shown of it, who may do what, and how many at once."""

    def __init__(self, bridge, about, key="", token="", callers=4):
        self.bridge, self.about, self.key, self.token, self.callers = bridge, about, key, token, callers

    def admit(self, sdp, given):
        """Whether a caller holds the key; Denied when it needs one and has none."""
        if not fingerprints(sdp):  # it could be no encrypted connection, and a proof would prove nothing
            raise ParamError("that offer names no certificate")
        holds = bool(self.key) and hmac.compare_digest(given.encode(), proof(self.key, "page", sdp).encode())
        if not holds and self.about["listen"] == "key":
            raise Denied("this radio needs its key")
        return holds

    def status(self):
        """The radio's status without its machine: no host name, kernel, service or serial number."""
        s = self.bridge.status()
        kept = {k: s[k] for k in ("name", "revision", "simulated", "driver", "versions", "radio", "params", "limits") if k in s}
        devices = [{k: d[k] for k in ("driver", "label", "error") if k in d} for d in s.get("devices", [])]
        limits = {k: v for k, v in kept.get("limits", {}).items() if k != "iq_rate"}
        return {**kept, "limits": limits, "devices": devices, "services": {}, "station": self.about["name"], "tune_needs_token": True}

    def do(self, ask, holds):
        """The answer to one question on the channel `api`."""
        what = ask.get("do")
        if what == "hello":
            return {"radio": self.about, "tune": holds}
        if what == "status":
            return self.status()
        if what == "tuning":
            return self.bridge.tuning()
        if what == "tune":
            if not holds:
                raise Denied("tuning this radio needs its key")
            if not isinstance(ask.get("update"), dict):
                raise ParamError("a tune carries what to change")
            return self.bridge.tune(ask["update"], f"Bearer {self.token}" if self.token else "")
        raise ParamError("ask for hello, status, tuning or tune")


def blocks(items):
    """The audio in messages of BLOCK bytes, whatever pieces it came in."""
    rest = b""
    for item in items:
        rest += item
        while len(rest) >= BLOCK:
            yield rest[:BLOCK]
            rest = rest[BLOCK:]


class Caller:
    """One page's connection."""

    def __init__(self, host, stun, relay=()):
        self.host = host
        self.relayed = bool(relay)
        servers = [*([RTCIceServer(urls=stun)] if stun else []), *relay]
        self.pc = RTCPeerConnection(RTCConfiguration(iceServers=servers))
        self.loop = asyncio.get_running_loop()
        self.gone = threading.Event()
        self.over = asyncio.Event()
        self.holds = False
        self.closing = False
        self.pumps = {}
        self.pc.on("datachannel", self._channel)
        self.pc.on("connectionstatechange", self._changed)

    def _changed(self):
        if self.pc.connectionState in ("failed", "closed"):
            self.over.set()

    async def answer(self, call):
        """The answer to its offer, and whether it was admitted with the key."""
        self.holds = self.host.admit(call["sdp"], call.get("proof", ""))
        offer = without_names(call["sdp"]) if self.relayed else call["sdp"]
        await self.pc.setRemoteDescription(RTCSessionDescription(sdp=offer, type="offer"))
        await self.pc.setLocalDescription(await self.pc.createAnswer())
        sdp = self.pc.localDescription.sdp
        return {"sdp": sdp if self.holds else public(sdp), **({"proof": proof(self.host.key, "radio", sdp)} if self.holds else {})}

    async def stay(self):
        """Until it leaves, or never came."""
        try:
            for _ in range(CONNECT_S):
                if self.pc.connectionState == "connected" or self.over.is_set():
                    break
                await asyncio.sleep(1)
            else:
                return
            await self.over.wait()
        finally:
            self.gone.set()
            await self.close()

    async def close(self):
        """Once: a close that was cancelled never ends for aiortc, and a second would wait for it."""
        if not self.closing:
            self.closing = True
            with suppress(asyncio.TimeoutError):
                await asyncio.wait_for(self.pc.close(), CLOSE_S)

    def _channel(self, channel):
        if channel.label == "api":
            channel.on("message", lambda text: asyncio.ensure_future(self._asked(channel, text)))
        elif channel.label in STREAMS and channel.label not in self.pumps:
            left = threading.Event()
            self.pumps[channel.label] = left
            channel.on("close", left.set)
            threading.Thread(target=self._pump, args=(channel, left), name=channel.label, daemon=True).start()
        else:
            channel.close()

    async def _asked(self, channel, text):
        n = None
        try:
            ask = json.loads(text)
            n = ask["n"]
            said = {"n": n, "ok": await asyncio.to_thread(self.host.do, ask, self.holds)}
        except Refused as exc:
            said = {"n": n, "error": str(exc), "code": CODES[type(exc)]}
        except (ValueError, TypeError, KeyError):
            said = {"n": n, "error": "a question is a JSON object with n and do", "code": 400}
        self._send(channel, json.dumps(said))

    @staticmethod
    def _send(channel, item):
        if channel.readyState == "open":
            channel.send(item)

    def _while_wanted(self, items, left):
        """What the radio sends until the page stops it; a silent radio sends None, and is let go of too."""
        for item in items:
            if left.is_set() or self.gone.is_set():
                return
            if item is not None:
                yield item

    def _pump(self, channel, left):
        """A stream of the radio to the channel, in a thread: the radio's side blocks."""
        kind = channel.label
        try:
            with closing(self.host.bridge.stream(kind)) as items:
                live = self._while_wanted(items, left)
                for item in blocks(live) if kind == "audio" else live:
                    if channel.bufferedAmount < BEHIND:
                        self.loop.call_soon_threadsafe(self._send, channel, item)
        except Refused:
            pass  # the page is told by the channel's end
        self.loop.call_soon_threadsafe(channel.close)
        self.pumps.pop(kind, None)


class Reception:
    """Answers every caller the rendezvous brings."""

    def __init__(self, host, desk, stun, ports=range(0), relay=None):
        self.host, self.desk, self.stun, self.ports, self.relay = host, desk, stun, ports, relay
        self.asking = 0
        self.here = set()

    async def take(self, call):
        """One caller, from the call to its leaving."""
        if len(self.here) + self.asking >= self.host.callers:
            await asyncio.to_thread(self.desk.answer, {"call": call["call"], "error": "as many listeners as this radio takes: try again later"})
            return
        self.asking += 1
        try:
            relay = await asyncio.to_thread(self.relay.servers) if self.relay else []
        finally:
            self.asking -= 1
        caller = Caller(self.host, self.stun, relay)
        self.here.add(caller)
        try:
            try:
                said = await caller.answer(call)
            except Refused as exc:
                said = {"error": str(exc)}
            except Exception:  # an offer aiortc cannot read is the caller's
                said = {"error": "that offer cannot be answered"}
            await asyncio.to_thread(self.desk.answer, {"call": call["call"], **said})
            if "sdp" in said:
                await caller.stay()
        except OSError:
            pass  # the rendezvous went away between the two
        finally:
            self.here.discard(caller)
            await caller.close()

    async def run(self):
        if self.ports:
            keep_to(asyncio.get_running_loop(), self.ports)
        pause = RETRY_S[0]
        tasks = set()
        while True:
            try:
                call = await aside(self.desk.wait)
                pause = RETRY_S[0]
            except (OSError, ValueError) as exc:  # HTTPError is an OSError
                if getattr(exc, "code", 0) in (400, 401):  # asking again changes nothing
                    raise SystemExit(f"remote: the rendezvous refuses this radio: {json.loads(exc.read())['error']}") from None
                call = None
                pause = await self._later(pause)
            if call:
                task = asyncio.create_task(self.take(call))
                tasks.add(task)
                task.add_done_callback(tasks.discard)

    @staticmethod
    async def _later(pause):
        await asyncio.sleep(pause * random.uniform(0.7, 1.3))
        return min(pause * 2, RETRY_S[1])


def describe(bridge, args):
    """What this radio says of itself in public: its schema, or a ContractError."""
    about, limits = bridge.about(), bridge.status()["limits"]
    return check({
        "schema": "waveglass-remote-radio/1", "id": args.id, "name": args.name or about["device"], "driver": about["driver"],
        "device": about["device"], "simulated": about["simulated"], "covers": [hz / 1e6 for hz in limits["freq"]], "modes": list(limits["modes"]),
        "listen": args.listen, "tune": "key"}, schema("remote-radio"), "the radio")


def settings(argv=None):
    env = os.environ.get
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--radio", default=env("WAVEGLASS_REMOTE_RADIO", "http://127.0.0.1:8073"), help="the radio's HTTP API")
    ap.add_argument("--rendezvous", default=env("WAVEGLASS_RENDEZVOUS", CONFIG["rendezvous"]))
    ap.add_argument("--stun", default=env("WAVEGLASS_STUN", ",".join(CONFIG["stun"])), help="STUN servers, separated by commas; empty for none")
    ap.add_argument("--id", default=env("WAVEGLASS_REMOTE_ID", ""), help="the id the rendezvous knows this radio by")
    ap.add_argument("--name", default=env("WAVEGLASS_REMOTE_NAME", ""), help="its public name; the radio's label when not set")
    ap.add_argument("--listen", choices=("all", "key"), default=env("WAVEGLASS_REMOTE_LISTEN", "key"), help="who may see and hear it")
    ap.add_argument("--callers", type=int, default=int(env("WAVEGLASS_REMOTE_CALLERS", "4")), help="how many at once")
    ap.add_argument("--ports", type=port_range, default=env("WAVEGLASS_REMOTE_PORTS", ""), help="the UDP ports it uses, as 60100-60199; any when not set")
    ap.add_argument("--relay-api", default=env("WAVEGLASS_RELAY_API", RELAY_API), help="where a relay's credentials are asked for")
    args = ap.parse_args(argv)
    # secrets come from the environment alone: an argument shows in the list of processes
    args.secret, args.key, args.token = env("WAVEGLASS_REMOTE_SECRET", ""), env("WAVEGLASS_REMOTE_KEY", ""), env("WAVEGLASS_TOKEN", "")
    args.relay_key, args.relay_token = env("WAVEGLASS_RELAY_KEY", ""), env("WAVEGLASS_RELAY_TOKEN", "")
    if bool(args.relay_key) != bool(args.relay_token):
        ap.error("WAVEGLASS_RELAY_KEY and WAVEGLASS_RELAY_TOKEN go together: the id of a TURN key and its secret")
    if not args.rendezvous:
        ap.error("WAVEGLASS_RENDEZVOUS says where the rendezvous runs: server/remote.json names no public one")
    if not args.id:
        ap.error("WAVEGLASS_REMOTE_ID names this radio at the rendezvous")
    if len(args.secret) < SECRET_MIN:
        ap.error(f"WAVEGLASS_REMOTE_SECRET must have at least {SECRET_MIN} characters")
    if args.key and len(args.key) < KEY_MIN or args.listen == "key" and not args.key:
        ap.error(f"WAVEGLASS_REMOTE_KEY must have at least {KEY_MIN} characters")
    return args


def reception(args):
    """The reception of the radio in `args`, once the radio answers."""
    bridge = Bridge(args.radio, "beside this program", configured=True)
    while True:
        try:
            about = describe(bridge, args)
            break
        except Absent as exc:
            print(f"remote: {exc}; asking again", flush=True)
            time.sleep(RETRY_S[0])
    host = Host(bridge, about, args.key, args.token, args.callers)
    print(f"remote: {about['name']} waits for callers at {args.rendezvous} (listen: {about['listen']})", flush=True)
    return Reception(host, Rendezvous(args.rendezvous, args.secret, about), [s for s in args.stun.split(",") if s], args.ports,
                     Relay(args.relay_api, args.relay_key, args.relay_token) if args.relay_key else None)


def main():
    try:
        asyncio.run(reception(settings()).run())
    except ContractError as exc:
        raise SystemExit(f"remote: {exc}") from None
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
