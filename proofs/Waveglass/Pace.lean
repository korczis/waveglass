/-
Whether a source gives samples faster than there can be any (native/core/pace.rs).

Each read brings samples that last `s` and comes after `d` of the clock, a fiftieth added. The source is
`ahead` by what they last beyond that, and a pause is not saved up.
-/
namespace Pace

/-- One read. -/
def step (ahead : Nat) (r : Nat × Nat) : Nat := ahead + r.1 - r.2

/-- How far ahead after all of them. -/
def run (ahead : Nat) (rs : List (Nat × Nat)) : Nat := rs.foldl step ahead

/-- What they last, and the time they took. -/
def lasts (rs : List (Nat × Nat)) : Nat := (rs.map (·.1)).sum
def took (rs : List (Nat × Nat)) : Nat := (rs.map (·.2)).sum

/-- It never says less than the samples are ahead by: a source that repeats is told. -/
theorem no_less (rs : List (Nat × Nat)) (a : Nat) : a + lasts rs ≤ run a rs + took rs := by
  induction rs generalizing a with
  | nil => simp [lasts, took, run]
  | cons r rs ih =>
    have h := ih (step a r)
    simp only [lasts, took, run, List.map_cons, List.sum_cons, List.foldl_cons] at h ⊢
    unfold step at h ⊢
    omega

theorem a_repeating_source_is_told (rs : List (Nat × Nat)) (most : Nat) (h : took rs + most < lasts rs) : most < run 0 rs := by
  have := no_less rs 0
  omega

/-- A source that is nowhere ahead by more than its driver holds is never told: whatever pauses came before. -/
theorem one_that_keeps_time_is_not (rs : List (Nat × Nat)) (a held : Nat) (ha : a ≤ held)
    (h : ∀ i j, lasts ((rs.drop i).take j) ≤ took ((rs.drop i).take j) + held)
    (h0 : ∀ j, a + lasts (rs.take j) ≤ took (rs.take j) + held) : run a rs ≤ held := by
  induction rs generalizing a with
  | nil => simpa [run] using ha
  | cons r rs ih =>
    have one := h0 1
    simp only [List.take_succ_cons, List.take_zero, lasts, took, List.map_cons, List.map_nil, List.sum_cons, List.sum_nil] at one
    show run (step a r) rs ≤ held
    apply ih
    · unfold step; omega
    · intro i j
      have := h (i + 1) j
      simpa using this
    · intro j
      have whole := h0 (j + 1)
      have rest := h 1 j
      simp only [List.take_succ_cons, lasts, took, List.map_cons, List.sum_cons] at whole
      simp only [List.drop_succ_cons, List.drop_zero, lasts, took] at rest
      unfold step lasts took
      omega

end Pace
