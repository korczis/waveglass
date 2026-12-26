/- The radio selector indexes only available rows. The panel itself has index -1. -/
namespace Waveglass.Selector

inductive Key | home | last | down | up | other

def destination (key : Key) (i n : Int) : Int :=
  if n = 0 then -1 else
    match key with
    | .home => 0
    | .last => n - 1
    | .down => if i + 1 = n then 0 else i + 1
    | .up => if i ≤ 0 then n - 1 else i - 1
    | .other => -1

theorem empty (key : Key) (i : Int) : destination key i 0 = -1 := by
  simp [destination]

theorem in_range (key : Key) (i n : Int) (lo : -1 ≤ i) (hi : i < n) :
    destination key i n = -1 ∨ (0 ≤ destination key i n ∧ destination key i n < n) := by
  cases key <;> simp only [destination] <;> (repeat' split) <;> omega

theorem round_trip (i n : Int) (lo : 0 ≤ i) (hi : i < n) :
    destination .up (destination .down i n) n = i := by
  simp only [destination]
  repeat' split
  all_goals omega

end Waveglass.Selector
