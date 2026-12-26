"""The radios the server can drive: one record per radio, drivers/<id>.json, checked against server/driver.schema.json.

A record says what the hardware takes (rates, tuning range, gain stages, switches, its filter and
its quirks); this module turns it into the defaults, the check of a request, the limits a page
builds its controls from, and the SoapySDR calls. Another radio is another record.
"""

import json
from pathlib import Path

try:
    from .contract import ContractError, ParamError, check, schema
except ImportError:  # run as a script
    from contract import ContractError, ParamError, check, schema

DRIVERS = Path(__file__).resolve().parent.parent / "drivers"
DEFAULT = "hackrf"
FLAT = ("lna", "vga", "amp")  # the request fields older than `gains` and `switches`: a radio with
# a stage or switch of that name takes and answers both forms


def names(root=DRIVERS):
    return sorted(p.stem for p in Path(root).glob("*.json"))


def driver_of(device_args):
    """The driver a SoapySDR argument string names: its `driver` key, else the default."""
    args = dict(a.split("=", 1) for a in device_args.split(",") if "=" in a)
    return args.get("driver", "").strip() or DEFAULT


class Driver:
    def __init__(self, name, root=DRIVERS, record=None):
        """`record` is one the server of many radios made of a driver of one's own."""
        if record is None and name not in names(root):
            raise ContractError(f"no radio {name}: drivers/ has {', '.join(names(root))}")
        at = f"drivers/{name}.json"
        r = self.record = check(record or json.loads((Path(root) / f"{name}.json").read_text(encoding="utf-8")),
                                schema("driver"), at)
        if r["match"]["driver"] != name:
            raise ContractError(f"{at} is named after another driver than its match: {r['match']['driver']}")
        if r["default_rate"] not in r["rates"]:
            raise ContractError(f"{at}: default_rate is none of its rates")
        for g in r["gains"]:
            if g["default"] not in self._steps(g):
                raise ContractError(f"{at}: the default of {g['id']} is no step of its range")
        self.id, self.label = name, r["label"]
        self.gains = {g["id"]: g for g in r["gains"]}
        self.switches = {s["id"]: s for s in r["switches"]}

    @staticmethod
    def _steps(gain):
        return range(gain["min"], gain["max"] + 1, gain["step"])

    def defaults(self):
        return self._flat({"gains": {k: g["default"] for k, g in self.gains.items()},
                           "switches": {k: s["default"] for k, s in self.switches.items()}})

    @staticmethod
    def _flat(front):
        both = {**front["gains"], **front["switches"]}
        return {**{k: both[k] for k in FLAT if k in both}, **front}

    def takes(self, key):
        return key in ("gains", "switches") or (key in FLAT and (key in self.gains or key in self.switches))

    def front_end(self, update, current):
        """The gains and switches of `current` with those `update` names, checked, in both forms."""
        front = {"gains": dict(current["gains"]), "switches": dict(current["switches"])}
        asked = [(k, update[k]) for k in FLAT if k in update]
        for form in ("gains", "switches"):
            if not isinstance(update.get(form, {}), dict):
                raise ParamError(f"{form} must be an object")
            asked += [(k, v) for k, v in update.get(form, {}).items()
                      if self._known(k, form)]
        for key, value in asked:
            if key in self.switches:
                if not isinstance(value, bool):
                    raise ParamError(f"{key} must be true or false")
                front["switches"][key] = value
            else:
                front["gains"][key] = self._gain(self.gains[key], value)
        return self._flat(front)

    def _known(self, key, form):
        have = getattr(self, form)
        if key not in have:
            raise ParamError(f"this radio's {form} are {', '.join(have) or 'none'}, not {key}")
        return True

    def _gain(self, g, value):
        num = number(g["id"], value)
        if num not in self._steps(g):
            raise ParamError(f"{g['id']} must be {g['min']}..{g['max']} in steps of {g['step']} dB")
        return num

    def limits(self):
        """What a page builds its controls from."""
        r = self.record
        return {"rates": r["rates"], "freq": [r["freq"]["min"], r["freq"]["max"]], "dc_spike": r["dc_spike"],
                "gains": [{k: g[k] for k in ("id", "label", "min", "max", "step", "default")} for g in r["gains"]],
                "switches": [{k: s[k] for k in ("id", "label", "default")} for s in r["switches"]]}

    def open(self, args):
        """The device, and SoapySDR's word for receiving."""
        if self.id == "sim":
            import sim
            return sim.SimDevice(paced=True), sim.SOAPY_SDR_RX
        import SoapySDR
        return SoapySDR.Device(args), SoapySDR.SOAPY_SDR_RX

    def configure(self, dev, rx, params, was=None):
        """Set what `params` changes of `was` (None: a device just opened, so everything)."""
        was = was or {"gains": {}, "switches": {}}
        if was.get("rate") != params["rate"]:
            dev.setSampleRate(rx, 0, params["rate"])
            dev.setBandwidth(rx, 0, params["rate"] * self.record["usable_bandwidth"])
        if was.get("freq") != params["freq"]:
            dev.setFrequency(rx, 0, params["freq"])
        if self.record["agc"] and not was["gains"]:
            dev.setGainMode(rx, 0, False)
        for key, db in params["gains"].items():
            if was["gains"].get(key) != db:
                dev.setGain(rx, 0, self.gains[key]["element"], db)
        for key, on in params["switches"].items():
            if was["switches"].get(key) == on:
                continue
            how, state = self.switches[key], "on" if on else "off"
            if "gain" in how:
                dev.setGain(rx, 0, how["gain"]["element"], how["gain"][state])
            else:
                dev.writeSetting(how["setting"]["key"], how["setting"][state])


def number(key, value):
    try:
        return int(round(float(value)))
    except (TypeError, ValueError, OverflowError):
        raise ParamError(f"{key} must be a number") from None


def found():
    """The devices SoapySDR sees now: the driver, the label and what tells each apart."""
    import SoapySDR
    return [{k: str(d[k]) for k in ("driver", "label", "serial") if k in d} for d in SoapySDR.Device.enumerate()]
