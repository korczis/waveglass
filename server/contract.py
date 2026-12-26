"""The contracts between the layers: what a radio offers the web, how it refuses, and the check of every record that comes from outside.

The web server (web.py) serves any object with the methods of RadioPort: the radio of its own
process (radio.py) or one behind a bridge (gateway.py). Neither side imports the other; both import
this module, which imports nothing of waveglass.
"""

import json
import re
from pathlib import Path
from typing import Protocol

FRAME = "frame/1"           # the spectrum frame's schema
BEACON = "waveglass-bridge/1"  # what a bridge announces (bridge-beacon.schema.json)
# What each stream carries: RadioPort.stream(kind), and the media type the web sends it as.
STREAMS = {"frames": "text/event-stream", "smooth": "text/event-stream",
           "audio": "audio/L16; rate=48000; channels=2",
           "iq": "application/octet-stream"}
# What a radio says of itself in about(): the beacon's fields but its schema and port.
ABOUT = ("id", "name", "driver", "device", "simulated", "frame", "tune_needs_token")


class Refused(Exception):
    """A radio's answer when it does not do what was asked: one of the four below, a sentence, and
    any `detail` a program may want."""

    def __init__(self, message, /, **detail):
        super().__init__(message)
        self.detail = detail


class ParamError(Refused, ValueError):
    """The request is wrong: another one may be right."""


class Denied(Refused):
    """The request needs a credential it does not carry."""


class Busy(Refused):
    """Too many requests: a later one may pass."""


class Absent(Refused):
    """The radio, or the bridge to it, does not answer now."""


class RadioPort(Protocol):
    """What the web asks of a radio, wherever it is. Each method may raise Refused."""

    def about(self):
        """Who it is: a dict of ABOUT."""

    def status(self):
        """The answer of GET /api/status: device, tuning in force, limits, state."""

    def tuning(self):
        """The tuning in force."""

    def ready(self):
        """(whether the radio is present and delivers, a dict that says why)."""

    def snapshot(self):
        """One fresh frame, as JSON text."""

    def tune(self, update, authorization=""):
        """Change the tuning; `authorization` is the credential as it was presented."""

    def stream(self, kind):
        """An iterator with close(): the items of STREAMS[kind], None when none came for a while.
        frames and smooth give JSON text, audio and iq give bytes; it ends when the radio has no more."""


class Directory(Protocol):
    """The radios a web server reaches."""

    def bridges(self):
        """Every radio, the default first: dicts of ABOUT with source, online and last_seen_s."""

    def find(self, bridge):
        """The RadioPort `bridge` names, the default one for an empty name; Absent for no radio."""


class ContractError(ValueError):
    pass


_TYPES = {"object": dict, "array": list, "string": str, "boolean": bool, "integer": int, "number": (int, float)}
_KNOWN = {"$schema", "title", "description", "type", "const", "enum", "pattern", "minimum", "maximum", "multipleOf",
          "minItems", "items", "required", "properties", "additionalProperties", "oneOf"}


def schema(name):
    return json.loads((Path(__file__).resolve().parent / f"{name}.schema.json").read_text(encoding="utf-8"))


def check(value, rule, at="the record"):
    """`value`, when it matches the JSON Schema `rule`; else a ContractError naming what does not.
    Only the keywords of _KNOWN are read, and a rule with another one is refused, never half checked."""
    unread = set(rule) - _KNOWN
    if unread:
        raise ContractError(f"{at}: a schema keyword nothing checks: {', '.join(sorted(unread))}")

    def need(ok, why):
        if not ok:
            raise ContractError(f"{at} {why}")

    if "type" in rule:
        # to Python true is an integer; to JSON it is not
        need(isinstance(value, _TYPES[rule["type"]]) and (rule["type"] == "boolean" or not isinstance(value, bool)),
             f"must be of type {rule['type']}")
    if "const" in rule:
        need(value == rule["const"], f"must be {rule['const']}")
    if "enum" in rule:
        need(value in rule["enum"], f"must be one of {rule['enum']}")
    if "pattern" in rule:
        need(re.search(rule["pattern"], value) and not value.endswith("\n"), f"must match {rule['pattern']}")
    if "minimum" in rule:
        need(value >= rule["minimum"], f"must be at least {rule['minimum']}")
    if "maximum" in rule:
        need(value <= rule["maximum"], f"must be at most {rule['maximum']}")
    if "multipleOf" in rule:
        need(value % rule["multipleOf"] == 0, f"must be a multiple of {rule['multipleOf']}")
    if "minItems" in rule:
        need(len(value) >= rule["minItems"], f"must hold at least {rule['minItems']} item(s)")
    for i, item in enumerate(value if "items" in rule else ()):
        check(item, rule["items"], f"{at}[{i}]")
    for key in rule.get("required", ()):
        need(key in value, f"must have {key}")
    if "properties" in rule or "additionalProperties" in rule:
        known, others = rule.get("properties", {}), rule.get("additionalProperties", {})
        for key, item in value.items():
            need(key in known or others is not False, f"has no field {key!r:.40}")
            check(item, known.get(key, others), f"{at}.{key}")
    if "oneOf" in rule:
        need(sum(_holds(value, r, at) for r in rule["oneOf"]) == 1, "must match exactly one of its forms")
    return value


def _holds(value, rule, at):
    try:
        check(value, rule, at)
    except ContractError:
        return False
    return True
