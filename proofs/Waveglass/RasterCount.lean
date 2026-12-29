/-! How many channels a raster has: `count` of native/rhai/raster.rs. It counts in floating point, with a
millionth of a step let go at the upper edge; here the edges and the step are whole numbers. -/
namespace Waveglass.RasterCount

/-- The channels from `lo` to `hi`, one every `step`, the first on `lo`. -/
def asked (lo hi step : Nat) : Nat := (hi - lo) / step + 1

/-- As many as were asked for, or none where that is more than `most`. -/
def count (lo hi step most : Nat) : Option Nat := if asked lo hi step ≤ most then some (asked lo hi step) else none

/-- The last channel lies in the range, and one more would not. -/
theorem fills (lo hi step : Nat) (s : 0 < step) (h : lo ≤ hi) :
    lo + step * (asked lo hi step - 1) ≤ hi ∧ hi < lo + step * asked lo hi step := by
  unfold asked
  have a := Nat.div_add_mod (hi - lo) step
  have b := Nat.mod_lt (hi - lo) s
  rw [Nat.add_sub_cancel, Nat.mul_add, Nat.mul_one]
  omega

/-- A raster is given whole or refused, never cut short: no answer is another number than was asked for. -/
theorem whole_or_refused (lo hi step most : Nat) :
    count lo hi step most = some (asked lo hi step) ∨ (count lo hi step most = none ∧ most < asked lo hi step) := by
  unfold count
  split
  · exact .inl rfl
  · exact .inr ⟨rfl, by omega⟩

/-- `n` as a number of `w` bits: it stops at the widest one. -/
def cast (w n : Nat) : Nat := min n (2 ^ w - 1)

/-- What was let through is cast as it is. -/
theorem cast_stands (w n most : Nat) (h : n ≤ most) (m : most < 2 ^ w) : cast w n = n := by
  unfold cast; omega

/-- Why the comparison comes before the cast: cast first and made one more, a raster of `2 ^ w` channels
and more comes round to none at all, which no limit refuses. -/
theorem cast_first_wraps (w lo hi step : Nat) (h : 2 ^ w ≤ asked lo hi step) :
    (cast w (asked lo hi step - 1) + 1) % 2 ^ w = 0 := by
  have : 0 < 2 ^ w := Nat.two_pow_pos w
  have : cast w (asked lo hi step - 1) + 1 = 2 ^ w := by unfold cast; omega
  rw [this, Nat.mod_self]

-- what the program is held to as well (native/rhai/tests/raster.rs)
#guard count 44600625 44619375 1250 1024 = some 16
#guard count 1 1 5 1024 = some 1
#guard count 10 20 3 1024 = some 4
#guard count 0 1023 1 1024 = some 1024
#guard count 0 1024 1 1024 = none
#guard count 10000000000 20000000000 1 1024 = none

end Waveglass.RasterCount
