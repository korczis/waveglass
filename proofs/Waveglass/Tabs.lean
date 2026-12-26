/-! The arrow keys on the tabs of a band: src/band-view.js. -/
namespace Waveglass.Tabs

/-- The tab beside tab `i` of `n`, one to the right or to the left, round the ends. -/
def beside (n i step : Int) : Int := (i + step + n) % n

/-- It is always one of the tabs. -/
theorem is_a_tab (n i step : Int) (h : 0 < n) : 0 ≤ beside n i step ∧ beside n i step < n :=
  ⟨Int.emod_nonneg _ (by omega), Int.emod_lt_of_pos _ h⟩

/-- Right and then left is where you were. -/
theorem there_and_back (n i step : Int) (h : 0 ≤ i ∧ i < n) : beside n (beside n i step) (-step) = i := by
  unfold beside
  rw [Int.add_assoc, Int.emod_add_emod, show i + step + n + (-step + n) = i + n * 2 by omega,
    Int.add_mul_emod_self_left, Int.emod_eq_of_lt h.1 h.2]

/-- `k` presses. -/
def walk (n i : Int) : Nat → Int
  | 0 => i
  | k + 1 => beside n (walk n i k) 1

theorem walk_is (n i : Int) (k : Nat) (h : 0 ≤ i ∧ i < n) : walk n i k = (i + k) % n := by
  induction k with
  | zero => simp [walk, Int.emod_eq_of_lt h.1 h.2]
  | succ k ih =>
    rw [walk, ih, beside, Int.add_assoc, Int.emod_add_emod, show i + (k : Int) + (1 + n) = i + ((k + 1 : Nat) : Int) + n by omega,
      Int.add_emod_right]

/-- Every tab is reached from every other with the one key. -/
theorem reaches_all (n i j : Int) (hi : 0 ≤ i ∧ i < n) (hj : 0 ≤ j ∧ j < n) : ∃ k : Nat, walk n i k = j := by
  refine ⟨(j - i + n).toNat, ?_⟩
  rw [walk_is n i _ hi, Int.toNat_of_nonneg (by omega), show i + (j - i + n) = j + n by omega, Int.add_emod_right,
    Int.emod_eq_of_lt hj.1 hj.2]

-- what the page's own code is held to as well (test/guards.mjs)
#guard beside 3 0 1 = 1
#guard beside 3 2 1 = 0
#guard beside 3 0 (-1) = 2
#guard beside 3 1 (-1) = 0
#guard beside 1 0 1 = 0
#guard beside 1 0 (-1) = 0
#guard beside 5 4 1 = 0

end Waveglass.Tabs
