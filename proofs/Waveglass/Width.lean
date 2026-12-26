/-! The width of a channel filter on its mode's step: `Mode::width` of native/receiver.rs. -/
namespace Waveglass.Width

def onStep (step width : Nat) : Nat := (width + step / 2) / step * step

/-- It is a whole number of steps. -/
theorem on_step (step width : Nat) : onStep step width % step = 0 := by
  unfold onStep; exact Nat.mul_mod_left _ _

/-- A width on the step already stays what it is. -/
theorem kept (step k : Nat) (h : 0 < step) : onStep step (k * step) = k * step := by
  unfold onStep
  rw [Nat.add_comm, Nat.add_mul_div_right _ _ h, Nat.div_eq_of_lt (by omega), Nat.zero_add]

theorem monotone (step a b : Nat) (h : a ≤ b) : onStep step a ≤ onStep step b := by
  unfold onStep; exact Nat.mul_le_mul_right _ (Nat.div_le_div_right (by omega))

/-- Rounding never leaves the range a receiver builds: its ends are whole steps, as every mode's are. -/
theorem between (step a b width : Nat) (h : 0 < step) (hl : a * step ≤ width)
    (hm : width ≤ b * step) : a * step ≤ onStep step width ∧ onStep step width ≤ b * step := by
  have l := monotone step _ _ hl
  have m := monotone step _ _ hm
  rw [kept step a h] at l
  rw [kept step b h] at m
  exact ⟨l, m⟩

end Waveglass.Width
