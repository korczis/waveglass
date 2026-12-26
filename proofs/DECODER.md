# The device decoder, proven once

`proofs/Waveglass/Decoder.lean` proves the core of the one decoder of keyed bursts
(`native/rhai/protocol/`, [ADR 0009](../.ai/repo/adrs/0009-device-protocols-are-records.md)). The theorems
take a record's line coding as their parameter, so one proof holds for every record that meets their
condition, and no protocol carries a proof of its own. Mode S has another receiver and is not covered here.

## What is proven

`lake build` in `proofs/` builds it, without Mathlib, on the version `proofs/lean-toolchain` names. No
theorem uses `sorry` or `Classical.choice`. `#print axioms` says of each what it stands on.

| Theorem | File in `proofs/Waveglass/` | What it says | Axioms |
|---|---|---|---|
| `classify_encBit` | `Decoder.lean` | one bit survives the way there and back | none |
| `decode_encode` | `Decoder.lean` | so does a row of bits | `propext` |
| `classify_robust`, `decBits_robust` | `Decoder.lean` | they do with every time anywhere in its window | `propext`, `Quot.sound` |
| `frame_decode`, `rows_recover` | `Framing.lean` | the flat list of times gives the pairs back, and a burst of `n` copies gives `n` rows | `propext` |
| `reading_selects`, `reading_from_burst`, `agree_holds` | `Reading.lean` | the row that repeats is the one chosen, with its count | `propext` |
| `frame_decode_tail`, `frame_tail_robust` | `FramingEdges.lean` | a single pulse left at the end changes nothing | `propext` |

`Quot.sound` enters through the integer arithmetic of `omega`. Both axioms are Lean's own.

- **The framing.** `rows()` skips the opening sync pulse of a record keyed gap first (`start = 1`) and
  nothing otherwise (`start = 0`), then takes the times two at a time. That gives exactly the encoded pairs.
- **The reading.** `reading()` counts equal rows, drops those of one value only (noise), and takes the one
  that repeats most. Over `n ≥ 1` copies of a row that is not all one value it returns that row with the
  count `n`, and the record's `agree(times)` holds exactly when `n ≥ times`.
- **The end of a burst.** A burst keyed pulse first ends in a pulse with no gap after it. The model leaves
  it out. `rows()` gets the same result another way: `chunks(2)` hands the lone pulse on, and the loop stops
  at it when the row is full.

The theorems, verbatim:

```lean
theorem decode_encode (L : Line) (wf : WF L) (bs : List Bool) :
    decBits L (encBits L bs) = bs

theorem classify_robust (L : Line) (h : WFWin L) (b : Bool) (p : Pair)
    (hp : accepts (symOf L b) p) : classify L p = some b

theorem decBits_robust (L : Line) (h : WFWin L) (ps : List Pair) (bs : List Bool)
    (hrel : InWindows L ps bs) : decBits L ps = bs

-- Waveglass.Framing (the framing shift of protocol.rs::rows):
theorem frame_decode (L : Line) (wf : WF L) (start : Nat) (s : Int) (bs : List Bool) :
    decBits L (frame start (List.replicate start s ++ flatPairs (encBits L bs))) = bs

theorem rows_recover (L : Line) (wf : WF L) (hm : accepts L.mark L.mark.nom)
    (start : Nat) (s : Int) (bs : List Bool) (n : Nat) (hb : 0 < bs.length) :
    rowsModel L bs.length (frame start (List.replicate start s ++ flatPairs (burst L bs n)))
      = List.replicate n bs

-- Waveglass.Reading (the most-repeated-row selection of protocol.rs::reading):
theorem reading_selects (bs : List Bool) (n : Nat) (hn : 0 < n) (hne : notConst bs = true) :
    maxByCount (retainNonConst (tally (List.replicate n bs))) = some (bs, n)

theorem agree_holds (times count : Nat) : agreeHolds times count = true ↔ times ≤ count

theorem reading_from_burst (L : Line) (wf : WF L) (hm : accepts L.mark L.mark.nom)
    (start : Nat) (s : Int) (bs : List Bool) (n : Nat) (hn : 0 < n) (hb : 0 < bs.length)
    (hne : notConst bs = true) :
    maxByCount (retainNonConst (tally
        (rowsModel L bs.length (frame start (List.replicate start s ++ flatPairs (burst L bs n))))))
      = some (bs, n)

-- Waveglass.FramingEdges (the two pulse-first length edges):
theorem frame_decode_tail (L : Line) (wf : WF L) (bs : List Bool) (a : Int) :
    decBits L (frame 0 (flatPairs (encBits L bs) ++ [a])) = bs

theorem frame_tail_robust (L : Line) (h : WFWin L) (ps : List Pair) (bs : List Bool)
    (a : Int) (hrel : InWindows L ps bs) :
    decBits L (frame 0 (flatPairs ps ++ [a])) = bs
```

In words: for a record whose line coding `L` is well formed (`WF L`), the decoder undoes the encoder on any
row of bits.

**Within the window.** `decode_encode` reads each time where the encoder puts it. A real transmitter's clock
is off: `test/protocols.test.mjs` reads every keyed record at 85 % and 115 % of its times, with 4 % of
jitter. `classify_robust` proves the right bit for any pair inside the sent symbol's window, and
`decBits_robust` lifts that to a row. They need more than `WF`: `WFWin` asks that the windows of the symbols
do not meet at all (`winDisj`, `distinct`), where `WF` asks it only of the three nominal points.
`WFWin.toWF` shows that `WFWin` implies `WF`, so a record that meets `WFWin` has both round trips.

## The model beside the code

- `symbol()` takes a time `x` for `want` when `|x − want·unit| ≤ want·unit·tolerance`. That is the closed
  interval from `want·unit·(1 − tolerance)` to `want·unit·(1 + tolerance)`, and the model's `Window` is that
  interval.
- The order is the same: `mark`, then `zero`, then `one`, else none.
- `encode()` emits the nominal pulse and gap of `one` or `zero` for each bit.

**What the model leaves out.** When a row lacks one bit and its last gap ran into the silence after the
burst, `rows()` reads that bit from the pulse alone, if zero and one differ in their pulse. No theorem
covers it.

## What a record owes

A record's line gives a `Line`: for zero, one and mark a window for the pulse, a window for the gap, and the
nominal pair. `WF L` holds when

- each nominal pair of a bit lies in its own windows (`zero_refl`, `one_refl`), and
- no nominal pair is taken for another symbol (`mark_not_zero`, `mark_not_one`, `zero_not_one`).

These are linear and decidable. **No record is instantiated in Lean yet.** Meanwhile the build checks the
stronger condition with numbers: `scripts/protocol-contract.mjs` refuses a record in which two of the
symbols have windows that meet in both their times. `proofs/registry.json` names `Decoder.lean` as the proof
of `native/rhai/protocol/`, and `scripts/proven.mjs` holds that entry.

## Gap first

A record with `first: "gap"` (the Holtek HT12E, the HT6P20) states its pairs as `[gap, pulse]`. The theorems
match two times to the windows in that order and never ask which of them is the carrier, so they hold for
both orders. The step of one time that such a burst needs is `frame_decode` and `rows_recover`, above.
`test/protocols.test.mjs` adds a case from outside: a waveform built by hand from the HT12E's data sheet,
which shares no encoder with the decoder, is read as `a3e`.

## Codings of cells, checks and fields

`Cells.lean` proves the codings of one clock (Manchester, NRZ): the runs of a burst give back its cells, a
row is found behind the bits that stand before it, and what was sent is what is read. `Complement.lean` proves
the same of bits sent each with its complement, and that one wrong symbol leaves no row. `Checks.lean` proves
that a changed bit changes a CRC, a digest and a parity, and a changed unit a sum and an exclusive or.
`Fields.lean` proves the order of bits and the signed numbers. `States.lean` proves the pins of three states: every
number of a field comes back, a row that is read is the row that number is written as, and the fourth pair is
read nowhere. Each file says at its head what it does not
cover: rounding of measured times, decimal digits and scales, more than one wrong bit. No record is yet
shown to meet what `air_read` asks of it.

## What is not proven yet

- **An instance for each record.** `scripts/protocols.mjs` would write a `Line` for each record into a
  generated `proofs/Waveglass/Records.lean`, with `WFWin` closed by `decide`.
- **Cases.** `proofs/Cases.lean` holds other modules to what their proofs say; the decoder has no case
  there.
- **The unit.** `Line::unit` takes the shortest pulses of a burst for one unit. To prove: a transmitter
  clocked by a resistor is then read as if its times were stated in microseconds.
- **Copies that disagree.** The proofs of the reading take `n` equal rows. What the most repeated row is
  when noise damages some of them is open.
