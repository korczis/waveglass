"""The radio behind NAT: the rendezvous (server/rendezvous.py), alone and as a process, and the
radio's side of the connection (server/remote.py) against a simulated radio and a real WebRTC peer.
The second part needs aiortc; where it is not installed that part is skipped, unless WAVEGLASS_NEEDS_RTC says it must run."""

import asyncio
import contextlib
import errno
import hashlib
import io
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "server"), str(HERE)]
import contract  # noqa: E402
import procs  # noqa: E402
import rendezvous  # noqa: E402

try:
    import aiortc
except ImportError:  # CI installs it: WAVEGLASS_NEEDS_RTC=1 makes its absence a failure
    aiortc = None
    if os.environ.get("WAVEGLASS_NEEDS_RTC"):
        raise
if aiortc:
    import remote

TURNSERVER = shutil.which("turnserver")  # coturn; CI installs it
if os.environ.get("WAVEGLASS_NEEDS_RTC") and not TURNSERVER and os.environ.get("CI"):
    raise RuntimeError("coturn is not installed: the relay would go untested")

SECRET, KEY = "s" * 40, "correct horse battery"
ENROLLED = f"attic:{hashlib.sha256(SECRET.encode()).hexdigest()}"
ABOUT = {"schema": "waveglass-remote-radio/1", "id": "attic", "name": "Attic", "driver": "sim", "device": "Simulated radio",
         "simulated": True, "covers": [1, 6000], "modes": ["wfm", "nfm", "am"], "listen": "all", "tune": "key"}
OFFER = "v=0\r\na=fingerprint:sha-256 AA:BB\r\n"


class DeskTest(unittest.TestCase):
    def setUp(self):
        self.t = 100.0
        self.desk = rendezvous.Desk(ENROLLED, now=lambda: self.t)
        for name, s in (("WAIT_S", 0.05), ("ANSWER_S", 0.3)):
            p = mock.patch.object(rendezvous, name, s)
            p.start()
            self.addCleanup(p.stop)

    def test_a_page_finds_a_radio_by_what_it_can_do(self):
        self.assertEqual(self.desk.radios(), [], "enrolled is not here yet")
        self.assertIsNone(self.desk.wait("attic", SECRET, ABOUT))
        self.assertEqual([r["name"] for r in self.desk.radios()], ["Attic"])
        for wants, found in (({"covers": "98.5"}, 1), ({"covers": "7000"}, 0), ({"mode": "am"}, 1), ({"mode": "cw"}, 0),
                             ({"listen": "all"}, 1), ({"listen": "key"}, 0), ({"simulated": "0"}, 0)):
            self.assertEqual(len(self.desk.radios(wants)), found, wants)
        with self.assertRaises(contract.ParamError):
            self.desk.radios({"covers": "here"})
        self.t += rendezvous.SEEN_S
        self.assertEqual(self.desk.radios(), [], "one that stopped asking is gone")
        with self.assertRaises(contract.Absent):
            self.desk.call("attic", {"sdp": OFFER})

    def test_a_radio_that_is_full_does_not_use_up_its_calls(self):
        """The pages that wait for a place would else keep out the one who calls when it is free."""
        self.desk.wait("attic", SECRET, ABOUT)
        for _ in range(rendezvous.PER_MINUTE + 5):
            def refuse():
                call = None
                while not call:
                    call = self.desk.wait("attic", SECRET, ABOUT)
                self.desk.answer("attic", SECRET, {"call": call["call"], "error": "as many listeners as this radio takes"})
            radio = threading.Thread(target=refuse)
            radio.start()
            with self.assertRaisesRegex(contract.Busy, "as many listeners"):
                self.desk.call("attic", {"sdp": OFFER})
            radio.join()

    def test_only_an_enrolled_radio_waits_and_says_only_what_the_schema_allows(self):
        for radio, secret in (("attic", "guess"), ("cellar", SECRET)):
            with self.assertRaises(contract.Denied):
                self.desk.wait(radio, secret, ABOUT)
        for about in ({**ABOUT, "address": "somewhere"}, {**ABOUT, "id": "other"}):
            with self.assertRaises(contract.ParamError):
                self.desk.wait("attic", SECRET, about)
        for bad in ("attic", "attic:short", "At tic:" + "0" * 64):
            with self.assertRaises(ValueError):
                rendezvous.Desk(bad)

    def answering(self, said):
        """The radio in a thread: it takes one call and answers it."""
        def work():
            call = None
            while not call:
                call = self.desk.wait("attic", SECRET, ABOUT)
            self.got = call
            self.desk.answer("attic", SECRET, {"call": call["call"], **said})
        self.desk.wait("attic", SECRET, ABOUT)
        t = threading.Thread(target=work)
        t.start()
        self.addCleanup(t.join)

    def test_a_call_gets_the_radio_s_answer(self):
        self.answering({"sdp": "v=0 answer", "proof": "p"})
        self.assertEqual(self.desk.call("attic", {"sdp": OFFER, "proof": "q"}), {"sdp": "v=0 answer", "proof": "p"})
        self.assertEqual((self.got["sdp"], self.got["proof"]), (OFFER, "q"))
        self.desk.answer("attic", SECRET, {"call": "long gone"})  # a caller that left: nothing happens

    def test_a_refusal_is_told_and_a_silent_radio_is_absent(self):
        self.answering({"error": "full"})
        with self.assertRaisesRegex(contract.Busy, "full"):
            self.desk.call("attic", {"sdp": OFFER})
        with self.assertRaisesRegex(contract.Absent, "did not answer"):
            self.desk.call("attic", {"sdp": OFFER})
        self.assertFalse(self.desk.seats["attic"].calls or self.desk.seats["attic"].open, "nothing is kept of it")
        with self.assertRaises(contract.ParamError):
            self.desk.call("attic", {"sdp": "hello"})

    def test_a_radio_that_asks_anew_gets_the_caller_not_its_older_question(self):
        got = []
        with mock.patch.object(rendezvous, "WAIT_S", 2):
            older = threading.Thread(target=lambda: got.append(self.desk.wait("attic", SECRET, ABOUT)))
            older.start()
            while not self.desk.seats["attic"].asking:
                time.sleep(0.01)
            newer = threading.Thread(target=lambda: got.append(self.desk.wait("attic", SECRET, ABOUT)))
            newer.start()
            older.join(1)
            self.assertEqual(got, [None], "the older question is over")
            with self.assertRaises(contract.Absent):
                self.desk.call("attic", {"sdp": OFFER})
            newer.join()
        self.assertEqual(got[1]["sdp"], OFFER)

    def test_calls_are_bounded(self):
        self.desk.wait("attic", SECRET, ABOUT)
        with mock.patch.object(rendezvous, "ANSWER_S", 0), mock.patch.object(rendezvous, "PER_MINUTE", 2):
            for expected in (contract.Absent, contract.Absent, contract.Busy):
                with self.assertRaises(expected):
                    self.desk.call("attic", {"sdp": OFFER})
            self.t += 30
            self.desk.wait("attic", SECRET, ABOUT)
            self.t += 31
            with self.assertRaises(contract.Absent):  # a minute later it may be called again
                self.desk.call("attic", {"sdp": OFFER})


def ask(base, path, body=None, secret=None, method=None, raw=None):
    req = urllib.request.Request(base + path, raw if raw is not None else None if body is None else json.dumps(body).encode(),
                                 {"Authorization": f"Bearer {secret}"} if secret else {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.headers, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, e.headers, json.loads(e.read() or b"null")


def start(script, *args, env=None):
    """A program of server/ and the address or line it prints first."""
    proc = procs.program(script, *args, env=env)
    return proc, proc.stdout.readline().strip()


def rendezvous_process():
    proc, line = start("rendezvous.py", "--addr", "127.0.0.1", "--port", "0", env={"WAVEGLASS_RADIOS": ENROLLED})
    return proc, line.split(" on ")[1]


class RendezvousProcessTest(unittest.TestCase):
    def test_it_answers_any_page_and_refuses_what_is_no_request(self):
        proc, base = rendezvous_process()
        self.addCleanup(procs.stop, proc)
        status, headers, said = ask(base, "/radios?covers=98")
        self.assertEqual((status, said), (200, {"schema": "waveglass-rendezvous/1", "radios": []}))
        self.assertEqual(headers["Access-Control-Allow-Origin"], "*", "the page is on another origin")
        self.assertEqual(ask(base, "/radios/attic/call", method="OPTIONS")[0], 204)
        self.assertEqual(ask(base, "/healthz")[2]["ok"], True)
        for path, kw, code in (("/nothing", {}, 404), ("/nothing", {"body": {}}, 404), ("/radios?covers=x", {}, 400),
                               ("/radios/attic/call", {"body": {"sdp": OFFER}}, 503), ("/radios/attic/call", {"raw": b"[1]"}, 400),
                               ("/radios/attic/call", {"raw": b"{"}, 400), ("/radios/attic/call", {"raw": b"x" * 40000}, 413),
                               ("/radios/attic/wait", {"body": ABOUT, "secret": "wrong"}, 401),
                               ("/radios/attic/answer", {"body": {"call": "x"}, "secret": SECRET}, 204)):
            self.assertEqual(ask(base, path, **kw)[0], code, (path, kw))


    def test_a_caller_that_leaves_before_the_answer_harms_nobody(self):
        proc, base = rendezvous_process()
        self.addCleanup(procs.stop, proc)
        host, port = base.removeprefix("http://").split(":")
        body = json.dumps(ABOUT).encode()
        with socket.create_connection((host, int(port))) as s:
            s.sendall(b"POST /radios/attic/wait HTTP/1.1\r\nAuthorization: Bearer %s\r\nContent-Length: %d\r\n\r\n%s" % (SECRET.encode(), len(body), body))
            s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))  # reset, not closed
        for _ in range(3):  # each new question ends the one before, whose reader has left
            time.sleep(0.2)
            with socket.create_connection((host, int(port))) as s:
                s.sendall(b"POST /radios/attic/wait HTTP/1.1\r\nAuthorization: Bearer %s\r\nContent-Length: %d\r\n\r\n%s" % (SECRET.encode(), len(body), body))
                time.sleep(0.2)
                s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
        self.assertEqual(ask(base, "/radios")[2]["radios"], [ABOUT])

    def test_it_holds_a_bounded_number_of_requests(self):
        with mock.patch.object(rendezvous, "HELD_MAX", 1), mock.patch.object(rendezvous, "WAIT_S", 1):
            server = ThreadingHTTPServer(("127.0.0.1", 0), rendezvous.make_handler(rendezvous.Desk(ENROLLED)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        with mock.patch.object(rendezvous, "WAIT_S", 1):
            waiting = threading.Thread(target=ask, args=(base, "/radios/attic/wait", ABOUT, SECRET))
            waiting.start()
            time.sleep(0.3)
            self.assertEqual(ask(base, "/radios")[0], 429)
            waiting.join()
        self.assertEqual(len(ask(base, "/radios")[2]["radios"]), 1)


@unittest.skipUnless(aiortc, "aiortc is not installed")
class RemoteTest(unittest.TestCase):
    """Everything of the way but the page: a simulated radio, a rendezvous and remote.py, three
    processes, and a WebRTC peer in the page's place."""

    @classmethod
    def setUpClass(cls):
        cls.radio, cls.base = procs.spawn("--device", "driver=sim", env={"WAVEGLASS_STATION": "private-host"})
        cls.addClassCleanup(procs.stop, cls.radio)

    def setUp(self):
        desk, self.at = rendezvous_process()
        self.addCleanup(procs.stop, desk)

    def remote(self, **env):
        proc, line = start("remote.py", env={
            "WAVEGLASS_REMOTE_RADIO": self.base, "WAVEGLASS_RENDEZVOUS": self.at, "WAVEGLASS_STUN": "", "WAVEGLASS_REMOTE_ID": "attic",
            "WAVEGLASS_REMOTE_SECRET": SECRET, "WAVEGLASS_REMOTE_KEY": KEY, "WAVEGLASS_REMOTE_LISTEN": "all", **env})
        self.addCleanup(procs.stop, proc)
        self.assertIn("waits for callers", line)
        for _ in range(100):
            if ask(self.at, "/radios")[2]["radios"]:
                return
            time.sleep(0.05)
        self.fail("the radio did not come to the rendezvous")

    def talk(self, work, key=None, code=200):
        """`work(page)` over a connection made as the page makes it."""
        async def go():
            pc = aiortc.RTCPeerConnection()
            page = Page(pc)
            try:
                await pc.setLocalDescription(await pc.createOffer())
                sdp = pc.localDescription.sdp
                status, _, said = await asyncio.to_thread(ask, self.at, "/radios/attic/call",
                                                          {"sdp": sdp, **({"proof": remote.proof(key, "page", sdp)} if key else {})})
                self.assertEqual(status, code, said)
                if code != 200:
                    return said
                page.said = said
                if not key:
                    # the radio names no address of its own, so it finds the page. A browser waits for
                    # that; aioice gives up with nobody to try, so it is given nobody's address
                    self.assertNotIn("typ host", said["sdp"])
                    said["sdp"] += "a=candidate:1 1 udp 1 127.0.0.1 9 typ host\r\n"
                await pc.setRemoteDescription(aiortc.RTCSessionDescription(said["sdp"], "answer"))
                await asyncio.wait_for(page.ready.wait(), 20)
                return await work(page)
            finally:
                await pc.close()
        return asyncio.run(go())

    def test_everybody_sees_and_hears_and_only_the_key_tunes(self):
        self.remote()

        async def listener(page):
            hello = await page.ask("hello")
            self.assertEqual((hello["ok"]["tune"], hello["ok"]["radio"]["name"]), (False, "Simulated radio (sim/stations.json)"))
            status = (await page.ask("status"))["ok"]
            self.assertNotIn("private-host", json.dumps(status), "the machine's name stays at home")
            self.assertFalse({"kernel", "serial"} & (set(status) | set(status["devices"][0])))
            self.assertEqual((await page.ask("tuning"))["ok"]["freq"], status["params"]["freq"])
            refused = await page.ask("tune", update={"freq": 99_000_000})
            self.assertEqual((refused["code"], refused["error"]), (401, "tuning this radio needs its key"))
            frame = json.loads((await page.hear("frames", 1))[0])
            self.assertEqual((frame["schema"], len(frame["db"])), ("frame/1", 1024))
        self.talk(listener)

        async def owner(page):
            self.assertEqual(page.said["proof"], remote.proof(KEY, "radio", page.said["sdp"]), "the radio proves the key too")
            tuned = await page.ask("tune", update={"freq": 98_000_000, "listen": 99_100_000, "mode": "wfm"})
            self.assertEqual(tuned["ok"]["listen"], 99_100_000)
            self.assertEqual((await page.ask("tune", update={"freq": 1}))["code"], 400)
            self.assertEqual((await page.ask("tune", update=3))["code"], 400)
            self.assertEqual((await page.ask("dance"))["code"], 400)
            page.api.send("no question")
            self.assertEqual((await page.answers.get())["code"], 400)
            audio = await page.hear("audio", 25)
            self.assertEqual({len(b) for b in audio}, {remote.BLOCK})
            self.assertTrue(any(any(b) for b in audio), "a station, not silence")
            other = page.pc.createDataChannel("secrets")
            for _ in range(100):
                if other.readyState == "closed":
                    break
                await asyncio.sleep(0.05)
            self.assertEqual(other.readyState, "closed", "no other stream is given")
        self.talk(owner, KEY)

    def test_a_radio_for_the_key_alone_refuses_the_others(self):
        self.remote(WAVEGLASS_REMOTE_LISTEN="key", WAVEGLASS_REMOTE_CALLERS="1", WAVEGLASS_REMOTE_NAME="By the sea")
        self.assertIn("needs its key", self.talk(None, code=429)["error"])
        self.assertIn("needs its key", self.talk(None, "another key altogether", code=429)["error"])

        async def full(page):
            self.assertEqual((await page.ask("hello"))["ok"]["radio"]["name"], "By the sea")
            _, _, said = await asyncio.to_thread(ask, self.at, "/radios/attic/call", {"sdp": page.pc.localDescription.sdp})
            self.assertIn("as many listeners", said["error"])
        self.talk(full, KEY)
        bad = OFFER + "m=nothing\r\n"
        for _ in range(100):  # it left: there is room again, and an offer that is none is answered with that
            said = ask(self.at, "/radios/attic/call", {"sdp": bad, "proof": remote.proof(KEY, "page", bad)})[2]
            if "as many" not in said["error"]:
                break
            time.sleep(0.1)
        self.assertIn("names no certificate", ask(self.at, "/radios/attic/call", {"sdp": "v=0"})[2]["error"])
        self.assertEqual(said["error"], "that offer cannot be answered")

    def test_a_radio_nobody_enrolled_ends_with_the_reason(self):
        proc, _ = start("remote.py", env={"WAVEGLASS_REMOTE_RADIO": self.base, "WAVEGLASS_RENDEZVOUS": self.at, "WAVEGLASS_STUN": "",
                                          "WAVEGLASS_REMOTE_ID": "cellar", "WAVEGLASS_REMOTE_SECRET": SECRET, "WAVEGLASS_REMOTE_KEY": KEY})
        _, err = proc.communicate(timeout=20)
        self.assertEqual(proc.returncode, 1)
        self.assertIn("the rendezvous refuses this radio: no radio of that id and secret", err)

    def test_a_radio_that_stops_ends_the_stream_and_the_connection_stays(self):
        radio, base = procs.spawn("--device", "driver=sim")
        self.remote(WAVEGLASS_REMOTE_RADIO=base)

        async def left_alone(page):
            ended = asyncio.Event()
            frames = page.pc.createDataChannel("frames")
            frames.on("close", ended.set)
            await page.ask("status")
            await asyncio.to_thread(procs.stop, radio)
            await asyncio.wait_for(ended.wait(), 20)
            self.assertEqual((await page.ask("status"))["code"], 503)
            again = asyncio.Event()
            page.pc.createDataChannel("audio").on("close", again.set)
            await asyncio.wait_for(again.wait(), 20)
        self.talk(left_alone, KEY)

    def test_it_waits_for_its_radio_and_for_the_rendezvous(self):
        bridge = mock.Mock()
        bridge.about.side_effect = [contract.Absent("the radio does not answer"), {"driver": "sim", "device": "Sim", "simulated": True}]
        bridge.status.return_value = {"limits": {"freq": [1e6, 6e9], "modes": {"wfm": {}}}}
        env = {"WAVEGLASS_RENDEZVOUS": "https://rendezvous.example", "WAVEGLASS_REMOTE_ID": "attic", "WAVEGLASS_REMOTE_SECRET": SECRET,
               "WAVEGLASS_REMOTE_KEY": KEY}
        with mock.patch.dict(os.environ, env), mock.patch.object(remote, "Bridge", return_value=bridge), \
                mock.patch.object(remote, "RETRY_S", (0, 0.01)), mock.patch("builtins.print"):
            reception = remote.reception(remote.settings([]))
            self.assertEqual(reception.host.about["covers"], [1, 6000])
            # the rendezvous is away twice, then the caller it brings is lost with it again
            refused = urllib.error.HTTPError("", 401, "", {}, io.BytesIO(b'{"error": "not you"}'))
            reception.desk = mock.Mock()
            reception.desk.wait.side_effect = [OSError("away"), ValueError("no JSON"), {"call": "1", "sdp": OFFER}, OSError("away"), refused]
            reception.desk.answer.side_effect = OSError("away")
            with self.assertRaisesRegex(SystemExit, "refuses this radio: not you"):
                asyncio.run(reception.run())
            self.assertFalse(reception.here)

    def test_a_radio_that_says_what_the_schema_does_not_know_ends_with_the_reason(self):
        with mock.patch.object(remote, "settings"), mock.patch.object(remote, "reception", side_effect=contract.ContractError("no such mode")), \
                self.assertRaisesRegex(SystemExit, "remote: no such mode"):
            remote.main()

    def relay_api(self, said, code=201):
        """The service that gives a relay's credentials, and what it was asked."""
        asked = []

        class Api(BaseHTTPRequestHandler):
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                asked.append((self.path, self.headers["Authorization"], body["ttl"]))
                self.send_response(code)
                self.end_headers()
                self.wfile.write(json.dumps(said).encode())

            def log_message(self, *_):
                pass
        server = ThreadingHTTPServer(("127.0.0.1", 0), Api)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return {"WAVEGLASS_RELAY_API": f"http://127.0.0.1:{server.server_address[1]}/keys", "WAVEGLASS_RELAY_KEY": "k1",
                "WAVEGLASS_RELAY_TOKEN": "hush"}, asked

    @unittest.skipUnless(TURNSERVER, "coturn is not installed")
    def test_two_networks_without_a_direct_way_meet_at_the_relay(self):
        at = remote_address()
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.bind((at, 0))
            port = probe.getsockname()[1]
        turn = subprocess.Popen([TURNSERVER, "-n", "--no-cli", "--no-tls", "--no-dtls", "--lt-cred-mech", "--realm=test", "--user=u:p",
                                 f"--listening-ip={at}", f"--relay-ip={at}", f"--listening-port={port}", "--log-file=stdout"],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(turn.wait)
        self.addCleanup(turn.terminate)
        time.sleep(1)
        env, asked = self.relay_api({"iceServers": [{"urls": ["stun:stun.example:3478"]},
                                                    {"urls": [f"turn:{at}:{port}?transport=udp"], "username": "u", "credential": "p"}]})
        self.remote(**env)

        async def go():
            pc = aiortc.RTCPeerConnection()
            page = Page(pc)
            try:
                await pc.setLocalDescription(await pc.createOffer())
                # neither side can be reached directly: the page names a port nobody listens on, and
                # of the radio's addresses the page is told the relay's alone
                offer = nowhere(pc.localDescription.sdp, at)
                asked_at = time.monotonic()
                said = (await asyncio.to_thread(ask, self.at, "/radios/attic/call", {"sdp": offer}))[2]
                self.assertLess(time.monotonic() - asked_at, 4, "a relay that answers is not waited for further")
                self.assertIn(" typ relay raddr 0.0.0.0 rport 0", said["sdp"])
                kept = "".join(x for x in said["sdp"].splitlines(keepends=True) if "a=candidate:" not in x or "typ relay" in x)
                await pc.setRemoteDescription(aiortc.RTCSessionDescription(kept, "answer"))
                await asyncio.wait_for(page.ready.wait(), 20)
                self.assertEqual((await page.ask("hello"))["ok"]["radio"]["name"], "Simulated radio (sim/stations.json)")
                self.assertEqual(len(await page.hear("frames", 3)), 3)
            finally:
                await pc.close()
        asyncio.run(go())
        self.assertEqual(asked, [("/keys/k1/credentials/generate-ice-servers", "Bearer hush", remote.RELAY_TTL_S)])

    def test_a_relay_that_gives_nothing_leaves_the_direct_way(self):
        env, asked = self.relay_api({"error": "no such key"}, 403)
        self.remote(**env)

        async def status(page):
            self.assertIn("ok", await page.ask("status"))
        self.talk(status, KEY)
        self.assertEqual(len(asked), 1)
        env, _ = self.relay_api({"what": "no servers"})
        with mock.patch("builtins.print") as told:
            self.assertEqual(remote.Relay(env["WAVEGLASS_RELAY_API"], "k1", "hush").servers(), [])
        self.assertNotIn("hush", str(told.call_args), "a secret is not written down")

    def reached(self, caller, change=lambda sdp: sdp):
        """How long `caller` took to answer a page's offer (s), its answer, and that the two connected."""
        async def go():
            pc = aiortc.RTCPeerConnection()
            pc.createDataChannel("api")
            it = caller()
            try:
                await pc.setLocalDescription(await pc.createOffer())
                asked = time.monotonic()
                said = await it.answer({"sdp": change(pc.localDescription.sdp)})
                took = time.monotonic() - asked
                await pc.setRemoteDescription(aiortc.RTCSessionDescription(said["sdp"], "answer"))
                for _ in range(100):
                    if it.pc.connectionState == "connected":
                        break
                    await asyncio.sleep(0.1)
                self.assertEqual(it.pc.connectionState, "connected")
                return took, said["sdp"]
            finally:
                await it.close()
                await pc.close()
        return asyncio.run(go())

    def test_a_relay_that_is_late_is_asked_once_more(self):
        host = mock.Mock(key=KEY)
        host.admit.return_value = True
        heard = set()
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as mute:
            mute.bind(("127.0.0.1", 0))
            mute.settimeout(0.2)
            relay = [aiortc.RTCIceServer(urls=f"turn:127.0.0.1:{mute.getsockname()[1]}?transport=udp", username="u", credential="p")]
            with mock.patch("builtins.print") as told, mock.patch.object(remote, "RELAY_TRY_S", 0.6):
                took, sdp = self.reached(lambda: remote.Caller(host, [], relay))
            with contextlib.suppress(TimeoutError):
                while True:
                    heard.add(mute.recvfrom(2048)[1])
        self.assertIn("asked once more", str(told.call_args_list))
        self.assertEqual(len(heard), 2, "each question leaves from a port of its own")
        self.assertNotIn("typ relay", sdp)
        self.assertLess(took, 3, "the caller is answered without waiting aioice's 5 s")

    def test_only_the_way_out_is_asked_for_its_public_address(self):
        """An address no answer comes back to (Tailscale's, a bridge's) made every caller wait 5 s."""
        host, at, asked = mock.Mock(key=KEY), remote_address(), []
        host.admit.return_value = True
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as server:
            server.bind((at, 0))

            def answer():
                with contextlib.suppress(OSError):
                    while True:
                        data, source = server.recvfrom(2048)
                        asked.append(source[0])
                        said = remote.ice.stun.Message(message_method=remote.ice.stun.Method.BINDING, message_class=remote.ice.stun.Class.RESPONSE,
                                                       transaction_id=remote.ice.stun.parse_message(data).transaction_id)
                        said.attributes["XOR-MAPPED-ADDRESS"] = ("203.0.113.7", 40000)
                        server.sendto(bytes(said), source)
            threading.Thread(target=answer, daemon=True).start()
            stun = f"stun:{at}:{server.getsockname()[1]}"
            with mock.patch.object(remote.ice, "get_host_addresses", lambda **_: [at, "127.0.0.1"]):
                took, sdp = self.reached(lambda: remote.Caller(host, [stun], []))
        self.assertIn("203.0.113.7 40000 typ srflx", sdp)
        self.assertEqual(set(asked), {at})
        self.assertLess(took, 2)

    def test_a_page_s_hidden_name_is_not_looked_for_when_there_is_a_relay(self):
        hidden = "a=candidate:1 1 udp 2122260223 0a1b2c3d-0000-4000-8000-000000000000.local 50000 typ host\r\n"
        self.assertEqual(remote.without_names(OFFER + hidden), OFFER)
        kept = "a=candidate:1 1 udp 2122260223 192.0.2.7 50000 typ host\r\n"
        self.assertEqual(remote.without_names(OFFER + kept), OFFER + kept)

    def test_a_stream_of_a_silent_radio_is_let_go_of_too(self):
        caller = mock.Mock()
        left = threading.Event()

        def silent():
            yield "one"
            left.set()
            yield None
            self.fail("the radio was still asked")
        caller.gone.is_set.return_value = False
        self.assertEqual(list(remote.Caller._while_wanted(caller, silent(), left)), ["one"])

    def test_a_firewall_can_name_its_ports(self):
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.bind(("127.0.0.1", 0))
            first = min(probe.getsockname()[1], 65000)
        self.remote(WAVEGLASS_REMOTE_PORTS=f"{first}-{first + 99}")

        async def where(page):
            ports = {int(line.split()[5]) for line in page.said["sdp"].splitlines() if line.startswith("a=candidate:")}
            self.assertTrue(ports)
            self.assertLessEqual(ports, set(range(first, first + 100)))
            self.assertIn("ok", await page.ask("status"))
        self.talk(where, KEY)

    def test_a_taken_port_is_passed_over_and_another_fault_is_told(self):
        async def go():
            loop, at = asyncio.get_running_loop(), "127.0.0.1"
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as taken:
                taken.bind((at, 0))
                port = taken.getsockname()[1]
                plain, _ = await loop.create_datagram_endpoint(asyncio.DatagramProtocol, local_addr=(at, 0))
                other = plain.get_extra_info("sockname")[1]
                plain.close()
                await asyncio.sleep(0)
                remote.keep_to(loop, [port, other])
                for _ in range(8):  # the order is random: the taken one comes first in half of them
                    way, _ = await loop.create_datagram_endpoint(asyncio.DatagramProtocol, local_addr=(at, 0))
                    self.assertEqual(way.get_extra_info("sockname")[1], other)
                    way.close()
                    await asyncio.sleep(0)
            # a port that is named, or none asked for, is as it was
            way, _ = await loop.create_datagram_endpoint(asyncio.DatagramProtocol, local_addr=(at, port))
            self.assertEqual(way.get_extra_info("sockname")[1], port)
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as second:
                second.bind((at, other))
                with self.assertRaisesRegex(OSError, "is taken"):
                    await loop.create_datagram_endpoint(asyncio.DatagramProtocol, local_addr=(at, 0))
            way.close()
            with self.assertRaises(OSError) as fault:
                await loop.create_datagram_endpoint(asyncio.DatagramProtocol, local_addr=("192.0.2.1", 0))
            self.assertNotEqual(fault.exception.errno, errno.EADDRINUSE)
        asyncio.run(go())

    def test_nobody_who_never_comes_is_waited_for(self):
        async def go():
            caller = remote.Caller(mock.Mock(), [])
            with mock.patch.object(remote, "CONNECT_S", 1):
                await caller.stay()
            return caller.gone.is_set()
        self.assertTrue(asyncio.run(go()))

    def test_a_close_that_was_cancelled_or_never_ends_holds_nobody(self):
        async def go():
            begun = asyncio.Event()

            async def never():
                begun.set()
                await asyncio.sleep(60)
            caller, other = remote.Caller(mock.Mock(), []), remote.Caller(mock.Mock(), [])
            with mock.patch.object(caller.pc, "close", never), mock.patch.object(remote, "CONNECT_S", 0):
                leaving = asyncio.create_task(caller.stay())
                await begun.wait()
                leaving.cancel()  # the program ends while the page leaves
                with self.assertRaises(asyncio.CancelledError):
                    await leaving
                await asyncio.wait_for(caller.close(), 1)
            with mock.patch.object(other.pc, "close", never), mock.patch.object(remote, "CLOSE_S", 0.05):
                await asyncio.wait_for(other.close(), 1)
            await caller.pc.close()
            await other.pc.close()
        asyncio.run(go())

    def test_the_answer_without_the_key_names_no_address_inside(self):
        sdp = "v=0\r\na=candidate:1 1 udp 9 198.51.100.9 5 typ host\r\na=candidate:2 1 udp 9 192.0.2.7 5 typ srflx raddr 198.51.100.9 rport 5\r\n"
        self.assertNotIn("198.51.100.9", remote.public(sdp))
        self.assertIn("192.0.2.7", remote.public(sdp))

    def test_settings_hold_the_secrets_to_a_length(self):
        good = {"WAVEGLASS_RENDEZVOUS": "https://rendezvous.example", "WAVEGLASS_REMOTE_ID": "attic",
                "WAVEGLASS_REMOTE_SECRET": SECRET, "WAVEGLASS_REMOTE_KEY": KEY}
        for change in ({}, {"WAVEGLASS_REMOTE_KEY": "", "WAVEGLASS_REMOTE_LISTEN": "all"}):
            with mock.patch.dict(os.environ, {**good, **change}):
                self.assertEqual(remote.settings([]).id, "attic")
                self.assertEqual(remote.settings(["--ports", "60100-60199"]).ports, range(60100, 60200))
                self.assertEqual((remote.settings(["--ports", "60100"]).ports, remote.settings([]).ports), (range(60100, 60101), range(0)))
                for bad in ("80-90", "60199-60100", "65000-70000", "many"):
                    with mock.patch("sys.stderr"), self.assertRaises(SystemExit):
                        remote.settings(["--ports", bad])
        for change in ({"WAVEGLASS_RENDEZVOUS": ""}, {"WAVEGLASS_REMOTE_ID": ""}, {"WAVEGLASS_REMOTE_SECRET": "short"},
                       {"WAVEGLASS_REMOTE_KEY": "short"}, {"WAVEGLASS_REMOTE_KEY": ""}, {"WAVEGLASS_RELAY_KEY": "k1"}):
            with mock.patch.dict(os.environ, {**good, **change}), mock.patch("sys.stderr"), self.assertRaises(SystemExit):
                remote.settings([])


def remote_address():
    """An address of this machine that is not the loopback: aioice offers no other."""
    from aioice.ice import get_host_addresses
    return get_host_addresses(True, False)[0]


def nowhere(sdp, at):
    """The offer with one candidate alone, where nobody listens."""
    lines = [x for x in sdp.splitlines(keepends=True) if not x.startswith("a=candidate:")]
    return "".join(lines) + f"a=candidate:1 1 udp 1 {at} 9 typ host\r\n"


class Page:
    """The page's end: its channel of questions and the streams it opens."""

    def __init__(self, pc):
        self.pc, self.ready, self.answers, self.n = pc, asyncio.Event(), asyncio.Queue(), 0
        self.api = pc.createDataChannel("api")
        self.api.on("open", self.ready.set)
        self.api.on("message", lambda text: self.answers.put_nowait(json.loads(text)))

    async def ask(self, what, **more):
        self.n += 1
        self.api.send(json.dumps({"n": self.n, "do": what, **more}))
        said = await asyncio.wait_for(self.answers.get(), 20)
        assert said["n"] == self.n
        return said

    async def hear(self, kind, count):
        got = asyncio.Queue()
        channel = self.pc.createDataChannel(kind)
        channel.on("message", got.put_nowait)
        out = [await asyncio.wait_for(got.get(), 20) for _ in range(count)]
        channel.close()
        return out


if __name__ == "__main__":
    unittest.main()
