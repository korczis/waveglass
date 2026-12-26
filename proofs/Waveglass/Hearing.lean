/-! Radios heard on the network, where anyone can announce one: `Table.hear` of
native/server/discovery.rs. A radio is its id and the address it was heard from.
This is the table while the radio is still heard: after `EXPIRE` of silence it is forgotten, and then
another address may announce the id. -/
namespace Waveglass.Hearing

abbrev Heard := Nat × Nat

def hear (most : Nat) (seen : List Heard) (new : Heard) : List Heard :=
  match seen.find? (·.1 == new.1) with
  | some _ => seen -- its own address only renews the time, another's is refused
  | none => if seen.length ≥ most then seen else seen ++ [new]

/-- Whatever others announce, an id stays with the address that announced it first, as long as it is heard. -/
theorem owner_stays (most : Nat) (news : List Heard) (seen : List Heard) (id : Nat) (owner : Heard)
    (h : seen.find? (·.1 == id) = some owner) :
    (news.foldl (hear most) seen).find? (·.1 == id) = some owner := by
  induction news generalizing seen with
  | nil => exact h
  | cons n ns ih =>
    apply ih
    unfold hear
    split
    · exact h
    · split
      · exact h
      · rw [List.find?_append, h]; rfl

/-- However many are announced, no more than `most` are kept. -/
theorem kept_bounded (most : Nat) (news seen : List Heard) (h : seen.length ≤ most) :
    (news.foldl (hear most) seen).length ≤ most := by
  induction news generalizing seen with
  | nil => exact h
  | cons n ns ih =>
    apply ih
    unfold hear
    split
    · exact h
    · split
      · exact h
      · simp only [List.length_append, List.length_cons, List.length_nil]; omega

end Waveglass.Hearing
