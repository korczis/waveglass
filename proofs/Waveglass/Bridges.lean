/-! When the page asks a radio anew: `refresh` of src/bridges.js. A radio is a number; `none` before the
first answer, and 0 for one that does not answer. -/
namespace Waveglass.Bridges

/-- Is the page to ask again, when the radio shown was `was` and is `now`? -/
def again (was : Option Nat) (now : Nat) : Bool := match was with
  | none => false
  | some w => now != 0 && now != w

/-- Each reading of the list, and whether the page asked. -/
def readings (was : Option Nat) : List Nat → List Bool
  | [] => []
  | now :: rest => again was now :: readings (some now) rest

/-- A radio that stays the same is never asked anew, however often the list is read. -/
theorem steady (r n : Nat) : readings (some r) (List.replicate n r) = List.replicate n false := by
  induction n with
  | zero => rfl
  | succ n ih => simp [List.replicate_succ, readings, again, ih]

/-- One that went away is asked once when it is back, and not while it is away. -/
theorem back_once (r a b : Nat) (h : r ≠ 0) :
    readings (some r) (List.replicate (a + 1) 0 ++ List.replicate (b + 1) r)
      = List.replicate (a + 1) false ++ true :: List.replicate b false := by
  have away : ∀ a, readings (some 0) (List.replicate a 0 ++ List.replicate (b + 1) r)
      = List.replicate a false ++ true :: List.replicate b false := by
    intro a
    induction a with
    | zero => simp [List.replicate_succ, readings, again, h, steady]
    | succ a ih => simp only [List.replicate_succ, List.cons_append, readings] at ih ⊢; rw [ih]; simp [again]
  have := away a
  simp only [List.replicate_succ, List.cons_append, readings] at this ⊢
  rw [this]; simp [again]

/-- The first answer never asks: the page has just asked itself. -/
theorem first_is_quiet (now : Nat) : again none now = false := rfl

-- what the page's own code is held to as well (test/guards.mjs)
#guard readings none [1, 1, 1] = [false, false, false]
#guard readings none [1, 0, 0, 1, 1] = [false, false, false, true, false]
#guard readings none [0, 1] = [false, true]
#guard readings none [1, 2, 2, 1] = [false, true, false, true]
#guard readings none [0, 0] = [false, false]

end Waveglass.Bridges
