/-! The queue of one reader: `push` of native/radio/fan.rs. What is over the room goes from the front,
so a slow reader loses its oldest items and the newest is never lost. -/
namespace Waveglass.Fan

def push {α : Type} (room : Nat) (q : List α) (x : α) : List α :=
  let all := q ++ [x]
  all.drop (all.length - max room 1)

/-- Never more waits than there is room for. -/
theorem bounded {α : Type} (room : Nat) (q : List α) (x : α) : (push room q x).length ≤ max room 1 := by
  simp only [push, List.length_drop]; omega

/-- What came last is there, however full the queue was. -/
theorem newest {α : Type} (room : Nat) (q : List α) (x : α) : (push room q x).getLast? = some x := by
  have h : (q ++ [x]).length - max room 1 ≤ q.length := by simp only [List.length_append, List.length_singleton]; omega
  simp only [push]
  rw [List.drop_append_of_le_length h, List.getLast?_append]
  simp

/-- Nothing is lost while there is room. -/
theorem kept {α : Type} (room : Nat) (q : List α) (x : α) (h : q.length < room) : push room q x = q ++ [x] := by
  have : (q ++ [x]).length - max room 1 = 0 := by simp only [List.length_append, List.length_singleton]; omega
  simp only [push, this, List.drop_zero]

/-- What waits is the end of what came: in order, with no gap inside. -/
theorem in_order {α : Type} (room : Nat) (q : List α) (x : α) : push room q x <:+ q ++ [x] :=
  List.drop_suffix _ _

end Waveglass.Fan
