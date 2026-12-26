/-! What a `decode` job keeps: `Bound::over` and the place of a reading in `Readings::hear` of
native/server/jobs/decode.rs. A reading is its time here; the oldest is the first. -/
namespace Waveglass.Readings

/-- A reading that came goes after all that are not newer. -/
def put (t : Nat) (all : List Nat) : List Nat :=
  all.takeWhile (· ≤ t) ++ t :: all.dropWhile (· ≤ t)

/-- How many of the oldest are over the bound at `now`: too old, or too many. -/
def over (number age now : Nat) (all : List Nat) : Nat :=
  max (all.takeWhile (· + age < now)).length (all.length - number)

def keep (number age now : Nat) (all : List Nat) : List Nat := all.drop (over number age now all)

def Sorted (all : List Nat) : Prop := all.Pairwise (· ≤ ·)

theorem after_the_rest (t : Nat) (all : List Nat) (h : Sorted all) : ∀ x ∈ all.dropWhile (· ≤ t), t ≤ x := by
  induction all with
  | nil => simp
  | cons a rest ih =>
    have ⟨least, sorted⟩ := List.pairwise_cons.mp h
    by_cases ha : a ≤ t
    · simpa [List.dropWhile_cons, ha] using ih sorted
    · intro x hx
      simp only [List.dropWhile_cons, ha, decide_false, Bool.false_eq_true, ite_false, List.mem_cons] at hx
      rcases hx with rfl | hx
      · omega
      · have := least x hx; omega

theorem before (t : Nat) (all : List Nat) : ∀ x ∈ all.takeWhile (· ≤ t), x ≤ t := by
  induction all with
  | nil => simp
  | cons a rest ih =>
    by_cases ha : a ≤ t
    · simpa [List.takeWhile_cons, ha] using ih
    · simp [ha]

/-- The readings stay in the order of their times, in whatever order they come. -/
theorem put_sorted (t : Nat) (all : List Nat) (h : Sorted all) : Sorted (put t all) := by
  have split : all.takeWhile (· ≤ t) ++ all.dropWhile (· ≤ t) = all := List.takeWhile_append_dropWhile
  have parts : Sorted (all.takeWhile (· ≤ t) ++ all.dropWhile (· ≤ t)) := by rw [split]; exact h
  obtain ⟨left, right, across⟩ := List.pairwise_append.mp parts
  refine List.pairwise_append.mpr ⟨left, List.pairwise_cons.mpr ⟨after_the_rest t all h, right⟩, ?_⟩
  intro x hx y hy
  rcases List.mem_cons.mp hy with rfl | hy
  · exact before _ all x hx
  · exact across x hx y hy

/-- Never more than the number. -/
theorem keep_few (number age now : Nat) (all : List Nat) : (keep number age now all).length ≤ number := by
  simp only [keep, over, List.length_drop]
  omega

theorem fresh_after (age now : Nat) (all : List Nat) (h : Sorted all) :
    ∀ x ∈ all.drop (all.takeWhile (· + age < now)).length, now ≤ x + age := by
  induction all with
  | nil => simp
  | cons a rest ih =>
    have ⟨least, sorted⟩ := List.pairwise_cons.mp h
    by_cases ha : a + age < now
    · simpa [List.takeWhile_cons, ha] using ih sorted
    · intro x hx
      simp only [List.takeWhile_cons, ha, decide_false, Bool.false_eq_true, ite_false, List.length_nil, List.drop_zero, List.mem_cons] at hx
      rcases hx with rfl | hx
      · omega
      · have := least x hx; omega

/-- None older than the age. -/
theorem keep_fresh (number age now : Nat) (all : List Nat) (h : Sorted all) :
    ∀ x ∈ keep number age now all, now ≤ x + age := by
  intro x hx
  apply fresh_after age now all h x
  have more : over number age now all = (all.takeWhile (· + age < now)).length + (over number age now all - (all.takeWhile (· + age < now)).length) := by
    unfold over; omega
  rw [keep, more, ← List.drop_drop] at hx
  exact List.mem_of_mem_drop hx

/-- The oldest go first: none that was dropped is newer than one that is kept. -/
theorem dropped_are_oldest (number age now : Nat) (all : List Nat) (h : Sorted all) :
    ∀ x ∈ all.take (over number age now all), ∀ y ∈ keep number age now all, x ≤ y := by
  have parts : Sorted (all.take (over number age now all) ++ keep number age now all) := by
    rw [keep, List.take_append_drop]; exact h
  exact (List.pairwise_append.mp parts).2.2

theorem stale_not_all (age now t : Nat) (rest : List Nat) (fresh : now ≤ t + age) :
    ((rest ++ [t]).takeWhile (· + age < now)).length ≤ rest.length := by
  induction rest with
  | nil => simp [Nat.not_lt.mpr fresh]
  | cons a rest ih =>
    by_cases ha : a + age < now
    · simpa [List.takeWhile_cons, ha] using ih
    · simp [ha]

/-- The newest is kept: a bound of at least one never drops it while it is not too old. -/
theorem keep_newest (number age now t : Nat) (rest : List Nat) (some : 0 < number) (fresh : now ≤ t + age) :
    t ∈ keep number age now (rest ++ [t]) := by
  have few : over number age now (rest ++ [t]) ≤ rest.length := by
    have := stale_not_all age now t rest fresh
    simp only [over, List.length_append, List.length_singleton]
    omega
  simp [keep, List.drop_append_of_le_length few]

/-- Nothing is kept that never came. -/
theorem keep_only (number age now : Nat) (all : List Nat) : ∀ x ∈ keep number age now all, x ∈ all :=
  fun _ hx => List.mem_of_mem_drop hx

end Waveglass.Readings
