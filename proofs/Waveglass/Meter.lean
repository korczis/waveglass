/-! The meter's level: `level` and `heard` of src/signals.js, over whole Hz and dB. -/
namespace Waveglass.Meter

/-- The strongest of some levels; nothing is under -200 dBFS. -/
def most (l : List Int) : Int := l.foldl max (-200)

/-- Is a bin the converter's own, at the centre or beside it? -/
def own (dc i : Nat) : Bool := decide (i ≤ dc + 1 ∧ dc ≤ i + 1)

/-- The level of a channel whose bins are `seen`, each with its index: without the converter's own,
unless it holds nothing else. -/
def strongest (dc : Nat) (spike : Bool) (seen : List (Int × Nat)) : Int :=
  let rest := seen.filter fun s => !(spike && own dc s.2)
  most ((if rest = [] then seen else rest).map (·.1))

/-- The level between two frequencies, or none outside the frame. -/
def level (freq rate : Int) (db : List Int) (lo hi : Int) (spike : Bool) : Option Int :=
  let bins : Int := db.length
  let left := freq - rate / 2
  let a := (lo - left) * bins / rate
  let b := -((left - hi) * bins / rate)
  if b < 0 ∨ bins ≤ a then none
  else some (strongest (db.length / 2) spike (db.zipIdx.filter fun s => decide (a ≤ s.2 ∧ (s.2 : Int) ≤ b)))

theorem fold_ge (l : List Int) (z : Int) : z ≤ l.foldl max z ∧ ∀ x ∈ l, x ≤ l.foldl max z := by
  induction l generalizing z with
  | nil => simp
  | cons y rest ih =>
    have := ih (max z y)
    simp only [List.foldl_cons, List.mem_cons, forall_eq_or_imp]
    exact ⟨by omega, by omega, this.2⟩

theorem fold_mem (l : List Int) (z : Int) : l.foldl max z = z ∨ l.foldl max z ∈ l := by
  induction l generalizing z with
  | nil => simp
  | cons y rest ih =>
    simp only [List.foldl_cons, List.mem_cons]
    rcases ih (max z y) with h | h
    · rw [h]; omega
    · exact .inr (.inr h)

/-- No signal of the channel is above what the meter shows. -/
theorem none_above (dc : Nat) (spike : Bool) (seen : List (Int × Nat)) (s : Int × Nat) (m : s ∈ seen)
    (h : (spike && own dc s.2) = false) : s.1 ≤ strongest dc spike seen := by
  have r : s ∈ seen.filter fun s => !(spike && own dc s.2) := List.mem_filter.mpr ⟨m, by simp [h]⟩
  unfold strongest most
  simp only
  rw [ite_eq_right (List.ne_nil_of_mem r)]
  exact (fold_ge _ _).2 _ (List.mem_map_of_mem r)

/-- The radio's own spike is never shown as a signal beside another reading: what is shown is then a
bin that is not the converter's. -/
theorem spike_unseen (dc : Nat) (spike : Bool) (seen : List (Int × Nat)) (t : Int × Nat) (m : t ∈ seen)
    (h : (spike && own dc t.2) = false) :
    strongest dc spike seen = -200 ∨ ∃ s ∈ seen, (spike && own dc s.2) = false ∧ s.1 = strongest dc spike seen := by
  have r : t ∈ seen.filter fun s => !(spike && own dc s.2) := List.mem_filter.mpr ⟨m, by simp [h]⟩
  unfold strongest most
  simp only
  rw [ite_eq_right (List.ne_nil_of_mem r)]
  rcases fold_mem ((seen.filter fun s => !(spike && own dc s.2)).map (·.1)) (-200) with e | e
  · exact .inl e
  · obtain ⟨s, hs, q⟩ := List.mem_map.mp e
    have := List.mem_filter.mp hs
    exact .inr ⟨s, this.1, by have := this.2; revert this; cases spike && own dc s.2 <;> simp, q⟩

/-- The noise of one hertz: what the radio measured, or of an older one that does not say it, what its floor makes it,
which stands for a bin of the display, 10 to the power `b` hertz wide. -/
def noise (measured : Option Int) (floor : Int) (b : Nat) : Int := measured.getD (floor - 10 * b)

/-- What a receiver read of its own channel, (its width, its level): the level, and how far it is over the noise of
that width, `one` being that of one hertz. Widths are 10 to the power `p` hertz, so that their noise is a whole number
of decibels over it. -/
def heard (reading : Option (Int × Int)) (one : Int) (p : Nat) : Option (Int × Int) :=
  match reading with
  | some (width, db) => if width = 10 ^ p then some (db, max 0 (db - one - 10 * p)) else none
  | none => none

/-- What is shown was read in the width that is shown, -/
theorem heard_its_own (width db one : Int) (p : Nat) (r : Int × Int) (h : heard (some (width, db)) one p = some r) :
    width = 10 ^ p ∧ r.1 = db := by
  unfold heard at h; dsimp only at h; split at h
  · next e => exact ⟨e, by cases h; rfl⟩
  · cases h

/-- and is never under the noise, nor further over it than the noise of a single hertz would make it. -/
theorem heard_over_noise (reading : Option (Int × Int)) (one : Int) (p : Nat) (r : Int × Int) (h : heard reading one p = some r) :
    0 ≤ r.2 ∧ r.2 ≤ max 0 (r.1 - one) := by
  unfold heard at h; split at h
  · split at h
    · cases h; dsimp only; omega
    · cases h
  · cases h

/-- Noise alone reads 0 dB in every width, and what lifts the level by `s` over it reads `s`: neither the display's
bins nor the transform's have a part in it. -/
theorem heard_exact (one : Int) (p s : Nat) : heard (some (10 ^ p, one + 10 * p + s)) one p = some (one + 10 * p + s, (s : Int)) := by
  unfold heard; simp only [ite_true]; congr 2; omega

/-- Eight bins; the middle ones are the converter's. -/
def dip : List Int := [(-70), (-60), (-71), (-30), (-20), (-31), (-72), (-50)]

-- what the page's own code is held to as well (test/guards.mjs)
#guard level 100000 8000 dip 100000 101000 true = some (-20)
#guard level 100000 8000 dip 100000 101000 false = some (-20)
#guard level 100000 8000 dip 99000 99900 true = some (-20)
#guard level 100000 8000 dip 99000 99900 false = some (-20)
#guard level 100000 8000 dip 100000 100900 true = some (-20)
#guard level 100000 8000 dip 100000 100900 false = some (-20)
#guard level 100000 8000 dip 96000 98000 true = some (-60)
#guard level 100000 8000 dip 96000 98000 false = some (-60)
#guard level 100000 8000 dip 96000 104000 true = some (-50)
#guard level 100000 8000 dip 96000 104000 false = some (-20)
#guard level 100000 8000 dip 103500 109000 true = some (-50)
#guard level 100000 8000 dip 103500 109000 false = some (-50)
#guard level 100000 8000 dip 90000 95000 true = none
#guard level 100000 8000 dip 90000 95000 false = none
#guard level 100000 8000 dip 104000 105000 true = none
#guard level 100000 8000 dip 104000 105000 false = none
#guard level 100000 8000 dip 99900 100100 true = some (-20)
#guard level 100000 8000 dip 99900 100100 false = some (-20)
#guard noise (some (-130)) (-90) 3 = -130
#guard noise none (-90) 3 = -120
#guard heard (some (1000, (-50))) (-130) 3 = some (-50, 50)
#guard heard (some (10000, (-50))) (-130) 4 = some (-50, 40)
#guard heard (some (1000, (-100))) (-130) 3 = some (-100, 0)
#guard heard (some (1000, (-105))) (-130) 3 = some (-105, 0)
#guard heard (some (10000, (-50))) (-130) 3 = none
#guard heard none (-130) 3 = none

end Waveglass.Meter
