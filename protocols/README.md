# Device protocols

Each `<id>.rhai` here is one kind of device: a thermometer, a doorbell, a remote, an aircraft. It says how the
device keys its carrier, what the bits of a frame hold and what proves a reading. One decoder reads
them all ([ADR 0009](../.ai/repo/adrs/0009-device-protocols-are-records.md)).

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
what is wrong, with the file and the line. The second holds the new record to every generated test. Its
page, its controls, `/api/protocols` and the MCP tool `entity` follow by themselves.

## What a script has

| Function | What it gives |
|---|---|
| `base("coding/pairs")` | the record of a level under `base/` |
| `compose([a, b, …])` | maps merged key by key, a later value wins |
| `field(name, bits, #{ signed, scale, add })` | the next bits of the frame; the name is one of `server/kinds.json` |
| `field(name, bits, #{ tristate: true })` | a tri-state field (PT2262 and its kin): every two elements are one digit, `0`, `1` or floating `F`, read as a string of digits |
| `field(name, bits, #{ magnitude: true })` | a value whose first bit is its sign and the rest how much |
| `field(name, bits, #{ absent: 255 })` | the number that means "not measured": the value is left out, never shown as a zero |
| `fixed(bits, value)` | bits that never change |
| `check(bits)` | where the frame carries the remainder of `crc` |
| `agree(times)` | the check that so many rows are equal, at least 3 |
| `crc(width, poly, init, #{ over: [from, bits], pad, xor })` | the check that the remainder of these bits is the one in the frame, nothing reflected |

A record needs one of the two checks. `frame.lead: [fewest, most]` is a preamble of ones before a lone row,
`frame.tail` the bits some makes add after a frame with a `crc`. `models` are the names it is sold under: a
name is no new decoder.

The times of `line` are microseconds, or multiples of a `unit: [shortest, longest]` that the decoder
measures in each burst. A script has no files, no network and no clock.

## When two records read one burst

The order of the files never decides. A record whose `crc` holds outweighs one that has none, and names it
in `rivals`. Where nothing decides, or the frame is one a known device sends, the burst is ambiguous: it is
counted and listed with the records that read it, and it changes no device. That is how a Rubicson is no
longer shown as a Nexus-TH with a humidity nobody measured.

## A standard with a receiver of its own

`base("modulation/mode-s")` stands for the transponders of aircraft. Their timing and their parity are the
standard's, so [`mode-s.rhai`](mode-s.rhai) states no `line`, `frame` or `checks`: it names its fields, and
its example is `frames`, whole messages in hexadecimal, with what the first aircraft says as `values`. The
build turns the frames into pulses and reads them back with the receiver of the page
([ADR 0011](../.ai/repo/adrs/0011-aircraft-are-devices.md)).

## Levels

| Folder of `base/` | What it may state |
|---|---|
| `modulation/` | `radio`: the keying, the frequency, how far off it may be |
| `coding/` | `line`: how a bit stands on the air |
| `framing/` | `frame` and `checks`: how rows repeat and what proves them |

## What does not belong here

Code or tables copied from a project under another licence, a tyre sensor, a key, and anything that
would send. State your own facts from a data sheet or your own measurement, and name the source.
