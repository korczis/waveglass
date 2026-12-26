/-! The part of a turn a carrier has made: `turn` of native/sim.rs, in whole numbers. -/
namespace Waveglass.Turn

/-- `hz` turns a second at sample `k` of `rate` a second, in `1/rate` of a turn. -/
def turn (hz k rate : Int) : Int := hz * (k % rate) % rate

/-- Reducing the sample's number first changes nothing: the phase after an hour is as exact as
after a second. -/
theorem reduced_is_exact (hz k rate : Int) : turn hz k rate = hz * k % rate := by
  unfold turn; rw [Int.mul_emod, Int.emod_emod_of_dvd _ (Int.dvd_refl rate), ← Int.mul_emod]

/-- It is a part of one turn. -/
theorem within_a_turn (hz k rate : Int) (h : 0 < rate) :
    0 ≤ turn hz k rate ∧ turn hz k rate < rate :=
  ⟨Int.emod_nonneg _ (by omega), Int.emod_lt_of_pos _ h⟩

/-- It moves by the same step at every sample, so blocks of any size join without a jump. -/
theorem steps_on (hz k n rate : Int) :
    turn hz (k + n) rate = (turn hz k rate + hz * n) % rate := by
  simp only [reduced_is_exact, Int.mul_add, Int.emod_add_emod]

/-- What fits 64 bits: no product is larger than the offset times the rate. -/
theorem product_bounded (hz k rate : Int) (h : 0 < rate) (hz0 : 0 ≤ hz) :
    hz * (k % rate) ≤ hz * rate :=
  Int.mul_le_mul_of_nonneg_left (Int.le_of_lt (Int.emod_lt_of_pos _ h)) hz0

end Waveglass.Turn
