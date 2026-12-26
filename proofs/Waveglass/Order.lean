/-! What keeps a list ordered by strength still: the level that counts in src/order.js. -/
namespace Waveglass.Order

/-- The value that counts: the one before, until the new one is `d` away from it. -/
def hold (d was now : Int) : Int := if d ≤ (now - was).natAbs then now else was

/-- What counts is always nearer than `d` to what is. -/
theorem hold_near (d was now : Int) (hd : 0 < d) : ((hold d was now - now).natAbs : Int) < d := by
  unfold hold; split <;> omega

/-- However long a level wavers within `d` of the one that counts, that one stays. -/
theorem hold_still (d was : Int) (seen : List Int) (h : ∀ x ∈ seen, ((x - was).natAbs : Int) < d) :
    seen.foldl (hold d) was = was := by
  induction seen with
  | nil => rfl
  | cons x rest ih =>
    have hx := h x (List.mem_cons_self ..)
    have e : hold d was x = was := by unfold hold; split <;> omega
    rw [List.foldl_cons, e]
    exact ih fun y hy => h y (List.mem_cons_of_mem _ hy)

/-- Which of two rows stands first: by what counts, and by the frequency where that is the same. -/
def first (a b : Int × Nat) : Prop := a.1 < b.1 ∨ (a.1 = b.1 ∧ a.2 < b.2)

/-- Of two rows on different frequencies exactly one stands first, so their order is never a toss-up. -/
theorem first_decides (a b : Int × Nat) (h : a.2 ≠ b.2) : (first a b ∨ first b a) ∧ ¬ (first a b ∧ first b a) := by
  unfold first; omega

/-- And the order runs in no circle. -/
theorem first_trans (a b c : Int × Nat) (h : first a b) (k : first b c) : first a c := by
  unfold first at *; omega

end Waveglass.Order
