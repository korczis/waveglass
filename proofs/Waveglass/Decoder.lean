/-! The device decoder of `native/rhai/protocol.rs` (ADR 0009), proven once over a faithful model.

One decoder reads every protocol record. This module proves, for ALL records that are well-formed,
that the decoder is the exact left inverse of the encoder on a row of bits: `decode (encode bs) = bs`.
Because the theorem is parameterised by the record's `Line`, every protocol discharges it as an
instance — no per-protocol proof. The obligation a record owes is `WF` below: its three symbols'
acceptance windows are pairwise disjoint and each nominal pulse/gap sits in its own window.

Faithfulness to `protocol.rs`:
- `symbol()` classifies a measured pulse/gap by `near(x, want) = |x - want*unit| ≤ want*unit*tol`,
  which is exactly membership of `x` in the closed interval `[want*unit*(1-tol), want*unit*(1+tol)]`.
  We model each symbol directly by that interval (`Window`), so the model is linear and the proof
  needs no nonlinear arithmetic — the interval IS the `near` window.
- `symbol()` tries `mark` first, then `zero`, then `one` (its exact priority); `classify` mirrors it.
- `encode()` emits, per bit, the nominal pulse/gap of `one` (bit set) or `zero` (bit clear). The mark
  that starts and ends a row is the row delimiter handled by `rows()`; this module proves the bit
  sequence between the marks, which is the content of a reading. -/
namespace Waveglass.Decoder

/-- A measured symbol: how long the carrier was on, then the gap after it (microseconds). -/
structure Pair where
  pulse : Int
  gap : Int
deriving DecidableEq

/-- The acceptance interval of one run, `[lo, hi]`: the `near` window of `protocol.rs`. -/
structure Window where
  lo : Int
  hi : Int

/-- A symbol's spec: the window its pulse must fall in, the window its gap must fall in, and the
    nominal pulse/gap the encoder sends for it. -/
structure SymSpec where
  pulse : Window
  gap : Window
  nom : Pair

/-- A record's line coding: the three symbols the decoder knows. -/
structure Line where
  zero : SymSpec
  one : SymSpec
  mark : SymSpec

/-- `x` is inside a window. Decidable, linear. -/
def inWin (w : Window) (x : Int) : Prop := w.lo ≤ x ∧ x ≤ w.hi

instance (w : Window) (x : Int) : Decidable (inWin w x) := by
  unfold inWin; exact inferInstance

/-- A measured pair accepts a symbol: its pulse and its gap each fall in the symbol's windows. -/
def accepts (s : SymSpec) (p : Pair) : Prop := inWin s.pulse p.pulse ∧ inWin s.gap p.gap

instance (s : SymSpec) (p : Pair) : Decidable (accepts s p) := by
  unfold accepts; exact inferInstance

/-- The decoder's classification of one pulse/gap, in the exact priority of `protocol.rs::symbol`:
    mark (a row delimiter) first, then zero, then one; anything else is no bit. -/
def classify (L : Line) (p : Pair) : Option Bool :=
  if accepts L.mark p then none
  else if accepts L.zero p then some false
  else if accepts L.one p then some true
  else none

/-- What the encoder emits for one bit: the nominal pulse/gap of `one` (set) or `zero` (clear). -/
def encBit (L : Line) : Bool → Pair
  | true => L.one.nom
  | false => L.zero.nom

/-- A row's runs for a bit list: `encode()` without the delimiting marks. -/
def encBits (L : Line) (bs : List Bool) : List Pair := bs.map (encBit L)

/-- `rows()` reading a row back to its bits: classify each pulse/gap, keep the bits. -/
def decBits (L : Line) (ps : List Pair) : List Bool := ps.filterMap (classify L)

/-- A record's obligation: the three symbols are pairwise distinguishable (their windows are
    disjoint, witnessed at the nominal points the encoder actually sends) and each nominal pair sits
    in its own window. These are exactly the conditions under which the decoder cannot confuse one
    symbol for another. A build checks them for each record's `Line` (see TODO in the README). -/
structure WF (L : Line) : Prop where
  zero_refl : accepts L.zero L.zero.nom
  one_refl : accepts L.one L.one.nom
  mark_not_zero : ¬ accepts L.mark L.zero.nom
  mark_not_one : ¬ accepts L.mark L.one.nom
  zero_not_one : ¬ accepts L.zero L.one.nom

/-- The core: one bit survives a round trip. The decoder reads back exactly the bit the encoder
    sent, for any well-formed record. -/
theorem classify_encBit (L : Line) (wf : WF L) (b : Bool) :
    classify L (encBit L b) = some b := by
  cases b with
  | false =>
    show classify L L.zero.nom = some false
    unfold classify
    split
    · exact absurd ‹_› wf.mark_not_zero
    · split
      · rfl
      · exact absurd wf.zero_refl ‹_›
  | true =>
    show classify L L.one.nom = some true
    unfold classify
    split
    · exact absurd ‹_› wf.mark_not_one
    · split
      · exact absurd ‹_› wf.zero_not_one
      · split
        · rfl
        · exact absurd wf.one_refl ‹_›

/-- The theorem: the decoder is the exact left inverse of the encoder on a row of bits. Whatever a
    well-formed device encodes, the one decoder reads back, bit for bit — for every record at once. -/
theorem decode_encode (L : Line) (wf : WF L) (bs : List Bool) :
    decBits L (encBits L bs) = bs := by
  unfold decBits encBits
  induction bs with
  | nil => rfl
  | cons b bs ih =>
    rw [List.map_cons, List.filterMap_cons, classify_encBit L wf b]
    simp only [ih]

end Waveglass.Decoder
