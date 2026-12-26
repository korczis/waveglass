/-! The spectrum in fewer points: `levels` of native/server/mcp.rs, each the highest of its share. -/
namespace Waveglass.Spectrum

/-- Where the share of point `i` begins, of `n` bins in `p` points. -/
def start (n p i : Nat) : Nat := i * n / p

/-- Every bin is in the share of some point, so no peak is lost. -/
theorem no_bin_is_lost (n p j : Nat) (hp : 0 < p) (hj : j < n) :
    ∃ i, i < p ∧ start n p i ≤ j ∧ j < start n p (i + 1) := by
  have hn : 0 < n := by omega
  have pos : 0 < (j + 1) * p := Nat.mul_pos (by omega) hp
  have fits : (j + 1) * p ≤ n * p := Nat.mul_le_mul_right p hj
  let i := ((j + 1) * p - 1) / n
  have lo : i * n ≤ (j + 1) * p - 1 := Nat.div_mul_le_self _ _
  have hi : (j + 1) * p - 1 < (i + 1) * n := by
    have e : (i + 1) * n = i * n + n := Nat.succ_mul i n
    rw [e]; exact Nat.lt_div_mul_add hn
  refine ⟨i, ?_, ?_, ?_⟩
  · rw [Nat.div_lt_iff_lt_mul hn, Nat.mul_comm p n]; omega
  · unfold start
    have : i * n / p < j + 1 := by rw [Nat.div_lt_iff_lt_mul hp]; omega
    omega
  · unfold start
    have : j + 1 ≤ (i + 1) * n / p := by rw [Nat.le_div_iff_mul_le hp]; omega
    omega

end Waveglass.Spectrum
