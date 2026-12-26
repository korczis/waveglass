/-! The map of aircraft: `near` and `axes` of src/panels/sky.js. Longitudes are in ten thousandths of
a degree, as the decoder gives them. Each list of cases is answered alike by the page's code in
test/panels.test.mjs. -/
namespace Waveglass.Sky

/-- Once around. -/
def turn : Int := 3600000

/-- Longitude `a` as counted from `b` the short way round. -/
def near (a b : Int) : Int := a - turn * ((a - b + turn / 2) / turn)

/-- It is the same place, -/
theorem near_same (a b : Int) : near a b % turn = a % turn := by unfold near turn; omega

/-- half a turn from `b` at most, on whichever side of the date line the two are, -/
theorem near_near (a b : Int) : -(turn / 2) ≤ near a b - b ∧ near a b - b ≤ turn / 2 := by
  unfold near turn; omega

/-- and unchanged where no date line is between them. -/
theorem near_plain (a b : Int) (h : -(turn / 2) ≤ a - b ∧ a - b < turn / 2) : near a b = a := by
  unfold near turn at *; omega

/-- Half of an axis in whole km, when `reach` km fill half of the shorter side `short`. -/
def axis (reach side short : Nat) : Nat := (reach * side + short - 1) / short

/-- Everything within reach is on the map, along either side. -/
theorem axis_holds (reach side short : Nat) (pos : 0 < short) (h : short ≤ side) : reach ≤ axis reach side short := by
  unfold axis
  have := Nat.mul_le_mul_left reach h
  exact (Nat.le_div_iff_mul_le pos).2 (by omega)

/-- And a km is as long both ways: neither axis is a whole km longer than one scale would have it. -/
theorem axis_scale (reach side short : Nat) (pos : 0 < short) :
    reach * side ≤ axis reach side short * short ∧ axis reach side short * short < reach * side + short := by
  unfold axis
  have m := Nat.div_add_mod (reach * side + short - 1) short
  have l := Nat.mod_lt (reach * side + short - 1) pos
  rw [Nat.mul_comm] at m; omega

/-- [a, b, a as counted from b] -/
def nearCases : List (Int × Int × Int) :=
  [(143000, 141000, 143000), (-1799000, 1799000, 1801000), (1799000, -1799000, -1801000),
   (1799000, 1700000, 1799000), (-900000, 1000000, 2700000), (0, 0, 0)]
theorem near_cases : ∀ c ∈ nearCases, near c.1 c.2.1 = c.2.2 := by decide

/-- [reach, width, height, half of each axis]. The shorter side is a power of two: there the page's
division is exact, and elsewhere its rounding may add the one km that `axis_scale` allows. -/
def axesCases : List (Nat × Nat × Nat × Nat × Nat) :=
  [(12, 600, 128, 57, 12), (100, 300, 256, 118, 100), (115, 256, 400, 115, 180), (10, 64, 64, 10, 10)]
theorem axes_cases : ∀ c ∈ axesCases,
    (axis c.1 c.2.1 (min c.2.1 c.2.2.1), axis c.1 c.2.2.1 (min c.2.1 c.2.2.1)) = c.2.2.2 := by decide

end Waveglass.Sky
