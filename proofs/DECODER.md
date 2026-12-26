# The device decoder, proven once

`proofs/Waveglass/Decoder.lean` proves the core correctness of the one device decoder
(`native/rhai/protocol.rs`, ADR 0009) **once, for every protocol record at once**. It is the
"engine-once" proof: the theorem is parameterised by the record's line coding, so each protocol
discharges it as an instance instead of carrying its own hand-written proof.

## What is proven

Built green under `proofs/` (`lake build`, Lean `v4.36.0`, no Mathlib). Verified axiom-clean:

- `classify_encBit` — one bit survives a round trip — **depends on no axioms**.
- `decode_encode` — the row round trip — **depends only on `propext`** (no `sorry`, no
  `Classical.choice`).
- `classify_robust`, `decBits_robust` — the tolerance round trip — **depend on `propext` and
  `Quot.sound`** (no `sorry`, no `Classical.choice`). `Quot.sound` enters only through `omega`'s
  integer arithmetic; both are Lean-core trusted axioms.
- `frame_decode`, `rows_recover` (`proofs/Waveglass/Framing.lean`) — the framing shift — **depend
  only on `propext`** (no `sorry`, no `Classical.choice`, no `Quot.sound`). They tie the flat run
  list a receiver actually measures to the `Pair` level `decode_encode` reads: skipping the burst's
  opening sync pulse (`start = 1` for a gap-first record, `0` otherwise) and grouping the runs two at
  a time recovers exactly the encoded pairs, so a one-row burst decodes back to its bits; and a
  mark-delimited burst of `n` copies of one word parses into exactly `n` copies of the sent bit-row.
- `reading_selects`, `reading_from_burst`, `agree_holds` (`proofs/Waveglass/Reading.lean`) — the
  most-repeated-row selection — **depend only on `propext`** (no `sorry`, no `Classical.choice`, no
  `Quot.sound`). They model `reading()`'s next step after `rows_recover`: counting the rows into an
  insertion-ordered tally, dropping the all-one-value rows (the noise guard), and picking the most
  repeated. Over a burst `rows_recover` recovers as `n ≥ 1` copies of one non-constant row `bs`, the
  selection returns exactly `bs` with count `n`, and the record's `agree(times)` check holds iff
  `n ≥ times`.
- `frame_decode_tail`, `frame_tail_robust` (`proofs/Waveglass/FramingEdges.lean`) — the two
  pulse-first length edges — **depend only on `propext`** (no `sorry`, no `Classical.choice`, no
  `Quot.sound`). A pulse-first row (`gap_first = 0`) can end in a lone trailing carrier-on pulse — an
  odd run count; `chunks(2)` drops it and the whole-pair prefix still decodes (`frame_decode_tail`).
  And a received pulse-first burst whose runs land within the sent bits' windows, plus that lone
  tail, decodes bit for bit through the framing shift (`frame_tail_robust`) — the tolerance round
  trip carried through `rows()`, with the one window-disjointness fact re-proven here without `omega`
  so the whole lift stays `Quot.sound`-free.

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

In words: for any record whose line coding `L` is **well-formed** (`WF L`), the decoder is the exact
left inverse of the encoder on a row of bits — whatever a device encodes, the one decoder reads back
bit for bit. No protocol can be encoded into a form the decoder misreads.

**Tolerance within the window.** `decode_encode` reads the bit back at the nominal pulse/gap; a real
receiver never lands there — its clock drifts (`protocol.rs` tests push it ±15 %). `classify_robust`
proves the decoder reads the right bit for **any** measured pair inside the sent symbol's `near`
window, not only its centre: `classify` is constant across each symbol's whole acceptance window.
`decBits_robust` lifts that to a whole row — if every run lands in the window of the bit sent for it,
the row reads back bit for bit. The obligation this needs, `WFWin`, strengthens `WF` from
disjointness at the three nominal points to disjointness of the symbols as whole intervals
(`winDisj`/`distinct`); `WFWin.toWF` shows it implies `WF`, so a record that proves `WFWin` gets both
the exact and the tolerant round trip at once.

## The model, and its faithfulness to `protocol.rs`

- `protocol.rs::symbol` classifies a measured pulse/gap by `near(x, want) = |x − want·unit| ≤
  want·unit·tol`, which is exactly membership of `x` in the closed interval
  `[want·unit·(1−tol), want·unit·(1+tol)]`. The model represents each symbol by that interval
  (`Window`), so everything is linear — the interval **is** the `near` window.
- Classification priority (`mark`, then `zero`, then `one`, else none) mirrors `symbol()` exactly.
- `encode()` emits, per bit, the nominal pulse/gap of `one` (set) or `zero` (clear). The marks that
  delimit a row are handled by `rows()`; this proof covers the bit content between the marks, which
  is the reading.

## The obligation each record owes (`WF`)

A record's line gives a `Line` (three `SymSpec`s: a pulse window, a gap window, a nominal pair).
`WF L` is the obligation that makes the record decodable without confusion:

- `zero_refl`, `one_refl` — each nominal pair sits inside its own windows.
- `mark_not_zero`, `mark_not_one`, `zero_not_one` — the three symbols' acceptance windows are
  pairwise disjoint at the nominal points the encoder actually sends.

These are decidable, linear conditions. For a concrete record they are closed by `decide`/`omega`.

## Per-record wiring (the generated obligation) — TODO

The intended wiring, following `proofs/registry.json` (which maps each source to its `test`, `bench`
and `proof`):

1. The record build (`scripts/protocols.mjs`) emits, per record, a `Line` instance from its `line`
   (windows = the `near` intervals of `zero`/`one`/`mark`, nominal = the record's nominal pulse/gap).
2. A generated `proofs/Waveglass/Records.lean` holds one `WF` obligation per record, each closed by
   `decide`. Because `decode_encode` is already proven for all well-formed `L`, every record that
   passes `WF` is correct by instantiation — no new proof per device.
3. `proofs/registry.json` gains `native/rhai/protocol.rs → proofs/Waveglass/Decoder.lean`, and
   `scripts/proven.mjs` is extended to accept the engine (Rust→wasm) source alongside the JS ones.

Steps 1–3 are left unimplemented here (they touch `scripts/` and `server/`, outside this stream's
scope) and are stated as the remaining work, not stubbed with `sorry`.

## Gap-first coding and the proof

A gap-first record (`first: "gap"`, for the Holtek HT12x and HT6P20) keys the gap before the pulse.
Its per-symbol classification is still covered by `decode_encode`: the theorem matches a pair of
durations to the `zero`/`one`/`mark` windows **in order** and never uses which run is physically the
carrier-on, so a record that states its pairs as `[gap, pulse]` would discharge the obligation in the
same way a pulse-first one does — for any record that meets `WF`. No record is instantiated against the
proof yet (see the per-record wiring TODO above), so this holds for gap-first and pulse-first alike.
The one-run framing shift — `rows()` skips the burst's opening sync pulse and reads the pilot and
the next word's sync as one mark — is now proven in `proofs/Waveglass/Framing.lean` (`frame_decode`,
`rows_recover`, below): skipping the sync runs and grouping the rest two at a time recovers exactly
the encoded pairs, and a mark-delimited burst of `n` words parses into `n` copies of the sent row,
for every well-formed record, gap-first and pulse-first alike. A hand-built datasheet waveform
decoding back to its worked example (the HT12E `a3e` case in `test/protocols.test.mjs`, which shares
no encoder with the decoder) corroborates it on a concrete record.

## Remaining theorems (stated, not stubbed)

Honest TODO — the statements to prove next, none faked with `sorry`:

- **Unit inference**: `Line::unit` reads the base unit from the shortest pulses of the burst; prove
  the inferred unit scales the windows so a resistor-clocked device still decodes.
- **Mark-delimited multi-row parsing — the framing and recovery are now proven**
  (`proofs/Waveglass/Framing.lean`, `rows_recover`): the one-run framing shift (skip the opening
  sync pulse, group the runs two at a time) and the split on marks recover exactly `n` copies of the
  sent bit-row, for whole-pair bursts — the gap-first case and the clean pulse-first case.
  `reading()`'s selection — that the **most-repeated** row is the sent one, with the noise guard
  (rows all one value dropped), tying to the `agree(n)` evidence check — is now proven too
  (`proofs/Waveglass/Reading.lean`, `reading_selects` / `reading_from_burst` / `agree_holds`). So
  are the two pulse-first length edges — the lone trailing pulse that `chunks(2)` drops, and a
  received burst read under tolerance through the framing shift —
  (`proofs/Waveglass/FramingEdges.lean`, `frame_decode_tail`, `frame_tail_robust`; axiom-clean,
  `propext` only). What remains for this item is a burst whose copies disagree under noise, where the
  statement is about which row repeats most, not about the framing or the inverse.
