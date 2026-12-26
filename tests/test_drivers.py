"""The radios' records (drivers/*.json) and what the server makes of them."""

import contextlib
import io
import json
import queue
import sys
import tempfile
import time
import types
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))

import contract  # noqa: E402
import drivers  # noqa: E402
import radio as layer  # noqa: E402
from contract import ContractError, ParamError, check  # noqa: E402
from radio import defaults, validate_params  # noqa: E402
from sim import SimDevice  # noqa: E402
import waveglass  # noqa: E402


class CheckTest(unittest.TestCase):
    def test_a_schema_refuses_what_it_does_not_allow(self):
        rule = {"type": "object", "additionalProperties": False, "required": ["a"], "properties": {
            "a": {"type": "integer", "minimum": 2, "maximum": 8, "multipleOf": 2},
            "b": {"type": "string", "pattern": "^x+$"}, "c": {"enum": [1, 2]}, "d": {"const": "k"},
            "e": {"type": "array", "minItems": 1, "items": {"type": "boolean"}},
            "f": {"type": "object", "additionalProperties": {"type": "string"}},
            "g": {"oneOf": [{"required": ["x"]}, {"required": ["y"]}]}}}
        good = {"a": 4, "b": "xx", "c": 2, "d": "k", "e": [True], "f": {"z": "s"}, "g": {"x": 1}}
        self.assertIs(check(good, rule), good)
        for edit, why in (({"a": 1}, "at least 2"), ({"a": 10}, "at most 8"), ({"a": 5}, "multiple of 2"),
                          ({"a": True}, "type integer"), ({"a": "4"}, "type integer"), ({"b": "xy"}, "match"),
                          ({"b": "x\n"}, "match"), ({"c": 3}, "one of"), ({"d": "K"}, "must be k"), ({"e": []}, "at least 1 item"),
                          ({"e": [1]}, r"the record\.e\[0\] must be of type boolean"), ({"f": {"z": 1}}, "type string"),
                          ({"g": {"x": 1, "y": 1}}, "exactly one"), ({"g": {}}, "exactly one"), ({"h": 1}, "no field 'h'")):
            with self.subTest(edit=edit), self.assertRaisesRegex(ContractError, why):
                check({**good, **edit}, rule)
        with self.assertRaisesRegex(ContractError, "must have a"):
            check({}, rule)
        with self.assertRaisesRegex(ContractError, "nothing checks: format"):
            check("x", {"type": "string", "format": "uri"})


class RecordsTest(unittest.TestCase):
    def test_every_record_holds_and_the_api_document_covers_them_all(self):
        every = [drivers.Driver(n) for n in drivers.names()]
        self.assertEqual([d.id for d in every], ["hackrf", "rtlsdr", "sim"])
        self.assertEqual({d.id: d.record["tested"] for d in every}, {"hackrf": True, "rtlsdr": True, "sim": True})
        params = json.loads((ROOT / "server" / "openapi.json").read_text())["components"]["schemas"]["Params"]["properties"]
        self.assertEqual(params["rate"]["enum"], sorted({r for d in every for r in d.record["rates"]}))
        self.assertEqual((params["freq"]["minimum"], params["freq"]["maximum"]),
                         (min(d.record["freq"]["min"] for d in every), max(d.record["freq"]["max"] for d in every)))
        for d in every:
            self.assertEqual(validate_params({}, driver=d), defaults(d), d.id)
            self.assertLessEqual(set(defaults(d)), set(params), d.id)
            # the receiver takes every rate offered
            for rate in d.record["rates"]:
                layer.fm.Demod(rate, 0, "wfm")
                layer.fm.Channel(rate, 0)

    def test_a_record_that_contradicts_itself_is_refused(self):
        good = json.loads((ROOT / "drivers" / "hackrf.json").read_text())
        with tempfile.TemporaryDirectory() as tmp:
            def load(edit, name="hackrf"):
                Path(tmp, f"{name}.json").write_text(json.dumps({**good, **edit}))
                return drivers.Driver(name, tmp)

            self.assertEqual(load({}).label, "HackRF")
            gain = {**good["gains"][0], "default": 5}
            for edit, why in (({"default_rate": 3_000_000}, "default_rate is none"), ({"gains": [gain]}, "the default of lna"),
                              ({"rates": [2_048_000]}, "multiple of 400000"), ({"antenna": 1}, "no field 'antenna'")):
                with self.subTest(edit=edit), self.assertRaisesRegex(ContractError, f"drivers/hackrf.json.*{why}"):
                    load(edit)
            with self.assertRaisesRegex(ContractError, "another driver than its match: hackrf"):
                load({}, "airspy")
            with self.assertRaisesRegex(ContractError, "no radio limesdr: drivers/ has airspy, hackrf"):
                drivers.Driver("limesdr", tmp)

    def test_the_device_arguments_name_the_driver(self):
        for args, name in (("driver=hackrf", "hackrf"), ("driver=rtlsdr,serial=1", "rtlsdr"), ("serial=1", "hackrf"),
                           ("", "hackrf"), ("driver=sim", "sim")):
            self.assertEqual(drivers.driver_of(args), name, args)


class FrontEndTest(unittest.TestCase):
    def test_a_hackrf_takes_its_old_fields_and_the_generic_ones(self):
        p = validate_params({"lna": 16, "amp": True})
        self.assertEqual((p["lna"], p["gains"], p["amp"], p["switches"]), (16, {"lna": 16, "vga": 20}, True, {"amp": True}))
        p = validate_params({"gains": {"vga": 30}, "switches": {"amp": False}}, p)
        self.assertEqual((p["lna"], p["vga"], p["amp"]), (16, 30, False))
        for update, why in (({"gains": {"tuner": 1}}, "this radio's gains are lna, vga, not tuner"),
                            ({"gains": 5}, "gains must be an object"), ({"gains": {"lna": 5}}, r"lna must be 0\.\.40 in steps of 8 dB"),
                            ({"lna": 48}, "lna must be"), ({"lna": "x"}, "lna must be a number"), ({"mode": []}, "mode must be"),
                            ({"switches": {"amp": 1}}, "amp must be true or false")):
            with self.subTest(update=update), self.assertRaisesRegex(ParamError, why):
                validate_params(update, p)

    def test_an_rtl_sdr_has_its_own_gains_and_none_of_the_hackrfs(self):
        rtl = drivers.Driver("rtlsdr")
        p = validate_params({"gains": {"tuner": 40}, "switches": {"biastee": True}, "rate": 1_200_000}, driver=rtl)
        self.assertEqual((p["gains"], p["switches"], p["rate"]), ({"tuner": 40}, {"biastee": True}, 1_200_000))
        self.assertNotIn("lna", p)
        for update, why in (({"lna": 8}, "unknown parameter: lna"), ({"rate": 8_000_000}, "rate must be one of"),
                            ({"freq": 2.4e9}, r"freq must be within 24000000\.\.1766000000 Hz")):
            with self.subTest(update=update), self.assertRaisesRegex(ParamError, why):
                validate_params(update, driver=rtl)


class FakeRtl(SimDevice):
    """SoapySDR's surface as the RTL-SDR record uses it, over the simulator's air: no RTL-SDR is
    here, so this proves the calls the server makes and nothing about the hardware."""

    calls = []

    def __init__(self, args):
        super().__init__(paced=True)
        self.calls.append(("open", args))

    def __getattribute__(self, name):
        got = super().__getattribute__(name)
        if name not in ("setSampleRate", "setBandwidth", "setFrequency", "setGainMode", "setupStream"):
            return got

        def noted(*a):
            self.calls.append((name, *(a[1:] if name == "setupStream" else a[2:])))
            return got(*a)
        return noted

    def setGainMode(self, _dir, _ch, automatic):
        pass

    def setGain(self, _dir, _ch, name, value):
        self.calls.append(("setGain", name, value))

    def writeSetting(self, key, value):
        self.calls.append(("writeSetting", key, value))


class RtlTest(unittest.TestCase):
    def test_a_radio_runs_from_its_record_alone(self):
        FakeRtl.calls.clear()
        kept = sys.modules.get("SoapySDR")
        soapy = types.ModuleType("SoapySDR")
        soapy.Device, soapy.SOAPY_SDR_RX = FakeRtl, 1
        sys.modules["SoapySDR"] = soapy
        r = layer.Radio("driver=rtlsdr")
        r.scout = None
        q = r.subscribe(r.frames)
        try:
            f = json.loads(q.get(timeout=10))
            self.assertEqual((f["rate"], f["gain"], f["simulated"]), (2_400_000, {"tuner": 30, "biastee": False}, False))
            # opened: everything set, the tuner's own gain control off
            self.assertEqual(FakeRtl.calls, [("open", "driver=rtlsdr"), ("setSampleRate", 2_400_000), ("setBandwidth", 1_920_000.0),
                                             ("setFrequency", 98_000_000), ("setGainMode", False), ("setGain", "TUNER", 30),
                                             ("writeSetting", "biastee", "false"), ("setupStream", "CF32")])
            FakeRtl.calls.clear()
            r.tune({"gains": {"tuner": 12}, "switches": {"biastee": True}})
            deadline = time.monotonic() + 10
            while f["gain"] != {"tuner": 12, "biastee": True} and time.monotonic() < deadline:
                f = json.loads(q.get(timeout=5))
            # only what changed
            self.assertEqual(FakeRtl.calls, [("setGain", "TUNER", 12), ("writeSetting", "biastee", "true")])
        except queue.Empty:
            self.fail(r.state["error"])
        finally:
            r.frames.remove(q)
            if kept is None:
                del sys.modules["SoapySDR"]
            else:
                sys.modules["SoapySDR"] = kept
        self.assertEqual(r.about()["driver"], "rtlsdr")
        self.assertEqual(r.driver.limits()["gains"], [{"id": "tuner", "label": "Tuner gain", "min": 0, "max": 49, "step": 1, "default": 30}])
        # its spectrum keeps a carrier at the centre: this tuner leaves no spike there
        self.assertIn(512, [p["bin"] for p in f["peaks"]])

    def test_the_look_for_devices_names_all_and_the_server_picks_those_a_record_drives(self):
        seen = [{"driver": "hackrf", "label": "HackRF One", "serial": "1", "part_id": "x"}, {"driver": "audio", "label": "A microphone"}]
        soapy = types.ModuleType("SoapySDR")
        soapy.Device = type("Device", (), {"enumerate": staticmethod(lambda *_: seen)})
        said = io.StringIO()
        with mock.patch.dict(sys.modules, {"SoapySDR": soapy}), mock.patch.object(sys, "argv", ["waveglass", "--find"]), contextlib.redirect_stdout(said):
            waveglass.main()
        self.assertEqual(json.loads(said.getvalue()), [{"driver": "hackrf", "label": "HackRF One", "serial": "1"}, {"driver": "audio", "label": "A microphone"}])

    def test_a_worker_drives_by_the_record_it_is_given(self):
        own = {**drivers.Driver("rtlsdr").record, "label": "Attic"}
        with mock.patch.dict(layer.os.environ, {"WAVEGLASS_DRIVER_RECORD": json.dumps(own)}):
            self.assertEqual(layer.Radio("driver=rtlsdr").about()["device"], "Attic")
        with self.assertRaises(drivers.ContractError):
            drivers.Driver("rtlsdr", record={"schema": "waveglass-driver/1"})

    def test_the_status_tells_the_driver_and_its_library(self):
        r = layer.Radio("driver=hackrf")
        kept = layer._run_cmd, layer.devices
        layer._run_cmd = lambda args: "libhackrf version: 2024.02\nmore" if args == ["hackrf_info"] else "active"
        layer.devices = lambda *_a, **_k: [{"driver": "hackrf"}]
        try:
            s = r.status()
        finally:
            layer._run_cmd, layer.devices = kept
        self.assertEqual((s["versions"], s["driver"]), ({"libhackrf": "2024.02"}, {"id": "hackrf", "label": "HackRF", "tested": True}))
        self.assertEqual((s["limits"]["freq"], s["limits"]["dc_spike"]), ([1_000_000, 6_000_000_000], True))
        self.assertEqual(contract.STREAMS["audio"], f"audio/L16; rate={layer.fm.AUDIO_RATE}; channels=2")


if __name__ == "__main__":
    unittest.main()
