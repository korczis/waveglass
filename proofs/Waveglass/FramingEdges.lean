import Waveglass.Framing

/-! The two length-edge branches of `native/rhai/protocol/coding/pairs.rs::rows`, which `proofs/Waveglass/Framing.lean`
listed as outside its model, proven here over the same Decoder model.

`Framing.lean` proves the framing shift on a burst of WHOLE pairs — the gap-first case, and the clean
pulse-first case where every row is an even run count. A real pulse-first receiver (`first: "pulse"`,
`gap_first = 0`) has two edges that the clean case does not:

  - **the lone trailing pulse.** A pulse-first word's last run can be a carrier-on pulse with no
    measured gap after it — the gap ran into the inter-word silence — so the flat run list has an ODD
    length. `rows()` groups by `chunks(2)` and drops that lone tail; `chunk2` models exactly this
    (`chunk2_flatPairs_tail`). The whole-pair prefix still decodes to its bits (`frame_decode_tail`).

  - **the tolerance band.** A measured run never lands on the nominal: it wanders with the
    transmitter's clock (the tests push ±15 %). `Decoder.classify_robust`/`decBits_robust` already
    prove a row reads back correctly for ANY runs inside the sent symbols' windows; this module lifts
    that through the framing shift and the lone trailing pulse (`frame_tail_robust`), so a received
    pulse-first burst, framed and chunked, still decodes bit for bit.

Everything here is axiom-clean (`[propext]` only). `Decoder`'s robustness lemmas reach `omega`, which
pulls `Quot.sound`; so this module re-proves the one window-disjointness fact (`not_both'`) from the
`Int` order directly, and carries the clean profile all the way to `frame_tail_robust`.

Built green under `proofs/` (`lake build`, Lean `v4.36.0`, no Mathlib), no `sorry`. -/

namespace Waveglass.FramingEdges

open Waveglass.Decoder Waveglass.Framing

/-! ## Edge 1 — the lone trailing pulse (odd run count) -/

/-- Grouping the flattened pairs plus ONE trailing lone run drops exactly that run and recovers the
    pairs: the model of `chunks(2)` on a pulse-first row that ends in a lone carrier-on pulse. -/
theorem chunk2_flatPairs_tail (ps : List Pair) (a : Int) :
    chunk2 (flatPairs ps ++ [a]) = ps := by
  induction ps with
  | nil => rfl
  | cons p ps ih =>
    show chunk2 (p.pulse :: p.gap :: (flatPairs ps ++ [a])) = p :: ps
    simp only [chunk2, ih]

/-- Framing a pulse-first burst (`start = 0`) whose flat runs end in a lone trailing pulse recovers
    exactly the pairs before that tail. -/
theorem frame_tail (ps : List Pair) (a : Int) :
    frame 0 (flatPairs ps ++ [a]) = ps := by
  unfold frame
  rw [List.drop_zero, chunk2_flatPairs_tail]

/-- **Edge 1.** A flat pulse-first one-row burst that ends in a lone trailing pulse still decodes
    back to exactly its bits: the framing drops the lone tail, the whole-pair prefix reads back. -/
theorem frame_decode_tail (L : Line) (wf : WF L) (bs : List Bool) (a : Int) :
    decBits L (frame 0 (flatPairs (encBits L bs) ++ [a])) = bs := by
  rw [frame_tail, decode_encode L wf]

/-! ## Edge 2 — the tolerance band, carried through the framing shift

`Decoder.classify_robust`/`decBits_robust` prove the row reads back under tolerance, but reach
`omega` and so depend on `Quot.sound`. To keep this edge axiom-clean, the one arithmetic fact —
disjoint windows never both accept a pair — is re-proven here from the `Int` order. -/

/-- Disjoint windows never both accept the same measured pair. The `omega`-free counterpart of
    `Decoder.not_both`, so everything built on it stays `[propext]`-only. -/
theorem not_both' (s t : SymSpec) (h : distinct s t) (p : Pair) :
    ¬ (accepts s p ∧ accepts t p) := by
  simp only [distinct, winDisj] at h
  intro hab
  simp only [accepts, inWin] at hab
  obtain ⟨⟨⟨spl, sph⟩, sgl, sgh⟩, ⟨tpl, tph⟩, tgl, tgh⟩ := hab
  rcases h with (hlt | hlt) | (hlt | hlt)
  · exact Int.lt_irrefl _ (Int.lt_of_le_of_lt (Int.le_trans tpl sph) hlt)
  · exact Int.lt_irrefl _ (Int.lt_of_le_of_lt (Int.le_trans spl tph) hlt)
  · exact Int.lt_irrefl _ (Int.lt_of_le_of_lt (Int.le_trans tgl sgh) hlt)
  · exact Int.lt_irrefl _ (Int.lt_of_le_of_lt (Int.le_trans sgl tgh) hlt)

/-- `classify` reads any in-window pair as the sent bit — the `omega`-free counterpart of
    `Decoder.classify_robust`. -/
theorem classify_robust' (L : Line) (h : WFWin L) (b : Bool) (p : Pair)
    (hp : accepts (symOf L b) p) : classify L p = some b := by
  cases b with
  | false =>
    simp only [symOf] at hp
    have hmark : ¬ accepts L.mark p := fun hc => not_both' L.mark L.zero h.mark_zero p ⟨hc, hp⟩
    unfold classify
    split
    · exact absurd ‹_› hmark
    · rfl
  | true =>
    simp only [symOf] at hp
    have hmark : ¬ accepts L.mark p := fun hc => not_both' L.mark L.one h.mark_one p ⟨hc, hp⟩
    have hzero : ¬ accepts L.zero p := fun hc => not_both' L.zero L.one h.zero_one p ⟨hc, hp⟩
    unfold classify
    split
    · exact absurd ‹_› hmark
    · rfl

/-- A whole row read under tolerance reads back bit for bit — the `omega`-free counterpart of
    `Decoder.decBits_robust`. -/
theorem decBits_robust' (L : Line) (h : WFWin L) (ps : List Pair) (bs : List Bool)
    (hrel : InWindows L ps bs) : decBits L ps = bs := by
  induction hrel with
  | nil => rfl
  | @cons p b ps' bs' hpb _ ih =>
    have hc : classify L p = some b := classify_robust' L h b p hpb
    show decBits L (p :: ps') = b :: bs'
    unfold decBits
    rw [List.filterMap_cons_some hc]
    have hih : ps'.filterMap (classify L) = bs' := ih
    rw [hih]

/-- **Edge 2 (and Edge 1 together).** A received pulse-first burst whose measured runs form whole
    pairs within the sent bits' windows, then one lone trailing pulse, framed (`start = 0`) and
    chunked, decodes back bit for bit: the tolerance band carried through the framing shift and the
    lone-tail drop. Axiom-clean. -/
theorem frame_tail_robust (L : Line) (h : WFWin L) (ps : List Pair) (bs : List Bool)
    (a : Int) (hrel : InWindows L ps bs) :
    decBits L (frame 0 (flatPairs ps ++ [a])) = bs := by
  rw [frame_tail]
  exact decBits_robust' L h ps bs hrel

end Waveglass.FramingEdges
