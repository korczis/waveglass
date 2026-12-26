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

The theorem, verbatim:

```lean
theorem decode_encode (L : Line) (wf : WF L) (bs : List Bool) :
    decBits L (encBits L bs) = bs
```

In words: for any record whose line coding `L` is **well-formed** (`WF L`), the decoder is the exact
left inverse of the encoder on a row of bits — whatever a device encodes, the one decoder reads back
bit for bit. No protocol can be encoded into a form the decoder misreads.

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

## Remaining theorems (stated, not stubbed)

Honest TODO — the statements to prove next, none faked with `sorry`:

- **Tolerance within the window**, not only at the nominal point: for any measured pair whose pulse
  and gap lie in a symbol's window, `classify` returns that symbol — the robustness `protocol.rs`
  tests with a ±15 % clock.
- **Unit inference**: `Line::unit` reads the base unit from the shortest pulses of the burst; prove
  the inferred unit scales the windows so a resistor-clocked device still decodes.
- **Mark-delimited multi-row parsing**: `rows()` splits a burst on marks; prove the most-repeated
  row is the sent row, tying to the `agree(n)` evidence check.
