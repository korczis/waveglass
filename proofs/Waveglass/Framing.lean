import Waveglass.Decoder

/-! The framing shift of `native/rhai/protocol/coding/pairs.rs::rows`, proven over the Decoder model.

`decode_encode` (`Waveglass.Decoder`) reads a row back from a list of stated `Pair`s — a pair of
durations matched to the `zero`/`one`/`mark` windows in order. A real receiver never hands the
decoder pairs: it hands a FLAT list of run durations, alternating carrier-on and carrier-off.
`rows()` turns that flat list into pairs by

  - skipping `start` leading runs — one for a gap-first record (`first: "gap"`, the Holtek HT12x and
    HT6P20), zero otherwise — the burst's opening sync pulse; and
  - grouping the rest two at a time (`chunks(2)`), each group a `[first, second]` pair in the order
    the record states its symbols (for a gap-first chip, `[gap, pulse]`).

A mark pair (for a gap-first chip, the pilot gap and the next word's sync pulse) classifies as no
bit and delimits a row. This module proves that framing recovers exactly the pairs the encoder
emitted, so

  - a flat one-row burst decodes back to its bits — gap-first (`start = 1`) and pulse-first
    (`start = 0`) alike (`frame_decode`); and
  - a flat burst of `n` mark-delimited copies of one word parses into exactly `n` copies of the sent
    bit-row (`rows_recover`) — the one-run framing shift together with the mark delimiter.

This closes the "one-run framing shift" that `proofs/DECODER.md` listed as outside the model. It is
faithful to `rows()` on a burst of whole pairs (the gap-first case, and the clean pulse-first case):
the two length-edge branches of `rows()` — the pulse that closes a pulse-first row, and a
pulse-first last bit whose gap ran into the silence — are the tolerance concern of `classify_robust`,
not the framing shift, and a gap-first word ends on a whole pair, so they do not arise here.

Built green under `proofs/` (`lake build`, Lean `v4.36.0`, no Mathlib), no `sorry` and no axiom of
its own. -/

namespace Waveglass.Framing

open Waveglass.Decoder

/-- The two runs of a list of stated pairs, flattened in the order the record states them —
    `encode()` of the bit content as the radio emits it, run by run. -/
def flatPairs : List Pair → List Int
  | [] => []
  | p :: ps => p.pulse :: p.gap :: flatPairs ps

/-- Group a flat run list two at a time into pairs: the model of `chunks(2)` over whole pairs. A
    trailing lone run is dropped — a gap-first word ends on a whole pair, so none arises in a burst
    this module builds. -/
def chunk2 : List Int → List Pair
  | a :: b :: rest => ⟨a, b⟩ :: chunk2 rest
  | _ => []

/-- `flatPairs` distributes over append. -/
theorem flatPairs_append (ps qs : List Pair) :
    flatPairs (ps ++ qs) = flatPairs ps ++ flatPairs qs := by
  induction ps with
  | nil => rfl
  | cons p ps ih => simp only [List.cons_append, flatPairs, ih]

/-- Chunking recovers the pairs: grouping the flattened pairs two at a time is the identity. -/
theorem chunk2_flatPairs (ps : List Pair) : chunk2 (flatPairs ps) = ps := by
  induction ps with
  | nil => rfl
  | cons p ps ih =>
    show chunk2 (p.pulse :: p.gap :: flatPairs ps) = p :: ps
    simp only [chunk2, ih]

/-- Dropping the `n` leading sync runs the framing skips leaves the pairs untouched. -/
theorem drop_replicate_append (n : Nat) (s : Int) (xs : List Int) :
    (List.replicate n s ++ xs).drop n = xs := by
  induction n with
  | zero => rfl
  | succ n ih => simpa only [List.replicate_succ, List.cons_append, List.drop_succ_cons] using ih

/-- The framing of a burst as `rows()` does it: skip `start` leading runs, then group by twos. -/
def frame (start : Nat) (runs : List Int) : List Pair := chunk2 (runs.drop start)

/-- **The framing shift (one word).** Skip the `start` leading sync runs and group by twos, and the
    decoder reads a flat one-row burst back to exactly its bits — for every well-formed record,
    gap-first (`start = 1`) and pulse-first (`start = 0`) alike. The run-level counterpart of
    `decode_encode`. -/
theorem frame_decode (L : Line) (wf : WF L) (start : Nat) (s : Int) (bs : List Bool) :
    decBits L (frame start (List.replicate start s ++ flatPairs (encBits L bs))) = bs := by
  unfold frame
  rw [drop_replicate_append, chunk2_flatPairs, decode_encode L wf]

/-! ## The mark delimiter and multi-row parsing -/

/-- A mark's own nominal pair reads as no bit — a row delimiter — once the mark accepts its own
    nominal. This is the `mark` counterpart of `WF`'s `zero_refl`/`one_refl`; a record states its
    mark's nominal inside the mark window, so it holds by `decide` for a concrete record. -/
theorem classify_mark (L : Line) (hm : accepts L.mark L.mark.nom) :
    classify L L.mark.nom = none := by
  unfold classify
  split
  · rfl
  · exact absurd hm ‹_›

/-- `rows()` building rows and splitting on a mark: fold the pairs, a bit extends the current row,
    a mark (or any non-bit) closes it and starts a fresh one; the final row is flushed at the end. -/
def splitAux (L : Line) : List Pair → List Bool → List (List Bool)
  | [], cur => [cur]
  | p :: ps, cur =>
    match classify L p with
    | some b => splitAux L ps (cur ++ [b])
    | none => cur :: splitAux L ps []

/-- `rows()` of a burst's pairs: split on marks, keep the rows that are all `bits` long. -/
def rowsModel (L : Line) (bits : Nat) (ps : List Pair) : List (List Bool) :=
  (splitAux L ps []).filter (fun r => r.length == bits)

/-- Running `splitAux` over a word's bit pairs appends exactly those bits to the accumulator. -/
theorem splitAux_encBits (L : Line) (wf : WF L) (bs : List Bool) (rest : List Pair)
    (cur : List Bool) :
    splitAux L (encBits L bs ++ rest) cur = splitAux L rest (cur ++ bs) := by
  induction bs generalizing cur with
  | nil => simp only [encBits, List.map_nil, List.nil_append, List.append_nil]
  | cons b bs ih =>
    show splitAux L (encBit L b :: (encBits L bs ++ rest)) cur
      = splitAux L rest (cur ++ (b :: bs))
    simp only [splitAux, classify_encBit L wf b]
    rw [ih, List.append_assoc, List.cons_append, List.nil_append]

/-- One word's pairs: its bits, then one mark. -/
def word (L : Line) (bs : List Bool) : List Pair := encBits L bs ++ [L.mark.nom]

/-- `n` words back to back. -/
def burst (L : Line) (bs : List Bool) : Nat → List Pair
  | 0 => []
  | n + 1 => word L bs ++ burst L bs n

/-- Splitting a burst of `n` identical words yields `n` copies of the bit-row and one empty trailing
    row (the final flush). -/
theorem splitAux_burst (L : Line) (wf : WF L) (hm : accepts L.mark L.mark.nom)
    (bs : List Bool) (n : Nat) :
    splitAux L (burst L bs n) [] = List.replicate n bs ++ [[]] := by
  induction n with
  | zero => rfl
  | succ n ih =>
    show splitAux L (word L bs ++ burst L bs n) [] = List.replicate (n + 1) bs ++ [[]]
    unfold word
    rw [List.append_assoc, List.singleton_append, splitAux_encBits L wf,
        splitAux, classify_mark L hm, ih, List.nil_append, List.replicate_succ,
        List.cons_append]

/-- The filter in `rowsModel` keeps every copy of a `bits`-long row. -/
theorem filter_replicate_len (bits : Nat) (bs : List Bool) (n : Nat) (h : bs.length = bits) :
    (List.replicate n bs).filter (fun r => r.length == bits) = List.replicate n bs := by
  have hp : (bs.length == bits) = true := by rw [h]; exact Nat.beq_refl bits
  induction n with
  | zero => rfl
  | succ n ih =>
    rw [List.replicate_succ,
        List.filter_cons_of_pos (p := fun r : List Bool => r.length == bits) hp, ih]

/-- **Mark-delimited multi-row parsing, with the framing shift.** A flat burst of `n` copies of one
    word (its bits, then a mark), after the gap-first sync skip (`start = 1`; pulse-first `start = 0`),
    parses by `rows()` into exactly `n` copies of the sent bit-row. The one-run framing shift together
    with the mark delimiter, proven over the decoder model for every well-formed record. -/
theorem rows_recover (L : Line) (wf : WF L) (hm : accepts L.mark L.mark.nom)
    (start : Nat) (s : Int) (bs : List Bool) (n : Nat) (hb : 0 < bs.length) :
    rowsModel L bs.length (frame start (List.replicate start s ++ flatPairs (burst L bs n)))
      = List.replicate n bs := by
  unfold frame rowsModel
  rw [drop_replicate_append, chunk2_flatPairs, splitAux_burst L wf hm, List.filter_append,
      filter_replicate_len bs.length bs n rfl]
  -- the trailing empty row is dropped: its length 0 is not `bits`, since the bit-row is non-empty
  cases bs with
  | nil => simp only [List.length_nil] at hb; exact absurd hb (Nat.lt_irrefl 0)
  | cons b bs' =>
    -- the empty row's length 0 beq (bs'.length + 1) reduces to `false`, so the filter drops it
    show List.replicate n (b :: bs') ++ [] = List.replicate n (b :: bs')
    rw [List.append_nil]

/-! ## A row that holds another device's pulse -/

/-- What `rows()` makes of a pair: a bit, the end of a row, or a pulse of another keying, where the row goes on. -/
inductive Sym where
  | bit (b : Bool)
  | ends
  | foreign

/-- `rows()` with its flag: a row that held a foreign pulse is dropped when it ends, and the next one starts clean. -/
def split : List Sym → List Bool → Bool → List (List Bool)
  | [], cur, bad => if bad then [] else [cur]
  | .bit b :: ps, cur, bad => split ps (cur ++ [b]) bad
  | .foreign :: ps, cur, _ => split ps cur true
  | .ends :: ps, cur, bad => (if bad then [] else [cur]) ++ split ps [] false

theorem split_bad (r : List Sym) (h : ∀ p ∈ r, p ≠ .ends) (rest : List Sym) (cur : List Bool) :
    split (r ++ .ends :: rest) cur true = split rest [] false := by
  induction r generalizing cur with
  | nil => simp [split]
  | cons p r ih =>
    have t := ih (fun q hq => h q (List.mem_cons_of_mem _ hq))
    cases p with
    | bit b => exact t _
    | foreign => exact t _
    | ends => exact absurd rfl (h .ends List.mem_cons_self)

/-- **A row with a foreign pulse anywhere in it gives nothing**, whatever its bits are, and what comes after it
    is read as if it had not been there. -/
theorem a_foreign_row_gives_nothing (r : List Sym) (h : ∀ p ∈ r, p ≠ .ends) (hf : Sym.foreign ∈ r)
    (rest : List Sym) (cur : List Bool) (bad : Bool) :
    split (r ++ .ends :: rest) cur bad = split rest [] false := by
  induction r generalizing cur bad with
  | nil => cases hf
  | cons p r ih =>
    have h' : ∀ q ∈ r, q ≠ .ends := fun q hq => h q (List.mem_cons_of_mem _ hq)
    cases p with
    | foreign => exact split_bad r h' rest cur
    | ends => exact absurd rfl (h .ends List.mem_cons_self)
    | bit b =>
      have hf' : Sym.foreign ∈ r := by
        cases hf with
        | tail _ m => exact m
      exact ih h' hf' _ _

/-- A pair as `splitAux` sees it: a bit or an end. -/
def plain (L : Line) (p : Pair) : Sym :=
  match classify L p with
  | some b => .bit b
  | none => .ends

/-- Without a foreign pulse nothing changed: `rows_recover` holds for this reader as it did. -/
theorem split_is_splitAux (L : Line) (ps : List Pair) (cur : List Bool) :
    split (ps.map (plain L)) cur false = splitAux L ps cur := by
  induction ps generalizing cur with
  | nil => rfl
  | cons p ps ih =>
    simp only [List.map_cons, plain, splitAux]
    cases classify L p with
    | some b => exact ih _
    | none => simp only [split, Bool.false_eq_true, ite_false, List.singleton_append]; rw [← ih]

end Waveglass.Framing
