/-! The rail: which pane is open, and whether it is seen: `press` of src/rail.js. -/
namespace Waveglass.Rail

/-- The pane chosen last, and whether the page shows it. -/
abbrev State := Nat × Bool

/-- A press on the button of pane `k`. -/
def press (s : State) (k : Nat) : State := if s.2 && s.1 == k then (k, false) else (k, true)

/-- The button of a pane that is not seen brings it, wherever the page stands. -/
theorem brings_it (s : State) (k : Nat) (h : ¬ (s.2 = true ∧ s.1 = k)) : press s k = (k, true) := by
  unfold press; simp_all

/-- The button of the open pane folds it away, and the next press brings the same one back. -/
theorem folds_and_returns (k : Nat) : press (k, true) k = (k, false) ∧ press (k, false) k = (k, true) := by
  simp [press]

/-- Whatever was pressed, two presses of one button leave its pane chosen, and one of them showed it. -/
theorem shown_in_two (s : State) (k : Nat) : press s k = (k, true) ∨ press (press s k) k = (k, true) := by
  unfold press; split <;> simp

/-- After each press. -/
def presses (s : State) : List Nat → List State
  | [] => []
  | k :: rest => press s k :: presses (press s k) rest

-- what the page's own code is held to as well (test/guards.mjs)
#guard presses (0, true) [1, 1, 1, 0, 0, 2] = [(1, true), (1, false), (1, true), (0, true), (0, false), (2, true)]
#guard presses (0, true) [0, 1, 1, 0] = [(0, false), (1, true), (1, false), (0, true)]
#guard presses (2, false) [2, 2, 0, 1, 1] = [(2, true), (2, false), (0, true), (1, true), (1, false)]

end Waveglass.Rail
