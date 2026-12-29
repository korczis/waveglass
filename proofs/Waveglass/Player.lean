/-! The ring of the player in src/audio.js: `cap` places, of which `n` from `at_` on wait to be played. -/
namespace Waveglass.Player

structure Ring (α : Type) where
  at_ : Nat
  n : Nat
  mem : Nat → α

variable {α : Type}

/-- What waits, the oldest first. -/
def held (cap : Nat) (r : Ring α) : List α := (List.range r.n).map fun i => r.mem ((r.at_ + i) % cap)

/-- The `d` oldest given up. -/
def drop (cap d : Nat) (r : Ring α) : Ring α := { r with at_ := (r.at_ + d) % cap, n := r.n - d }

/-- One written behind the rest, where the oldest gives way in a full ring. -/
def write (cap : Nat) (r : Ring α) (x : α) : Ring α :=
  let r := if r.n = cap then drop cap 1 r else r
  { r with mem := fun p => if p = (r.at_ + r.n) % cap then x else r.mem p, n := r.n + 1 }

theorem apart (cap a i n : Nat) (h : i < n) (k : n < cap) : (a + i) % cap ≠ (a + n) % cap := by
  intro e
  have := Nat.sub_mod_eq_zero_of_mod_eq e.symm
  rw [show a + n - (a + i) = n - i by omega, Nat.mod_eq_of_lt (by omega)] at this
  omega

theorem held_drop (cap d : Nat) (r : Ring α) : held cap (drop cap d r) = (held cap r).drop d := by
  apply List.ext_getElem
  · simp [held, drop]
  · intro i a b
    simp only [held, drop, List.getElem_map, List.getElem_range, List.getElem_drop, Nat.mod_add_mod, Nat.add_assoc]

theorem held_room (cap : Nat) (r : Ring α) (x : α) (h : r.n < cap) : held cap (write cap r x) = held cap r ++ [x] := by
  unfold write
  rw [ite_eq_right (by omega)]
  simp only [held, List.range_succ, List.map_append, List.map_cons, List.map_nil, ite_true]
  congr 1
  apply List.map_congr_left
  intro i m
  rw [ite_eq_right (apart cap r.at_ i r.n (List.mem_range.mp m) h)]

/-- What is written comes last and everything before it keeps its order; only a full ring gives up its oldest. -/
theorem in_order (cap : Nat) (r : Ring α) (x : α) (pos : 0 < cap) (h : r.n ≤ cap) :
    held cap (write cap r x) = (held cap r).drop (if r.n = cap then 1 else 0) ++ [x] := by
  by_cases full : r.n = cap
  · have room := held_room cap (drop cap 1 r) x (by simp only [drop]; omega)
    have same : write cap r x = write cap (drop cap 1 r) x := by
      unfold write
      rw [ite_eq_left full, ite_eq_right (show ¬(drop cap 1 r).n = cap by simp only [drop]; omega)]
    rw [same, room, held_drop, ite_eq_left full]
  · rw [held_room cap r x (by omega), ite_eq_right full, List.drop_zero]

/-- It never holds more than it has places. -/
theorem fits (cap : Nat) (r : Ring α) (x : α) (pos : 0 < cap) (h : r.n ≤ cap) : (write cap r x).n ≤ cap := by
  unfold write; split <;> simp only [drop] <;> omega

/-- What waits is written or played (`play k`): the pieces that were played, and how many were given up. -/
inductive Step
  | write (l : List Nat)
  | play (k : Nat)

def run (cap : Nat) (r : Ring Nat) (lost : Nat) : List Step → List (List Nat) × Nat
  | [] => ([], lost)
  | .write l :: rest =>
    let (r, lost) := l.foldl (fun (r, lost) x => (write cap r x, if r.n = cap then lost + 1 else lost)) (r, lost)
    run cap r lost rest
  | .play k :: rest =>
    let (more, lost) := run cap (drop cap (min k r.n) r) lost rest
    ((held cap r).take k :: more, lost)

/-- `steps`, each a list of numbers to write or how many to play, in a ring of `cap` places. -/
def played (cap : Nat) (steps : List (List Nat × Nat)) : List (List Nat) × Nat :=
  run cap ⟨0, 0, fun _ => 0⟩ 0 (steps.flatMap fun s => [.write s.1, .play s.2])

-- what the page's own code is held to as well (test/guards.mjs)
#guard played 4 [([1, 2, 3], 2), ([4, 5], 2), ([6], 4)] = ([[1, 2], [3, 4], [5, 6]], 0)
#guard played 4 [([1, 2, 3, 4, 5, 6], 4), ([], 1)] = ([[3, 4, 5, 6], []], 2)
#guard played 4 [([1, 2, 3], 1), ([4, 5, 6], 2), ([7, 8, 9], 4)] = ([[1], [3, 4], [6, 7, 8, 9]], 2)
#guard played 8 [([1, 2, 3, 4, 5], 3), ([6, 7, 8, 9, 10], 8)] = ([[1, 2, 3], [4, 5, 6, 7, 8, 9, 10]], 0)

end Waveglass.Player
