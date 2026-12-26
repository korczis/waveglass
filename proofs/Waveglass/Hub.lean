/-! One reader's queue: `Seat::put` and `Reader::next` of native/server/hub.rs. -/
namespace Waveglass.Hub

structure Queue (α : Type) where
  items : List α
  missed : Nat

def put (most : Nat) (q : Queue α) (x : α) : Queue α :=
  if q.items.length ≥ most then ⟨q.items.tail ++ [x], q.missed + 1⟩ else ⟨q.items ++ [x], q.missed⟩

/-- What waits for a reader never passes the bound, however slow it is. -/
theorem put_bounded (most : Nat) (h : 1 ≤ most) (q : Queue α) (x : α) (hq : q.items.length ≤ most) :
    (put most q x).items.length ≤ most := by
  unfold put; split <;> simp <;> omega

/-- And so for all that is ever put. -/
theorem all_bounded (most : Nat) (h : 1 ≤ most) (xs : List α) (q : Queue α)
    (hq : q.items.length ≤ most) : (xs.foldl (put most) q).items.length ≤ most := by
  induction xs generalizing q with
  | nil => exact hq
  | cons x rest ih => exact ih _ (put_bounded most h q x hq)

/-- Every item is either waiting or told as missed: none is lost in silence. -/
theorem none_lost_untold (most : Nat) (h : 1 ≤ most) (xs : List α) (q : Queue α) :
    (xs.foldl (put most) q).missed + (xs.foldl (put most) q).items.length
      = q.missed + q.items.length + xs.length := by
  induction xs generalizing q with
  | nil => rfl
  | cons x rest ih =>
    simp only [List.foldl_cons, ih, List.length_cons]
    unfold put
    split <;> simp <;> omega

/-- What waits is the newest that came, in its order. -/
theorem newest_in_order (most : Nat) (xs : List α) (q : Queue α) :
    (xs.foldl (put most) q).items <:+ q.items ++ xs := by
  induction xs generalizing q with
  | nil => simp
  | cons x rest ih =>
    refine (ih (put most q x)).trans ?_
    unfold put
    split
    · have : q.items.tail <:+ q.items := List.tail_suffix _
      obtain ⟨t, ht⟩ := this
      exact ⟨t, by rw [← List.append_assoc, ← List.append_assoc, ht]; simp⟩
    · simp

end Waveglass.Hub
