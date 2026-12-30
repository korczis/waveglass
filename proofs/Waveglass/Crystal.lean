/-! What a radio is asked for so that it stands where the tuning says, though its crystal is off: `hardware` of
native/radio/crystal.rs and of src/crystal.js, in whole hertz. `p` is the correction in thousandths of a part per
million, positive where the radio shows a known carrier too high; `parts` of them are the whole. A radio so corrected
that is asked for `h` truly stands at `h * parts / (parts + p)`. -/
namespace Waveglass.Crystal

def parts : Int := 1000000000

/-- `a * (1 + p / parts)` to the nearest hertz. -/
def hardware (a p : Int) : Int := a + (2 * (a * p) + parts) / (2 * parts)

/-- Where a radio asked for `h` truly stands, to the nearest hertz. -/
def stands (h p : Int) : Int := (2 * (h * parts) + (parts + p)) / (2 * (parts + p))

/-- No correction changes nothing. -/
theorem none_is_none (a : Int) : hardware a 0 = a := by
  simp only [hardware, parts, Int.mul_zero]; omega

/-- It is the nearest whole hertz: never more than half of one off. -/
theorem half_a_hertz (a p : Int) :
    -parts ≤ 2 * (hardware a p * parts - a * (parts + p)) ∧ 2 * (hardware a p * parts - a * (parts + p)) ≤ parts := by
  have e : a * (parts + p) = a * parts + a * p := Int.mul_add ..
  rw [e]
  simp only [hardware, parts]
  generalize a * p = x
  omega

/-- What the radio stands at, read back, is what was asked for within the rounding of one hertz. -/
theorem read_back (a p : Int) (h : -(parts / 2) ≤ p) :
    a - 1 ≤ stands (hardware a p) p ∧ stands (hardware a p) p ≤ a + 1 := by
  obtain ⟨lo, hi⟩ := half_a_hertz a p
  have d : 0 < parts + p := by simp only [parts] at *; omega
  have e : 2 * (hardware a p * parts) + (parts + p)
      = (2 * (hardware a p * parts - a * (parts + p)) + (parts + p)) + 2 * (parts + p) * a := by
    rw [Int.mul_assoc 2 (parts + p) a, Int.mul_comm (parts + p) a]; omega
  unfold stands
  rw [e, Int.add_mul_ediv_left _ _ (by omega)]
  generalize 2 * (hardware a p * parts - a * (parts + p)) = r at *
  have low : -1 ≤ (r + (parts + p)) / (2 * (parts + p)) :=
    (Int.le_ediv_iff_mul_le (by omega)).2 (by simp only [parts] at *; omega)
  have high : (r + (parts + p)) / (2 * (parts + p)) < 2 :=
    (Int.ediv_lt_iff_lt_mul (by omega)).2 (by simp only [parts] at *; omega)
  omega

/-- A radio that shows too high is read back exactly. -/
theorem read_back_exactly (a p : Int) (h : 0 < p) : stands (hardware a p) p = a := by
  obtain ⟨lo, hi⟩ := half_a_hertz a p
  have d : 0 < parts + p := by simp only [parts] at *; omega
  have e : 2 * (hardware a p * parts) + (parts + p)
      = (2 * (hardware a p * parts - a * (parts + p)) + (parts + p)) + 2 * (parts + p) * a := by
    rw [Int.mul_assoc 2 (parts + p) a, Int.mul_comm (parts + p) a]; omega
  unfold stands
  rw [e, Int.add_mul_ediv_left _ _ (by omega)]
  generalize 2 * (hardware a p * parts - a * (parts + p)) = r at *
  rw [Int.ediv_eq_zero_of_lt (by simp only [parts] at *; omega) (by simp only [parts] at *; omega)]
  omega

/-- A radio that shows too high is asked for more, and one that shows too low for less. -/
theorem sign (a p : Int) (h : 0 ≤ a) :
    (0 ≤ p → a ≤ hardware a p) ∧ (p ≤ 0 → hardware a p ≤ a) := by
  constructor
  · intro hp
    have := Int.mul_nonneg h hp
    simp only [hardware, parts]; omega
  · intro hp
    have := Int.mul_nonpos_of_nonneg_of_nonpos h hp
    simp only [hardware, parts]; omega

/-- A higher centre is never asked for lower, so a band keeps its order. -/
theorem keeps_order (a b p : Int) (h : a ≤ b) (hp : -parts ≤ p) : hardware a p ≤ hardware b p := by
  have m : a * (parts + p) ≤ b * (parts + p) := Int.mul_le_mul_of_nonneg_right h (by omega)
  rw [Int.mul_add, Int.mul_add] at m
  simp only [hardware, parts] at *
  omega

#guard hardware 100000000 20000 = 100002000
#guard hardware 100000000 (-1500) = 99999850
-- half a hertz rounded up, below a crystal that is fast: the one hertz of `read_back` is reached
#guard stands (hardware 1090000000 (-37250)) (-37250) = 1090000001

end Waveglass.Crystal
