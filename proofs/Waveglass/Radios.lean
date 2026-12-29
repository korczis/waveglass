import Waveglass.Tabs
/-! The panel of radios: which rows it holds and where its keys lead: src/radios.js. -/
namespace Waveglass.Radios

/-- The rows for `items`, given those there are: one that is gone leaves unless it is `keep`, one that
is new goes to the end. -/
def rows (keep : Option Nat) (there items : List Nat) : List Nat :=
  let stay := there.filter fun x => items.contains x || some x == keep
  stay ++ items.filter fun x => !stay.contains x

/-- Every radio has a row, -/
theorem all_shown (keep : Option Nat) (there items : List Nat) (x : Nat) (h : x ∈ items) : x ∈ rows keep there items := by
  unfold rows; simp only [List.mem_append, List.mem_filter]; grind

/-- every row is a radio or the one kept, -/
theorem none_other (keep : Option Nat) (there items : List Nat) (x : Nat) (h : x ∈ rows keep there items) :
    x ∈ items ∨ some x = keep := by
  unfold rows at h; simp only [List.mem_append, List.mem_filter] at h; grind

/-- no radio has two, -/
theorem once (keep : Option Nat) (there items : List Nat) (a : there.Nodup) (b : items.Nodup) : (rows keep there items).Nodup := by
  unfold rows
  refine List.nodup_append.2 ⟨a.filter _, b.filter _, ?_⟩
  intro x hx y hy e
  subst e
  have := (List.mem_filter.1 hy).2
  simp_all

/-- and a refresh with the same radios, in whatever order they come, moves none. -/
theorem none_moves (keep : Option Nat) (there items : List Nat) (h : ∀ x, x ∈ there ↔ x ∈ items) : rows keep there items = there := by
  have stay : (there.filter fun x => items.contains x || some x == keep) = there := List.filter_eq_self.2 (by grind)
  unfold rows; dsimp only; rw [stay, List.filter_eq_nil_iff.2 (by grind), List.append_nil]

/-! Its keys go through the rows that can be pressed; the panel itself has index -1. -/

inductive Key | home | last | down | up | other

/-- The row a key leads to from row `i` of `n`; -1 is none of them. -/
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

/-- The two arrows, as the cases below ask for them. -/
def down (n i : Int) : Int := destination .down i n
def up (n i : Int) : Int := destination .up i n

/-- An arrow always leads to one of them. -/
theorem down_is_one (n i : Int) (h : 0 < n) (lo : -1 ≤ i) (hi : i < n) : 0 ≤ down n i ∧ down n i < n := by
  simp only [down, destination]; repeat' split
  all_goals omega
theorem up_is_one (n i : Int) (h : 0 < n) (hi : i < n) : 0 ≤ up n i ∧ up n i < n := by
  simp only [up, destination]; repeat' split
  all_goals omega

/-- From none, down is the first and up the last. -/
theorem from_none (n : Int) (h : 0 < n) : down n (-1) = 0 ∧ up n (-1) = n - 1 := by
  have z : n ≠ 0 := by omega
  have o : ¬(0 = n) := by omega
  simp [down, up, destination, z, o]

/-- From one of them they are the arrows of the tabs: there and back, and to every one (Tabs.reaches_all). -/
theorem as_tabs (n i : Int) (lo : 0 ≤ i) (hi : i < n) : down n i = Tabs.beside n i 1 ∧ up n i = Tabs.beside n i (-1) := by
  have z : n ≠ 0 := by omega
  simp only [down, up, destination, Tabs.beside, z, ↓reduceIte]
  constructor
  · by_cases e : i + 1 = n
    · rw [ite_eq_left e, show i + 1 + n = n + n by omega, Int.add_emod_right, Int.emod_self]
    · rw [ite_eq_right e, Int.add_emod_right, Int.emod_eq_of_lt (by omega) (by omega)]
  · by_cases e : i ≤ 0
    · rw [ite_eq_left e, Int.emod_eq_of_lt (by omega) (by omega)]; omega
    · rw [ite_eq_right e, Int.add_emod_right, Int.emod_eq_of_lt (by omega) (by omega)]; omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard rows none [] [3, 1, 2] = [3, 1, 2]
#guard rows none [3, 1, 2] [2, 4, 1] = [1, 2, 4]
#guard rows (some 3) [3, 1, 2] [2, 1] = [3, 1, 2]
#guard rows (some 9) [3, 1] [] = []
#guard down 4 (-1) = 0
#guard down 4 0 = 1
#guard down 4 3 = 0
#guard up 4 (-1) = 3
#guard up 4 0 = 3
#guard up 4 2 = 1

end Waveglass.Radios
