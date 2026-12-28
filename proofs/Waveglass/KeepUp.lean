/-! What a page takes of a stream it cannot draw as fast as it comes: `owes`, `rest`, `stands` and `held`
of src/keep-up.js, in ms. An item is a look (`true`: it says how the radio is tuned) or only to draw. -/
namespace Waveglass.KeepUp

/-- What the page owes the browser after a turn of `took` when a frame comes each `gap`; below zero it has
time in hand. -/
def owes (owed : Int) (took gap : Nat) : Int := max (-100) (min 100 (owed + took - gap))

/-- The pause after a turn. -/
def rest (owed : Int) : Int := max 1 owed

/-- What is still owed after so many turns, each paid by the pause after it. -/
def after (gap : Nat) (turns : List Nat) (owed : Int) : Int :=
  turns.foldl (fun o took => min 0 (owes o took gap)) owed

/-- The pause after any turn is a tenth of a second at most, and never none: a click finds a moment. -/
theorem rest_bounded (owed : Int) (took gap : Nat) :
    1 ≤ rest (owes owed took gap) ∧ rest (owes owed took gap) ≤ 100 := by
  unfold rest owes
  omega

/-- A page that owes nothing and whose turn fits between two frames owes nothing after it, so it only lets
the browser in and is free for the next frame. -/
theorem fits_owes_nothing (owed : Int) (took gap : Nat) (h : owed ≤ 0) (f : took ≤ gap) :
    owes owed took gap ≤ 0 ∧ rest (owes owed took gap) = 1 := by
  unfold rest owes
  omega

/-- What a turn is longer than a frame takes to come is all that is added to the pause: between a page that
is just quick enough and one that is not, nothing jumps. -/
theorem owes_only_the_excess (owed : Int) (took gap : Nat) (h : owed ≤ 0) :
    rest (owes owed took gap) ≤ max 1 ((took : Int) - gap) := by
  unfold rest owes
  omega

/-- Of two that wait, the one taken: the look and the number of each. -/
def stands (waiting : Option (Bool × Nat)) (item : Bool × Nat) : Bool × Nat :=
  match waiting with
  | some w => if w.1 && !item.1 then w else item
  | none => item

/-- What stands for a whole list of items. -/
def last (w : Option (Bool × Nat)) (came : List (Bool × Nat)) : Option (Bool × Nat) :=
  came.foldl (fun w i => some (stands w i)) w

/-- What waits once `item` came: two in their order, or the one that stands for three. -/
def held (waiting : List (Bool × Nat)) (item : Bool × Nat) : List (Bool × Nat) :=
  if waiting.length < 2 then waiting ++ [item] else (last none (waiting ++ [item])).toList

/-- However much comes, no more than two wait: a page is late by them and its turn, not by the stream. -/
theorem held_bounded (came waiting : List (Bool × Nat)) (h : waiting.length ≤ 2) :
    (came.foldl held waiting).length ≤ 2 := by
  induction came generalizing waiting with
  | nil => exact h
  | cons i more ih =>
    refine ih _ ?_
    unfold held
    split
    · simp only [List.length_append, List.length_singleton]; omega
    · cases last none (waiting ++ [i]) <;> simp

/-- A look that waits is not lost to what is only to draw, however much of that comes after it. -/
theorem look_stays (n : Nat) (after : List (Bool × Nat)) (h : ∀ i ∈ after, i.1 = false) :
    last (some (true, n)) after = some (true, n) := by
  induction after with
  | nil => rfl
  | cons i rest ih =>
    have hi := h i List.mem_cons_self
    have : stands (some (true, n)) i = (true, n) := by simp [stands, hi]
    simp only [last, List.foldl_cons, this]
    exact ih (fun j hj => h j (List.mem_cons_of_mem _ hj))

/-- Whatever came before and after, the last look of all is the one that stands for them. -/
theorem last_look_stands (w : Option (Bool × Nat)) (before after : List (Bool × Nat)) (n : Nat)
    (h : ∀ i ∈ after, i.1 = false) : last w (before ++ (true, n) :: after) = some (true, n) := by
  have : last w (before ++ (true, n) :: after)
      = last (some (stands (last w before) (true, n))) after := by
    simp [last, List.foldl_append]
  rw [this]
  have s : stands (last w before) (true, n) = (true, n) := by
    unfold stands
    split <;> simp
  rw [s]
  exact look_stays n after h

/-- The last look of a list, with what came after it. -/
def Newest (n : Nat) (l : List (Bool × Nat)) : Prop :=
  ∃ before after, l = before ++ (true, n) :: after ∧ ∀ i ∈ after, i.1 = false

/-- A look waits from the moment it comes. -/
theorem look_waits (n : Nat) (waiting : List (Bool × Nat)) : Newest n (held waiting (true, n)) := by
  unfold held
  split
  · exact ⟨waiting, [], rfl, by simp⟩
  · rw [last_look_stands none waiting [] n (by simp)]
    exact ⟨[], [], rfl, by simp⟩

/-- So the newest look of all that wait is among them until its turn, however far a page had fallen behind:
within two turns the page says how the radio is tuned now. -/
theorem newest_look_waits (n : Nat) (came waiting : List (Bool × Nat)) (w : Newest n waiting)
    (h : ∀ i ∈ came, i.1 = false) : Newest n (came.foldl held waiting) := by
  induction came generalizing waiting with
  | nil => exact w
  | cons i more ih =>
    refine ih _ ?_ (fun j hj => h j (List.mem_cons_of_mem _ hj))
    obtain ⟨before, after, e, d⟩ := w
    have hi := h i List.mem_cons_self
    have d' : ∀ j ∈ after ++ [i], j.1 = false := by
      intro j hj
      rcases List.mem_append.mp hj with hj | hj
      · exact d j hj
      · rw [List.mem_singleton.mp hj]; exact hi
    unfold held
    split
    · exact ⟨before, after ++ [i], by simp [e], d'⟩
    · have : last none (waiting ++ [i]) = some (true, n) := by
        rw [e, List.append_assoc, List.cons_append]
        exact last_look_stands none before (after ++ [i]) n d'
      rw [this]
      exact ⟨[], [], rfl, by simp⟩

end Waveglass.KeepUp
