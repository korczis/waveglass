/-! The reader of on-off pairs of `native/rhai/protocol/coding/pairs.rs` (ADR 0009), proven once over a faithful model.

It covers the records whose bits are on-off pairs, a pulse and a gap each.
Codings of cells (Manchester, NRZ) are `Cells.lean`'s, a bit sent with its complement is
`Complement.lean`'s, and Mode S has a receiver of its own. For every such record that is well-formed
this module proves that the decoder is the exact left inverse of the encoder on a row of bits:
`decode (encode bs) = bs`. The theorem takes the record's `Line` as its parameter, so there is no proof
per protocol.

What a record owes is `WF` below, and `WFWin` for times anywhere in their windows. No record is
instantiated in Lean. The build checks the condition of `WFWin` with numbers: `native/rhai/record.rs`
refuses a record in which the windows of two symbols meet in both their times ("cannot be told apart"),
and `test/protocols.test.mjs` holds it to that.

Faithfulness to `coding/pairs.rs`:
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

/-- The acceptance interval of one run, `[lo, hi]`: the `near` window of `coding/pairs.rs`. -/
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

/-- The decoder's classification of one pulse/gap, in the exact priority of `coding/pairs.rs::symbol`:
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
    symbol for another. The build checks the stronger condition of `WFWin` for each record of pairs, in
    numbers (`native/rhai/record.rs`); no record is instantiated in Lean. -/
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
    well-formed device encodes, the decoder reads back, bit for bit — for every record of pairs at once. -/
theorem decode_encode (L : Line) (wf : WF L) (bs : List Bool) :
    decBits L (encBits L bs) = bs := by
  unfold decBits encBits
  induction bs with
  | nil => rfl
  | cons b bs ih =>
    rw [List.map_cons, List.filterMap_cons, classify_encBit L wf b]
    simp only [ih]

/-! ## Tolerance within the window (robustness)

`WF` witnesses the symbols' disjointness only at the three nominal points the encoder sends, which
is all `decode_encode` needs. Robustness is the stronger fact `coding/pairs.rs` relies on when it reads a
real receiver: a measured run never lands exactly on the nominal — it wanders with the transmitter's
clock (test/protocols.test.mjs pushes it ±15 %). What must hold is that the decoder reads the right
bit for ANY run inside the sent symbol's `near` window, not only at its centre. That follows once the symbols are
distinguishable as whole intervals, not merely at a point. -/

/-- Two windows are disjoint as intervals: one closes before the other opens. -/
def winDisj (a b : Window) : Prop := a.hi < b.lo ∨ b.hi < a.lo

/-- Two symbols are distinguishable everywhere: their pulse windows are disjoint, or their gap
    windows are disjoint. Either way no measured pair can be accepted by both — at every point, not
    only at the nominal one. -/
def distinct (s t : SymSpec) : Prop := winDisj s.pulse t.pulse ∨ winDisj s.gap t.gap

/-- Distinguishable symbols never both accept the same measured pair. -/
theorem not_both (s t : SymSpec) (h : distinct s t) (p : Pair) :
    ¬ (accepts s p ∧ accepts t p) := by
  simp only [distinct, winDisj, accepts, inWin] at h ⊢
  omega

/-- The window-level obligation: each nominal pair sits in its own windows, and the three symbols are
    distinguishable as whole intervals. Strictly stronger than `WF` (`toWF` below), and the condition
    under which the decoder reads correctly anywhere inside a symbol's tolerance window. -/
structure WFWin (L : Line) : Prop where
  zero_refl : accepts L.zero L.zero.nom
  one_refl : accepts L.one L.one.nom
  mark_zero : distinct L.mark L.zero
  mark_one : distinct L.mark L.one
  zero_one : distinct L.zero L.one

/-- Window-level well-formedness implies the point-level obligation `decode_encode` uses. -/
theorem WFWin.toWF (L : Line) (h : WFWin L) : WF L where
  zero_refl := h.zero_refl
  one_refl := h.one_refl
  mark_not_zero := fun hc => not_both L.mark L.zero h.mark_zero L.zero.nom ⟨hc, h.zero_refl⟩
  mark_not_one := fun hc => not_both L.mark L.one h.mark_one L.one.nom ⟨hc, h.one_refl⟩
  zero_not_one := fun hc => not_both L.zero L.one h.zero_one L.one.nom ⟨hc, h.one_refl⟩

/-- The symbol the encoder sends for a bit. -/
def symOf (L : Line) : Bool → SymSpec
  | true => L.one
  | false => L.zero

/-- **Tolerance within the window.** For a well-formed record, the decoder classifies ANY measured
    pair that falls inside the sent bit's windows as exactly that bit — not only the nominal pair.
    `classify` is constant across each symbol's whole acceptance window, so a run that wanders within
    tolerance (a drifting clock, jitter) still reads back the bit that was sent. -/
theorem classify_robust (L : Line) (h : WFWin L) (b : Bool) (p : Pair)
    (hp : accepts (symOf L b) p) : classify L p = some b := by
  cases b with
  | false =>
    simp only [symOf] at hp
    have hmark : ¬ accepts L.mark p := fun hc => not_both L.mark L.zero h.mark_zero p ⟨hc, hp⟩
    unfold classify
    -- `split` discharges the inner windows from `hmark`/`hp` already in context.
    split
    · exact absurd ‹_› hmark
    · rfl
  | true =>
    simp only [symOf] at hp
    have hmark : ¬ accepts L.mark p := fun hc => not_both L.mark L.one h.mark_one p ⟨hc, hp⟩
    have hzero : ¬ accepts L.zero p := fun hc => not_both L.zero L.one h.zero_one p ⟨hc, hp⟩
    unfold classify
    split
    · exact absurd ‹_› hmark
    · rfl

/-- A received row lies within a bit list's windows: run by run, each measured pair falls inside the
    window of the bit that was sent for it. (A self-contained stand-in for `List.Forall₂`, which this
    toolchain's core does not provide without Mathlib.) -/
inductive InWindows (L : Line) : List Pair → List Bool → Prop
  | nil : InWindows L [] []
  | cons {p : Pair} {b : Bool} {ps : List Pair} {bs : List Bool} :
      accepts (symOf L b) p → InWindows L ps bs → InWindows L (p :: ps) (b :: bs)

/-- **A whole row read under tolerance.** If every run of a received row lands inside the window of
    the bit that was sent for it, the decoder reads the row back bit for bit — the row-level lift of
    `classify_robust`, and the robustness counterpart of `decode_encode`. -/
theorem decBits_robust (L : Line) (h : WFWin L) (ps : List Pair) (bs : List Bool)
    (hrel : InWindows L ps bs) : decBits L ps = bs := by
  induction hrel with
  | nil => rfl
  | @cons p b ps' bs' hpb _ ih =>
    have hc : classify L p = some b := classify_robust L h b p hpb
    show decBits L (p :: ps') = b :: bs'
    unfold decBits
    rw [List.filterMap_cons_some hc]
    have hih : ps'.filterMap (classify L) = bs' := ih
    rw [hih]

end Waveglass.Decoder
