/-! Where a tone appears among samples (src/labs/kit.js, `alias`), in whole hertz. -/
namespace Waveglass.Alias

/-- The alias of `f` at the sample rate `r`: `f` less the whole rates nearest to it. -/
def alias (f r : Int) : Int := f - (2 * f + r) / (2 * r) * r

/-- It lies in the band the samples span: from half the rate below the centre to half above, not reaching it. -/
theorem in_the_band (f : Int) {r : Int} (h : 0 < r) : -r ≤ 2 * alias f r ∧ 2 * alias f r < r := by
  have h2 : (0 : Int) < 2 * r := by omega
  have lo := Int.emod_nonneg (2 * f + r) (Int.ne_of_gt h2)
  have hi := Int.emod_lt_of_pos (2 * f + r) h2
  have e := Int.emod_add_mul_ediv (2 * f + r) (2 * r)
  have c : 2 * r * ((2 * f + r) / (2 * r)) = 2 * ((2 * f + r) / (2 * r) * r) := by
    rw [Int.mul_assoc, Int.mul_comm r]
  unfold alias
  omega

/-- What differs by a whole number of rates has one alias: the samples cannot tell the two apart. -/
theorem same_samples (f k : Int) {r : Int} (h : 0 < r) : alias (f + k * r) r = alias f r := by
  have h2 : (2 * r : Int) ≠ 0 := by omega
  have e : 2 * (f + k * r) + r = 2 * f + r + k * (2 * r) := by
    rw [Int.mul_add, Int.mul_left_comm 2 k r]; omega
  unfold alias
  rw [e, Int.add_mul_ediv_right _ _ h2, Int.add_mul]
  omega

/-- A tone already in the band stays where it is. -/
theorem stays (f : Int) {r : Int} (_ : 0 < r) (lo : -r ≤ 2 * f) (hi : 2 * f < r) : alias f r = f := by
  have z : (2 * f + r) / (2 * r) = 0 := Int.ediv_eq_zero_of_lt (by omega) (by omega)
  unfold alias
  rw [z, Int.zero_mul, Int.sub_zero]

end Waveglass.Alias
