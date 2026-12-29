/-! The channel nearest to a signal and the scale of the level axis: `snap` and `scale` of
src/stations.js. Levels are whole tenths of a decibel here. -/
namespace Waveglass.Stations

/-- `Math.round(hz / step) * step`. -/
def snap (hz step : Int) : Int := (2 * hz + step) / (2 * step) * step

/-- A signal goes to the nearest channel: never more than half a step away. -/
theorem nearest (hz step : Int) (h : 0 < step) : 2 * (snap hz step - hz) ≤ step ∧ 2 * (hz - snap hz step) < step := by
  unfold snap
  have a := Int.ediv_mul_le (2 * hz + step) (show 2 * step ≠ 0 by omega)
  have b := Int.lt_ediv_add_one_mul_self (2 * hz + step) (show 0 < 2 * step by omega)
  rw [Int.mul_left_comm] at a
  rw [Int.add_mul, Int.mul_left_comm] at b
  omega

/-- A channel stays where it is, so a frequency is put on its step once and for all. -/
theorem channel_stays (k step : Int) (h : 0 < step) : snap (k * step) step = k * step := by
  unfold snap
  rw [show 2 * (k * step) + step = step + 2 * step * k by rw [Int.mul_assoc, Int.mul_comm step k]; omega,
    Int.add_mul_ediv_left _ _ (by omega), Int.ediv_eq_zero_of_lt (by omega) (by omega), Int.zero_add]

theorem snapped_once (hz step : Int) (h : 0 < step) : snap (snap hz step) step = snap hz step :=
  channel_stays _ _ h

def want (floor top : Int) : Int × Int := ((floor - 80) / 100 * 100, -(-(max top (floor + 300) + 40) / 100) * 100)

/-- The lowest and the highest level of the axis for a frame, after `was`. -/
def scale (was : Option (Int × Int)) (floor top : Int) : Int × Int :=
  let w := want floor top
  match was with
  | none => w
  | some s => (if floor - 30 < s.1 ∨ w.1 - s.1 > 100 then w.1 else s.1, if top + 10 > s.2 ∨ s.2 - w.2 > 100 then w.2 else s.2)

/-- The noise and the strongest signal are both on the axis, with room to spare. -/
theorem all_on_it (was : Option (Int × Int)) (floor top : Int) :
    (scale was floor top).1 ≤ floor - 30 ∧ top + 10 ≤ (scale was floor top).2 := by
  unfold scale want
  cases was with
  | none => simp only; omega
  | some s => simp only; constructor <;> split <;> omega

/-- It ends on whole tens, once it began on them. -/
theorem whole_tens (was : Option (Int × Int)) (floor top : Int) (h : ∀ s ∈ was, s.1 % 100 = 0 ∧ s.2 % 100 = 0) :
    (scale was floor top).1 % 100 = 0 ∧ (scale was floor top).2 % 100 = 0 := by
  unfold scale want
  cases was with
  | none => simp only; omega
  | some s => have := h s rfl; simp only; constructor <;> split <;> omega

/-- The same air leaves it where it is: it moves once and then stands. -/
theorem stands (was : Option (Int × Int)) (floor top : Int) :
    scale (some (scale was floor top)) floor top = scale was floor top := by
  unfold scale want
  cases was with
  | none => simp only; apply Prod.ext <;> simp only <;> split <;> omega
  | some s => simp only; apply Prod.ext <;> simp only <;> split <;> (try split) <;> omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard snap 99082031 100000 = 99100000
#guard snap 99150000 100000 = 99200000
#guard snap 99149999 100000 = 99100000
#guard snap 446009375 6250 = 446012500
#guard snap 446012500 12500 = 446012500
#guard snap 121518749 25000 = 121525000
#guard snap 0 100000 = 0
#guard scale none (-660) (-220) = (-800, -100)
#guard scale (some (-800, -100)) (-670) (-200) = (-800, -100)
#guard scale (some (-800, -100)) (-900) (-50) = (-1000, 0)
#guard scale (some (-1000, 0)) (-660) (-400) = (-800, -300)
#guard scale (some (-800, -300)) (-640) (-311) = (-800, -300)
#guard scale (some (-800, -300)) (-640) (-309) = (-800, -200)
#guard scale none (-1200) (-1195) = (-1300, -800)
#guard scale (some (-800, 0)) (-769) 5 = (-800, 100)

end Waveglass.Stations
