/-! What the gate lets through: `passes` of native/server/gate.rs. -/
namespace Waveglass.Door

def strip (pre s : List Char) : Option (List Char) :=
  if s.take pre.length = pre then some (s.drop pre.length) else none

theorem strip_some {pre s r : List Char} (h : strip pre s = some r) : s = pre ++ r := by
  unfold strip at h
  split at h
  · rename_i e
    simp only [Option.some.injEq] at h
    rw [← h]
    conv => lhs; rw [← List.take_append_drop pre.length s, e]
  · simp at h

/-- What a radio's id is made of. -/
def named (c : Char) : Bool := ('a' ≤ c ∧ c ≤ 'z') ∨ ('0' ≤ c ∧ c ≤ '9') ∨ c = '-'

/-- The radio a call is for: the id between the two parts of its path. -/
def call (path : List Char) : Option (List Char) := do
  let rest ← strip "/radios/".toList path
  let back ← strip "/call".toList.reverse rest.reverse
  let id := back.reverse
  if 1 ≤ id.length ∧ id.length ≤ 32 ∧ id.head? ≠ some '-' ∧ id.all named then some id else none

/-- A call that passes is for one radio and names nothing else at home. -/
theorem call_names_a_radio {path id : List Char} (h : call path = some id) :
    path = "/radios/".toList ++ id ++ "/call".toList ∧ 1 ≤ id.length ∧ id.length ≤ 32 ∧
      ∀ c ∈ id, named c = true := by
  simp only [call, bind, Option.bind] at h
  split at h
  · simp at h
  · rename_i rest hr
    dsimp only at h
    split at h
    · simp at h
    · rename_i back hb
      dsimp only at h
      split at h
      · rename_i ok
        simp only [Option.some.injEq] at h
        subst h
        refine ⟨?_, ok.1, ok.2.1, List.all_eq_true.mp ok.2.2.2⟩
        have e : rest = back.reverse ++ "/call".toList := by
          have := congrArg List.reverse (strip_some hb)
          simpa using this
        rw [strip_some hr, e, List.append_assoc]
      · simp at h

/-- So it leads to no other path: its id has no separator, no dot, no query and no escape. -/
theorem call_stays_in_place {path id : List Char} (h : call path = some id) :
    '/' ∉ id ∧ '.' ∉ id ∧ '?' ∉ id ∧ '%' ∉ id ∧ '#' ∉ id := by
  have all := (call_names_a_radio h).2.2.2
  refine ⟨?_, ?_, ?_, ?_, ?_⟩ <;> intro m <;> exact absurd (all _ m) (by decide)

end Waveglass.Door
