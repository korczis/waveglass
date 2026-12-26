/-! What guards the radios: `same` and the import of native/server/front.rs. -/
namespace Waveglass.Front

def gather (all : BitVec 8) : List (BitVec 8) → List (BitVec 8) → BitVec 8
  | x :: a, y :: b => gather (all ||| (x ^^^ y)) a b
  | _, _ => all

/-- The comparison of a key, which looks at every byte whether or not one differed before. -/
def same (a b : List (BitVec 8)) : Bool := a.length = b.length ∧ gather 0 a b = 0

theorem gather_zero (a b : List (BitVec 8)) (h : a.length = b.length) (all : BitVec 8) :
    gather all a b = 0 ↔ all = 0 ∧ a = b := by
  induction a generalizing b all with
  | nil => cases b <;> simp_all [gather]
  | cons x a ih =>
    cases b with
    | nil => simp at h
    | cons y b =>
      simp only [List.length_cons, Nat.add_right_cancel_iff] at h
      have o : (all ||| (x ^^^ y)) = 0 ↔ all = 0 ∧ x = y := by
        have := @BitVec.or_eq_zero_iff 8 all (x ^^^ y)
        have := @BitVec.xor_eq_zero_iff 8 x y
        simp_all
      simp only [gather, ih b h, o, List.cons.injEq, and_assoc]

/-- It lets in the key and nothing else. -/
theorem same_is_equal (a b : List (BitVec 8)) : same a b = true ↔ a = b := by
  unfold same
  simp only [decide_eq_true_eq]
  constructor
  · rintro ⟨h, g⟩; exact ((gather_zero a b h 0).mp g).2
  · rintro rfl; exact ⟨rfl, (gather_zero a a rfl 0).mpr ⟨rfl, rfl⟩⟩

structure Radio where
  id : Nat
  enabled : Bool
  switches : List (Nat × Bool)

/-- An import: a radio not here before starts switched off, and what powers an antenna is left out. -/
def imported (here : Nat → Bool) (powers : Nat → Bool) (r : Radio) : Radio :=
  { r with enabled := r.enabled && here r.id, switches := r.switches.filter fun s => !powers s.1 }

theorem starts_nothing_new (here powers : Nat → Bool) (r : Radio) (h : here r.id = false) :
    (imported here powers r).enabled = false := by simp [imported, h]

theorem powers_nothing (here powers : Nat → Bool) (r : Radio) :
    ∀ s ∈ (imported here powers r).switches, powers s.1 = false := by
  intro s h; simp [imported] at h; exact h.2

end Waveglass.Front
