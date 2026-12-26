/-! The last samples within a bound: `put` and `last` of native/core/ring.rs. A list holds the sizes of
the blocks, the newest first. -/
namespace Waveglass.Ring

/-- What stays: from the newest on, while it fits. -/
def keep (room : Nat) : List Nat → List Nat
  | [] => []
  | x :: rest => if x ≤ room then x :: keep (room - x) rest else []

/-- How much of each block a cut of the last `n` takes. -/
def cut (n : Nat) : List Nat → List Nat
  | [] => []
  | x :: rest => if min n x = 0 then [] else min n x :: cut (n - min n x) rest

/-- Never more than the room holds. -/
theorem bounded (room : Nat) (q : List Nat) : (keep room q).sum ≤ room := by
  induction q generalizing room with
  | nil => simp [keep]
  | cons x rest ih =>
    unfold keep; split
    · have := ih (room - x); simp only [List.sum_cons]; omega
    · simp

/-- What stays is the newest, in order and with nothing left out between. -/
theorem newest (room : Nat) (q : List Nat) : keep room q <+: q := by
  induction q generalizing room with
  | nil => simp [keep]
  | cons x rest ih =>
    unfold keep; split
    · exact List.cons_prefix_cons.mpr ⟨rfl, ih _⟩
    · exact List.nil_prefix

/-- Nothing goes while there is room. -/
theorem whole (room : Nat) (q : List Nat) (h : q.sum ≤ room) : keep room q = q := by
  induction q generalizing room with
  | nil => rfl
  | cons x rest ih =>
    simp only [List.sum_cons] at h
    have hx : x ≤ room := by omega
    simp only [keep, hx, ite_true, ih (room - x) (by omega)]

/-- What went once does not come back into the count: a block at a time ends where all at once does. -/
theorem again (room x : Nat) (q : List Nat) : keep room (x :: keep room q) = keep room (x :: q) := by
  have shrink : ∀ (q : List Nat) (a b : Nat), a ≤ b → keep a (keep b q) = keep a q := by
    intro q
    induction q with
    | nil => intros; rfl
    | cons y rest ih =>
      intro a b hab
      by_cases hb : y ≤ b
      · by_cases ha : y ≤ a
        · simp only [keep, hb, ha, ite_true, ih (a - y) (b - y) (by omega)]
        · simp only [keep, hb, ha, ite_true, ite_false]
      · have ha : ¬ y ≤ a := by omega
        simp only [keep, hb, ha, ite_false]
  by_cases hx : x ≤ room
  · simp only [keep, hx, ite_true, shrink q (room - x) room (by omega)]
  · simp only [keep, hx, ite_false]

/-- A cut is as long as asked for, or all there is. No block is empty (`put` refuses one). -/
theorem exact (n : Nat) (q : List Nat) (h : ∀ x ∈ q, 0 < x) : (cut n q).sum = min n q.sum := by
  induction q generalizing n with
  | nil => simp [cut]
  | cons x rest ih =>
    have hx := h x (List.mem_cons_self ..)
    have hr := ih (n - min n x) (fun y hy => h y (List.mem_cons_of_mem _ hy))
    unfold cut; split
    · simp only [List.sum_nil, List.sum_cons]; omega
    · simp only [List.sum_cons, hr]; omega

end Waveglass.Ring
