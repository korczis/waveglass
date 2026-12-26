/-! A record from outside held to its schema: the fields of an object in `check` of
native/server/contract.rs. `inner` is the check of one field's value by its own rule. -/
namespace Waveglass.Contract

variable {Rule Value : Type}

structure Schema (Rule : Type) where
  required : List String
  properties : List (String × Rule)

/-- An object with `additionalProperties: false`, as every record of this product. -/
def check (inner : Rule → Value → Bool) (s : Schema Rule) (record : List (String × Value)) : Bool :=
  s.required.all (fun key => record.any (·.1 == key)) &&
    record.all fun (key, value) =>
      match s.properties.find? (·.1 == key) with
      | some (_, rule) => inner rule value
      | none => false

/-- Nothing passes that the schema does not name, and what passes keeps its own rule. -/
theorem only_what_is_named {inner : Rule → Value → Bool} {s : Schema Rule}
    {record : List (String × Value)} (h : check inner s record = true) :
    ∀ key value, (key, value) ∈ record →
      ∃ rule, (key, rule) ∈ s.properties ∧ inner rule value = true := by
  intro key value m
  simp only [check, Bool.and_eq_true, List.all_eq_true] at h
  have this := h.2 (key, value) m
  dsimp only at this
  split at this
  · rename_i k rule f
    have e : k = key := by simpa using List.find?_some f
    exact ⟨rule, e ▸ List.mem_of_find?_eq_some f, this⟩
  · simp at this

/-- Nothing passes without what the schema requires. -/
theorem all_that_is_required {inner : Rule → Value → Bool} {s : Schema Rule}
    {record : List (String × Value)} (h : check inner s record = true) :
    ∀ key ∈ s.required, ∃ value, (key, value) ∈ record := by
  intro key m
  simp only [check, Bool.and_eq_true, List.all_eq_true] at h
  obtain ⟨⟨k, v⟩, hm, e⟩ := List.any_eq_true.mp (h.1 key m)
  have : k = key := by simpa using e
  exact ⟨v, this ▸ hm⟩

end Waveglass.Contract
