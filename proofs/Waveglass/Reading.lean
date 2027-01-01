import Waveglass.Framing

/-! The most-repeated-row selection of `native/rhai/protocol/burst.rs::candidate`, proven over the model
`Framing` already builds.

`rows_recover` (`Waveglass.Framing`) proves the framing shift: a flat burst of `n` copies of one
word, after the gap-first sync skip, parses by `rows()` into exactly `List.replicate n bs` — `n`
copies of the sent bit-row. This module takes those rows and models what `candidate` does next:

  - **count** the rows (`counted.iter_mut().find(|(r, _)| *r == row)`, increment or push): an
    insertion-ordered tally, each distinct row with how many times it occurred;
  - **retain** only the rows that are not a single repeated bit
    (`counted.retain(|(r, _)| r.iter().any(|b| *b != r[0]))`) — all-zeros or all-ones is a stuck
    transmitter or noise, never a device;
  - take the **most repeated** survivor (`counted.sort_by(|a, b| b.1.cmp(&a.1))`, then the first); and
  - require the record's `agree` check: a row heard fewer than `times` times is no reading.

Over a burst that `rows_recover` recovers as `List.replicate n bs`, for `n ≥ 1` and a row `bs` that
is not a single repeated bit, this module proves the selection returns exactly `bs` with count `n`
(`tally_replicate`, `reading_selects`, `reading_from_burst`), and that the `agree(times)` check holds
iff `n ≥ times` (`agree_holds`).

The limit: these theorems stand for `n` equal copies of one row, so for a tally of one entry, and for
nothing else. Two steps of `candidate` are not modelled:

  - It judges each row. A row whose fields do not meet the record (`values`: a constant, a range) is
    dropped, and one whose check in the frame does not hold (`whole`) is at most a partial reading. The
    model takes a row as readable.
  - Where the rows of a burst disagree it sorts them by their counts, the most repeated first and equal
    counts in the order they were heard, and takes the first VALID one. So the first heard wins a tie,
    and a valid row that repeats less is taken before an invalid one that repeats more. `maxByCount`
    differs there: it keeps the later of two equal counts and asks nothing of a row. Over one entry the
    two are the same.

What is read when noise damages some of the copies is therefore not proven here.

Built green under `proofs/` (`lake build`, Lean `v4.36.0`, no Mathlib), no `sorry` and no axiom of
its own. -/

namespace Waveglass.Reading

open Waveglass.Decoder
open Waveglass.Framing

/-- Fold one more row into an insertion-ordered tally: find the first entry whose row is equal and
    bump its count, else append a fresh `(row, 1)`. The model of
    `counted.iter_mut().find(|(r, _)| *r == row)` followed by increment-or-push. -/
def bump : List (List Bool × Nat) → List Bool → List (List Bool × Nat)
  | [], row => [(row, 1)]
  | (r, k) :: rest, row => if r = row then (r, k + 1) :: rest else (r, k) :: bump rest row

/-- Count every row of a burst into a tally, left to right, from a running accumulator. -/
def tallyAux : List (List Bool × Nat) → List (List Bool) → List (List Bool × Nat)
  | acc, [] => acc
  | acc, row :: rows => tallyAux (bump acc row) rows

/-- The tally of a burst's rows: `candidate`'s `counted` after the counting loop. -/
def tally (rows : List (List Bool)) : List (List Bool × Nat) := tallyAux [] rows

/-- A row is not a single repeated bit: some element differs from the first (`r[0]`). The model of
    `r.iter().any(|b| *b != r[0])`; over an empty row it is `false`, as `any` of nothing is. -/
def notConst (r : List Bool) : Bool := r.any (fun b => b != r.headD false)

/-- `candidate`'s `counted.retain(...)`: drop every all-equal row. -/
def retainNonConst (c : List (List Bool × Nat)) : List (List Bool × Nat) :=
  c.filter (fun e => notConst e.1)

/-- The most-repeated survivor: fold keeping the entry of greatest count, and on a tie the later one.
    `candidate` takes the first heard on a tie, and only among valid rows; the theorems below use this
    only over a tally of one entry, where the two agree. `none` for an empty tally. -/
def maxByCount : List (List Bool × Nat) → Option (List Bool × Nat)
  | [] => none
  | e :: es => some (es.foldl (fun best x => if best.2 ≤ x.2 then x else best) e)

/-- One record `agree` check: the chosen row must repeat at least `times`. The model of
    `*count < need`, which makes a row partial, for the `times` of a `"kind": "agree"` check. -/
def agreeHolds (times count : Nat) : Bool := decide (times ≤ count)

/-! ## The counting loop over a clean burst -/

/-- Counting `n` more copies of the one row `bs` into a tally that already holds `(bs, k)` as its one
    entry lands them all on that entry: the count rises by `n`, the tally keeps its shape. -/
theorem tallyAux_replicate (bs : List Bool) (k n : Nat) :
    tallyAux [(bs, k)] (List.replicate n bs) = [(bs, k + n)] := by
  induction n generalizing k with
  | zero => rfl
  | succ n ih =>
    show tallyAux (bump [(bs, k)] bs) (List.replicate n bs) = [(bs, k + (n + 1))]
    have hb : bump [(bs, k)] bs = [(bs, k + 1)] := by
      show (if bs = bs then (bs, k + 1) :: [] else (bs, k) :: bump [] bs) = [(bs, k + 1)]
      simp only [reduceIte]
    have harith : k + 1 + n = k + (n + 1) := by
      rw [Nat.add_right_comm, Nat.add_assoc]
    rw [hb, ih (k + 1), harith]

/-- **The counting loop.** `candidate` counting a burst that framed back to `n ≥ 1` copies of the one
    row `bs` yields the single tally entry `(bs, n)`: one distinct row, seen `n` times. -/
theorem tally_replicate (bs : List Bool) (n : Nat) (hn : 0 < n) :
    tally (List.replicate n bs) = [(bs, n)] := by
  cases n with
  | zero => exact absurd hn (Nat.lt_irrefl 0)
  | succ m =>
    show tallyAux [] (List.replicate (m + 1) bs) = [(bs, m + 1)]
    rw [List.replicate_succ]
    show tallyAux (bump [] bs) (List.replicate m bs) = [(bs, m + 1)]
    show tallyAux [(bs, 1)] (List.replicate m bs) = [(bs, m + 1)]
    rw [tallyAux_replicate bs 1 m, Nat.add_comm 1 m]

/-! ## Retain and the most-repeated pick -/

/-- The noise guard keeps the one surviving row: a row that is not a single repeated bit is retained,
    and a one-entry tally stays a one-entry tally. -/
theorem retainNonConst_single (bs : List Bool) (n : Nat) (hne : notConst bs = true) :
    retainNonConst [(bs, n)] = [(bs, n)] := by
  unfold retainNonConst
  have hp : (fun e : List Bool × Nat => notConst e.1) (bs, n) = true := hne
  rw [List.filter_cons_of_pos (p := fun e : List Bool × Nat => notConst e.1) hp, List.filter_nil]

/-- The most repeated of a one-entry tally is that entry. -/
theorem maxByCount_single (bs : List Bool) (n : Nat) :
    maxByCount [(bs, n)] = some (bs, n) := rfl

/-! ## The selection and the agree check -/

/-- **The most-repeated-row selection.** Over a burst that framed back to `n ≥ 1` copies of one row
    `bs` that is not a single repeated bit, `candidate`'s count / retain-non-constant / most-repeated
    pipeline returns exactly `bs` with count `n`. The counterpart of `decode_encode` and
    `rows_recover` for the selection step. -/
theorem reading_selects (bs : List Bool) (n : Nat) (hn : 0 < n) (hne : notConst bs = true) :
    maxByCount (retainNonConst (tally (List.replicate n bs))) = some (bs, n) := by
  rw [tally_replicate bs n hn, retainNonConst_single bs n hne, maxByCount_single]

/-- **The `agree` check.** For the chosen row's count, a record's `agree` check with threshold
    `times` holds iff the row repeats at least `times` — iff `n ≥ times` for a burst of `n` copies. -/
theorem agree_holds (times count : Nat) : agreeHolds times count = true ↔ times ≤ count := by
  unfold agreeHolds
  exact decide_eq_true_iff

/-- **End to end, from the flat burst.** A flat burst of `n ≥ 1` copies of one word whose bit-row
    `bs` is not a single repeated bit, after the gap-first sync skip (`start = 1`; pulse-first
    `start = 0`), is framed by `rows()` into `n` copies of `bs` (`rows_recover`) and then selected by
    `candidate` as exactly `bs` with count `n`, where that row is readable. The framing shift and the most-repeated-row selection,
    composed, for every well-formed record. -/
theorem reading_from_burst (L : Line) (wf : WF L) (hm : accepts L.mark L.mark.nom)
    (start : Nat) (s : Int) (bs : List Bool) (n : Nat) (hn : 0 < n) (hb : 0 < bs.length)
    (hne : notConst bs = true) :
    maxByCount (retainNonConst (tally
        (rowsModel L bs.length (frame start (List.replicate start s ++ flatPairs (burst L bs n))))))
      = some (bs, n) := by
  rw [rows_recover L wf hm start s bs n hb]
  exact reading_selects bs n hn hne

end Waveglass.Reading
