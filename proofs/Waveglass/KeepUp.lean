/-! What a page takes of a stream it cannot draw as fast as it comes: `rest` and `stands` of
src/keep-up.js, in ms. An item is a look (`true`: it says how the radio is tuned) or only to draw. -/
namespace Waveglass.KeepUp

/-- The pause after a turn. -/
def rest (took : Nat) : Nat := min took 100

/-- Which of two that wait is taken: the look and the number of each. -/
def stands (waiting : Option (Bool × Nat)) (item : Bool × Nat) : Bool × Nat :=
  match waiting with
  | some w => if w.1 && !item.1 then w else item
  | none => item

/-- What waits after a list of items came. -/
def held (w : Option (Bool × Nat)) (came : List (Bool × Nat)) : Option (Bool × Nat) :=
  came.foldl (fun w i => some (stands w i)) w

/-- The pause is no longer than the turn before it, and a tenth of a second at most. -/
theorem rest_bounded (took : Nat) : rest took ≤ took ∧ rest took ≤ 100 := by
  unfold rest
  omega

/-- A look that waits is not lost to what is only to draw, however much of that comes after it. -/
theorem look_stays (n : Nat) (after : List (Bool × Nat)) (h : ∀ i ∈ after, i.1 = false) :
    held (some (true, n)) after = some (true, n) := by
  induction after with
  | nil => rfl
  | cons i rest ih =>
    have hi := h i List.mem_cons_self
    have : stands (some (true, n)) i = (true, n) := by simp [stands, hi]
    simp only [held, List.foldl_cons, this]
    exact ih (fun j hj => h j (List.mem_cons_of_mem _ hj))

/-- So whatever came before and after, the last look of all is the one that is taken: however far a page
had fallen behind, its next turn says how the radio is tuned now. -/
theorem last_look_is_taken (w : Option (Bool × Nat)) (before after : List (Bool × Nat)) (n : Nat)
    (h : ∀ i ∈ after, i.1 = false) : held w (before ++ (true, n) :: after) = some (true, n) := by
  have : held w (before ++ (true, n) :: after)
      = held (some (stands (held w before) (true, n))) after := by
    simp [held, List.foldl_append]
  rw [this]
  have s : stands (held w before) (true, n) = (true, n) := by
    unfold stands
    split <;> simp
  rw [s]
  exact look_stays n after h

end Waveglass.KeepUp
