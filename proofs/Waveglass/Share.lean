/-! Who may press a button of a device that is shared: `may` and `stop` of src/flipper/share.js. A guest's
page is not trusted, so all that counts is here, at the owner's side. -/
namespace Waveglass.Share

/-- The owner's word: for one guest, until a moment. -/
structure Word where
  guest : Nat
  till : Nat

/-- What the owner's page keeps: the word, if one stands, and when a button was last pressed. -/
structure Host where
  word : Option Word
  last : Nat

/-- What can happen. Times are in ms. -/
inductive Event
  | allow (guest till : Nat)
  | stop
  | press (guest at_ : Nat)

/-- A press passes for the guest of the word, before its end, and no sooner than `gap` after the last. -/
def may (gap : Nat) (h : Host) (guest at_ : Nat) : Bool :=
  match h.word with
  | none => false
  | some w => decide (w.guest = guest) && decide (at_ < w.till) && decide (h.last + gap ≤ at_)

/-- The next state, and the button that was pressed: by whom and when. -/
def step (gap : Nat) (h : Host) : Event → Host × Option (Nat × Nat)
  | .allow g t => ({ h with word := some ⟨g, t⟩ }, none)
  | .stop => ({ h with word := none }, none)
  | .press g t => if may gap h g t then ({ h with last := t }, some (g, t)) else (h, none)

/-- A button is pressed only by the guest the owner named, and before the word's end. -/
theorem pressed_was_allowed {gap : Nat} {h : Host} {e : Event} {g t : Nat}
    (p : (step gap h e).2 = some (g, t)) : ∃ w, h.word = some w ∧ w.guest = g ∧ t < w.till := by
  cases e with
  | allow => simp [step] at p
  | stop => simp [step] at p
  | press g' t' =>
    simp only [step] at p
    split at p
    · rename_i m
      simp only [Option.some.injEq, Prod.mk.injEq] at p
      obtain ⟨rfl, rfl⟩ := p
      unfold may at m
      split at m
      · simp at m
      · rename_i w hw
        simp only [Bool.and_eq_true, decide_eq_true_eq] at m
        exact ⟨w, hw, m.1.1, m.1.2⟩
    · simp at p

/-- No guest gives itself the word: a press leaves it as it was. -/
theorem press_keeps_word (gap : Nat) (h : Host) (g t : Nat) :
    (step gap h (.press g t)).1.word = h.word := by
  simp only [step]; split <;> rfl

/-- All that is pressed in a run of events, one after another. -/
def pressed (gap : Nat) (h : Host) : List Event → List (Nat × Nat)
  | [] => []
  | e :: es => (step gap h e).2.toList ++ pressed gap (step gap h e).1 es

/-- Once the owner has said stop, whatever the guests send presses nothing. -/
theorem nothing_after_stop (gap : Nat) (h : Host) (sent : List (Nat × Nat)) :
    pressed gap (step gap h .stop).1 (sent.map fun p => .press p.1 p.2) = [] := by
  have none_pressed : ∀ (h : Host), h.word = none →
      pressed gap h (sent.map fun p => .press p.1 p.2) = [] := by
    intro h hw
    induction sent with
    | nil => rfl
    | cons p ps ih => simp [pressed, step, may, hw, ih]
  exact none_pressed _ rfl

/-- Two buttons are never closer than `gap`. -/
theorem buttons_apart {gap : Nat} {h : Host} {g t g' t' : Nat}
    (first : (step gap h (.press g t)).2 = some (g, t))
    (next : (step gap (step gap h (.press g t)).1 (.press g' t')).2 = some (g', t')) : t + gap ≤ t' := by
  have m : may gap h g t = true := by
    simp only [step] at first; split at first
    · assumption
    · simp at first
  simp only [step, m, ite_true] at next
  split at next
  · rename_i m'
    unfold may at m'
    split at m'
    · simp at m'
    · simp only [Bool.and_eq_true, decide_eq_true_eq] at m'
      exact m'.2
  · simp at next

end Waveglass.Share
