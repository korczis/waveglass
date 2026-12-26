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

## Try it on a recording

`waveglass read <file>` answers in JSON what the records make of a recording: `--format`, `--rate` (samples a
second) and `--centre` (hertz) say what the file and its name do not. The Devices tab of the radio does the
same in the browser. `layers` says what ran: a file of samples passes the whole chain, a Flipper's pulses
begin after it.

| Status | What it means |
|---|---|
| `valid` | a device was read |
| `ambiguous` | more than one record reads the frame, and nothing in it decides |
| `partial` | nearly a reading: too few equal rows, or its check does not hold |
| `no_match` | nothing a record knows |
| `unsupported` | a format or a modulation nothing here reads; `why` says which |
| `error` | the file is not what it says, or the rate or the centre is missing |

A device's own number is left out of the answer.

## What a script has

| Function | What it gives |
|---|---|
| `base("coding/pairs")` | the record of a level under `base/` |
| `compose([a, b, …])` | maps merged key by key, a later value wins |
| `field(name, bits, #{ signed, scale, add })` | the next bits of the frame; the name is one of `server/kinds.json` |
| `field(name, bits, #{ tristate: true })` | a tri-state field (PT2262 and its kin): every two elements are one digit, `0`, `1` or floating `F`, read as a string of digits |
| `field(name, bits, #{ magnitude: true })` | a value whose first bit is its sign and the rest how much, in decimal digits too with `bcd` |
| `field(name, bits, #{ absent: 255 })` | the number that means "not measured": the value is left out, never shown as a zero |
| `field(name, bits, #{ lsb, little, bcd })` | a number sent lowest bit first, lowest byte first, or four bits a digit |
| `field(name, 1, #{ flip: true })` | a bit that says the opposite: a battery that is low |
| `field(name, bits, #{ fahrenheit: true })` | sent in Fahrenheit, shown in Celsius |
| `fixed(bits, value)` | bits that never change |
| `one_of(bits, [a, b])` | bits that are one of these numbers; with a name, `field("button", 8, #{ of: [17, 85] })` |
| `spare(bits)` | bits nobody here knows the meaning of |
| `check(bits)` | where the frame carries a `crc` or a `sum`, in their order |
| `agree(times)` | the check that so many rows are equal, at least 3 |
| `crc(width, poly, init, #{ over: [from, bits], pad, xor, reflect })` | the check that the remainder of these bits is the one in the frame; `reflect: true` for the CRCs the catalogues call reflected |
| `sum(width, unit, #{ over: [from, bits], add, minus, lsb })` | the check that these bits, 4 or 8 at a time, add up to the one in the frame |
| `xor(width, #{ over: [from, bits], xor })` | the check that these bits, `width` at a time, make this exclusive or |
| `xor(8, #{ over: [from, 8], xor: 255 })` | the check that a byte is the complement of another; `xor: 15` when only its low four bits are turned over (X10) |
| `lfsr(width, gen, key, #{ over: [from, bits], last, xor })` | the check by a shift register: each bit that is a one adds a key of its own, and the next key is the last one shifted; `last: true` starts at the end |
| `parity(#{ over: [from, bits], odd })` | one bit that makes the ones even in number, or odd |

A record needs a check in its frame or three equal rows. `frame.lead: [fewest, most]` is a preamble of ones before a lone row,
`frame.tail` the bits some makes add after a frame with a `crc`. `device: "<id>"` names the device
where it sends its values in messages of several kinds: each kind is a record, and their values stand in one row.
`models` are the names it is sold under: a
name is no new decoder.

### Which coding

| Level | A bit is | The record states |
|---|---|---|
| `coding/pairs`, `coding/pulses` | a pulse and a gap of lengths of their own (PPM, PWM) | `zero`, `one`, `mark` or `frame.lead` |
| `coding/complement` | two such pairs: the bit, then its complement (the wall switches of KlikAanKlikUit) | the same, always with a `mark` |
| `coding/manchester` | two halves, the carrier changing between them | `cell` (half a bit), `gap`, `first: "gap"` when a one begins without the carrier |
| `coding/nrz` | the carrier on or off for one length (NRZ, PCM) | `cell` (a bit), `gap` |

In `coding/complement` two equal symbols are no bit, so one wrong pulse leaves no row. A frame whose bits are not all
such pairs, as the command of a dimmer with its third symbol, is not read.

A line of cells has no mark, so `frame.after: [bits, number]` names the bits right before the frame, and only a
check in the frame proves it. A preamble may be longer than what `after` states: the search goes on until a row's
check holds. For that, `after` is 12 to 32 bits and takes in the bits that end the preamble, because a pure
repetition fits every device's preamble; `gap` is longer than the longest run of zeros the fields can make; and
each named field stands under a check. The build refuses a record that does not hold to this.

The decoder is one file for each of these parts, in [`native/rhai/protocol/`](../native/rhai/protocol/mod.rs)
([ADR 0024](../.ai/repo/adrs/0024-the-decoder-is-one-file-a-part.md)).

The times of `line` are microseconds, or multiples of a `unit: [shortest, longest]` that the decoder
measures in each burst. A script has no files, no network and no clock.

## When two records read one burst

The order of the files never decides. A record whose `crc` holds outweighs one that has none, and names it
in `rivals`. Where nothing decides, or the frame is one a known device sends, the burst is ambiguous: it is
counted and listed with the records that read it, and it changes no device. That is how a Rubicson is no
longer shown as a Nexus-TH with a humidity nobody measured.

Two chips can send one frame and mean the same by it. The UM3750 keys twelve bits as the HT12E does, a gap of 35
units before its first pulse instead of 36, which no receiver can tell. A record of its own would only make every
HT12E ambiguous, and its data sheet names no carrier: it is read as an [`ht12e`](ht12e.rhai), and a test holds that.

## A standard with a receiver of its own

`base("modulation/mode-s")` stands for the transponders of aircraft. Their timing and their parity are the
standard's, so [`mode-s.rhai`](mode-s.rhai) states no `line`, `frame` or `checks`: it names its fields, and
its example is `frames`, whole messages in hexadecimal, with what the first aircraft says as `values`. The
build turns the frames into pulses and reads them back with the receiver of the page
([ADR 0011](../.ai/repo/adrs/0011-aircraft-are-devices.md)).

## Where the facts come from

[`sources/inventory.json`](sources/inventory.json) lists every decoder of rtl_433, the Flipper Zero and
PortaPack Mayhem at pinned commits, each with what became of it here. `node scripts/sources.mjs --from <clones>`
reads them again; without `--from` it only joins the kept list with our records.
[`captures.json`](captures.json) says how the records read recordings of real devices, from
`node scripts/captures.mjs --from <a checkout of rtl_433_tests>`. Those recordings carry no licence and stay
out of this repository ([ADR 0020](../.ai/repo/adrs/0020-a-reading-is-weighed-and-its-source-is-kept.md)).

## Levels

| Folder of `base/` | What it may state |
|---|---|
| `modulation/` | `radio`: the keying, the frequency, how far off it may be |
| `coding/` | `line`: how a bit stands on the air |
| `framing/` | `frame` and `checks`: how rows repeat and what proves them |

## What does not belong here

Code or tables copied from a project under another licence, a tyre sensor, a key, and anything that
would send. State your own facts from a data sheet or your own measurement, and name the source.
