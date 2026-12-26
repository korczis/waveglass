/-! How long a wavering signal keeps its row: `stay` of src/steady.js, in ms. -/
namespace Waveglass.Steady

/-- The stay of a signal that left `n` times: doubled each time, six times at most. -/
def stay (first n : Nat) : Nat := first * 2 ^ (min n 6)

/-- It never shrinks. -/
theorem stay_grows (first : Nat) {n m : Nat} (h : n ≤ m) : stay first n ≤ stay first m :=
  Nat.mul_le_mul_left _ (Nat.pow_le_pow_right (by decide) (by omega))

/-- A carrier that ended is gone after sixty-four first stays at the latest. -/
theorem stay_bounded (first n : Nat) : stay first n ≤ first * 64 :=
  Nat.mul_le_mul_left _ (Nat.le_trans (Nat.pow_le_pow_right (by decide) (Nat.min_le_right n 6)) (by decide))

/-- The silence a signal needs to leave `n` times. -/
def silence (first : Nat) : Nat → Nat
  | 0 => 0
  | n + 1 => silence first n + stay first n

/-- Leaving once more takes a whole stay, so one that left `k` times more after the sixth was silent for
`k` times the longest: with a quarter of an hour, no more than four times an hour. -/
theorem blinks_are_few (first k : Nat) : silence first (6 + k) = silence first 6 + k * (first * 64) := by
  induction k with
  | zero => simp
  | succ k ih =>
    have e : stay first (6 + k) = first * 64 := by
      unfold stay; rw [Nat.min_eq_right (by omega)]
    rw [← Nat.add_assoc, silence, ih, e, Nat.succ_mul, Nat.add_assoc]

end Waveglass.Steady
