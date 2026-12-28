# Device protocols

Each `<id>.rhai` here is one kind of device: a thermometer, a doorbell, a remote, an aircraft. It says how the
device keys its carrier, what the bits of a frame hold and what proves a reading. One decoder reads
every keyed burst ([ADR 0009](../.ai/repo/adrs/0009-device-protocols-are-records.md)); aircraft have a receiver
of their own, [below](#a-standard-with-a-receiver-of-its-own).

## Add one

Write `protocols/<id>.rhai`, named after its label in lower case with dashes:

```rhai
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Garden sensor", category: "weather",
  about: "What it is, in a sentence somebody who owns one understands.",
  line: #{ zero: [500, 1000], one: [500, 2000], mark: [500, 4000] }, // µs: pulse, gap
  frame: #{ bits: 24, repeats: 6 },
  fields: [field("id", 8), field("temperature", 12, #{ signed: true, scale: 0.1 }), fixed(4, 15)],
  example: #{ raw: "5a0c8f", values: #{ id: 90, temperature: 20.0 } },
  sources: ["https://example.org/the-data-sheet"],
}])
```

Then run `node scripts/protocols.mjs` and `node test/protocols.test.mjs`. The first says in one line
what is wrong, with the file and the line. The second holds the new record to every generated test; both
need the interpreter, `src/wasm/rhai.wasm`, which `scripts/native.sh` builds. `node scripts/routes.mjs` and
`node scripts/build.mjs` then give it its page, its controls, its place in `/api/protocols` and in the MCP tool `entity`.

## What a script has

| Function | What it gives |
|---|---|
| `base("coding/pairs")` | the record of a level under `base/` |
| `compose([a, b, …])` | maps merged key by key, a later value wins |
| `field(name, bits, #{ signed, scale, add })` | the next bits of the frame; the name is one of `server/kinds.json` |
| `field(name, bits, #{ tristate: true })` | a tri-state field (PT2262 and its kin): every two elements are one digit, `0`, `1` or floating `F`, read as a string of digits |
| `fixed(bits, value)` | bits that never change |
| `agree(times)` | the check that so many rows are equal, at least 3 |

The times of `line` are microseconds, or multiples of a `unit: [shortest, longest]` that the decoder
measures in each burst. `tolerance` says how far off a time may be: 0.25 of it when `line` comes from
`base("coding/pairs")`, from 0.05 to 0.45. Two bits, or a bit and the start of a row, whose times could be mistaken for
each other at that tolerance are refused.

Some chips send the gap before the pulse. `first: "gap"` in `line` says so, and `zero`, `one` and `mark` are then
`[gap, pulse]` ([`ht12e.rhai`](ht12e.rhai), [`ht6p20.rhai`](ht6p20.rhai)). Left out, the pulse comes first.

A script has no files, no network and no clock.

## A standard with a receiver of its own

`base("modulation/mode-s")` stands for the transponders of aircraft. Their timing and their parity are the
standard's, so [`mode-s.rhai`](mode-s.rhai) states no `line`, `frame` or `checks`: it names its fields, and
its example is `frames`, whole messages in hexadecimal, with what the first aircraft says as `values`. The
build turns the frames into pulses and reads them back with the receiver of the page
([ADR 0011](../.ai/repo/adrs/0011-aircraft-are-devices.md)).

`within` of `radio` is how much of the span, in MHz, must lie on each side of the carrier for its receiver to work.
The page centres a band by it (`src/carrier.js`), the server says by it what a tuning lacks
(`native/profile/carrier.rs`), and a test holds it to what algoglyph's receiver takes at every rate.

`silent_s` is how long a device may say nothing before it leaves the list and the map: a minute for aircraft. The
page (`src/aircraft.js`) and the receiver (`native/devices.rs`) both read it here. Without it a device stays until
its place is needed for another.

## Levels

| Folder of `base/` | What it may state |
|---|---|
| `modulation/` | `radio`: the keying, the frequency, how far off it may be |
| `coding/` | `line`: how a bit stands on the air |
| `framing/` | `frame` and `checks`: how rows repeat and what proves them |

## What does not belong here

Code or tables copied from a project under another licence, a tyre sensor, a key, and anything that
would send. State your own facts from a data sheet or your own measurement, and name the source.
