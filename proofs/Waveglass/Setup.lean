/-! The id of a radio added in the page: `idOf` of src/setup-model.js, which takes the first of one
more candidates than there are radios. -/
namespace Waveglass.Setup

def pick (ids used : List Nat) : Option Nat := ids.find? fun i => !used.contains i

theorem pigeons (ids used : List Nat) (d : ids.Nodup) (h : ∀ i ∈ ids, i ∈ used) :
    ids.length ≤ used.length := by
  induction ids generalizing used with
  | nil => simp
  | cons i rest ih =>
    have hi := h i (by simp)
    have := ih (used.erase i) (List.nodup_cons.mp d).2 fun j hj =>
      (List.mem_erase_of_ne (fun e : j = i => (List.nodup_cons.mp d).1 (e ▸ hj))).mpr (h j (by simp [hj]))
    rw [List.length_erase_of_mem hi] at this
    have := List.length_pos_of_mem hi
    simp only [List.length_cons]; omega

/-- There is always one that nobody has. -/
theorem always_one (ids used : List Nat) (d : ids.Nodup) (h : used.length < ids.length) :
    (pick ids used).isSome := by
  unfold pick
  rw [List.find?_isSome]
  apply Classical.byContradiction
  intro none
  have : ∀ i ∈ ids, i ∈ used := fun i hi => Classical.byContradiction fun u =>
    none ⟨i, hi, by simpa using u⟩
  have := pigeons ids used d this
  omega

theorem nobody_has_it (ids used : List Nat) (i : Nat) (h : pick ids used = some i) : i ∉ used := by
  have := List.find?_some h
  simpa using this

end Waveglass.Setup
