/-! Whose key opens a radio: `who`, `still`, `add` and `revoke` of native/server/guests.rs. -/
namespace Waveglass.Guests

structure Guest where
  name : Nat
  key : Nat
  tune : Bool
  till : Option Nat

/-- Its key opens at `now`: it has no end, or the end is still to come. -/
def good (g : Guest) (now : Nat) : Bool :=
  match g.till with
  | none => true
  | some e => decide (now < e)

/-- The first guest of that key whose time is not over. -/
def who (all : List Guest) (key now : Nat) : Option Guest :=
  all.find? fun g => decide (g.key = key) && good g now

def revoke (all : List Guest) (name : Nat) : List Guest :=
  all.filter fun g => decide (g.name ≠ name)

/-- Who gets in is on the list, holds that very key, and comes before its end. -/
theorem in_only_by_the_list {all : List Guest} {key now : Nat} {g : Guest}
    (h : who all key now = some g) : g ∈ all ∧ g.key = key ∧ good g now = true := by
  have m := List.mem_of_find?_eq_some h
  have p := List.find?_some h
  simp only [Bool.and_eq_true, decide_eq_true_eq] at p
  exact ⟨m, p.1, p.2⟩

/-- After a guest is revoked nobody gets in by that name, whatever the key and the time. -/
theorem revoked_is_out (all : List Guest) (name key now : Nat) {g : Guest}
    (h : who (revoke all name) key now = some g) : g.name ≠ name := by
  have m := (in_only_by_the_list h).1
  simp only [revoke, List.mem_filter, decide_eq_true_eq] at m
  exact m.2

/-- A guest of another name stays on the list. -/
theorem others_stay {all : List Guest} {name : Nat} {g : Guest} (m : g ∈ all) (h : g.name ≠ name) :
    g ∈ revoke all name := by
  simp [revoke, List.mem_filter, m, h]

/-- A key that is over stays over. -/
theorem over_for_good {g : Guest} {now later : Nat} (h : good g now = false) (l : now ≤ later) :
    good g later = false := by
  unfold good at *
  split at h
  · simp at h
  · simp only [decide_eq_false_iff_not] at *; omega

end Waveglass.Guests
