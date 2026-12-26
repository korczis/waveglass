/-! What a room of the gate keeps of one side, and what the other hears: `Side` of native/server/rooms.rs. -/
namespace Waveglass.Rooms

/-- The items kept, the oldest first, and the number of the newest. -/
structure Side (α : Type) where
  items : List α
  last : Nat

/-- One more item; past `kept` the oldest goes. -/
def say {α : Type} (kept : Nat) (s : Side α) (item : α) : Side α :=
  let all := s.items ++ [item]
  { items := all.drop (all.length - kept), last := s.last + 1 }

/-- What came after item `n`, of what is kept; a number past the newest starts anew. -/
def after {α : Type} (s : Side α) (n : Nat) : List α :=
  let new := if n > s.last then s.last else s.last - n
  s.items.drop (s.items.length - new)

/-- However much is said, no more than `kept` stay. -/
theorem say_bounded {α : Type} (kept : Nat) (s : Side α) (item : α) :
    (say kept s item).items.length ≤ kept := by
  simp only [say, List.length_drop]; omega

/-- Who has heard all hears nothing twice. -/
theorem nothing_twice {α : Type} (s : Side α) : after s s.last = [] := by
  simp [after]

/-- Who had heard all before an item hears that item, and it alone. -/
theorem the_new_one {α : Type} {kept : Nat} (s : Side α) (item : α) (k : 0 < kept) :
    after (say kept s item) s.last = [item] := by
  have a : ¬ s.last > s.last + 1 := by omega
  have b : s.last + 1 - s.last = 1 := by omega
  simp only [after, say, a, ite_false, b, List.length_drop, List.length_append,
    List.length_singleton, List.drop_drop]
  have c : s.items.length + 1 - kept + (s.items.length + 1 - (s.items.length + 1 - kept) - 1)
      = s.items.length := by omega
  rw [c]; simp

/-- Never more is heard than was said since. -/
theorem no_more_than_said {α : Type} (s : Side α) (n : Nat) (h : n ≤ s.last) :
    (after s n).length ≤ s.last - n := by
  have a : ¬ n > s.last := by omega
  simp only [after, a, ite_false, List.length_drop]; omega

end Waveglass.Rooms
