/-! A setting's value: `snap` of src/gear/params.js, in the setting's own whole units. -/
namespace Waveglass.Params

/-- The nearest value at or under `max`, counted in steps from `min`; `v` is how far over `min`. -/
def steps (width step v : Nat) : Nat := min (width / step) ((min width v + step / 2) / step)
/-- What the control holds for `v`. -/
def snap (lo width step v : Int) : Int :=
  lo + (steps width.toNat step.toNat (v - lo).toNat * step.toNat : Nat)

/-- A value stays between the setting's ends. -/
theorem in_range (lo width step v : Int) (hw : 0 ≤ width) :
    lo ≤ snap lo width step v ∧ snap lo width step v ≤ lo + width := by
  have h : steps width.toNat step.toNat (v - lo).toNat * step.toNat ≤ width.toNat :=
    Nat.le_trans (Nat.mul_le_mul_right _ (Nat.min_le_left _ _)) (Nat.div_mul_le_self _ _)
  unfold snap
  omega

/-- It stands on a step. -/
theorem on_step (lo width step v : Int) :
    ∃ k : Nat, snap lo width step v = lo + (k * step.toNat : Nat) := ⟨_, rfl⟩

theorem steps_again (width step k : Nat) (hs : 0 < step) (hk : k ≤ width / step) :
    steps width step (k * step) = k := by
  have fits : k * step ≤ width := Nat.le_trans (Nat.mul_le_mul_right _ hk) (Nat.div_mul_le_self _ _)
  have near : (k * step + step / 2) / step = k := by
    rw [Nat.add_comm, Nat.add_mul_div_right _ _ hs, Nat.div_eq_of_lt (Nat.div_lt_self hs (by omega))]
    omega
  unfold steps
  rw [Nat.min_eq_right fits, near]
  exact Nat.min_eq_right hk

/-- A value the control holds already is left as it is. -/
theorem idempotent (lo width step v : Int) (hs : 0 < step) :
    snap lo width step (snap lo width step v) = snap lo width step v := by
  have hs' : 0 < step.toNat := by omega
  have again := steps_again width.toNat step.toNat (steps width.toNat step.toNat (v - lo).toNat) hs' (Nat.min_le_left _ _)
  have back : (snap lo width step v - lo).toNat = steps width.toNat step.toNat (v - lo).toNat * step.toNat := by
    unfold snap; omega
  show lo + (steps width.toNat step.toNat (snap lo width step v - lo).toNat * step.toNat : Nat) = _
  rw [back, again]
  rfl

end Waveglass.Params
