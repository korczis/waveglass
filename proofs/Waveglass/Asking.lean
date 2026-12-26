/-! Whom a forged beacon can make the server ask, and how often: `Proofs.next` of
native/server/gateway.rs. A question is its place and the moment it was asked. -/
namespace Waveglass.Asking

structure State where
  asked : List (Nat × Nat)
  busy : List Nat

structure Times where
  every : Nat
  proof : Nat
  most : Nat

/-- What is still known: an older question is forgotten. -/
def known (t : Times) (now : Nat) (s : State) : List (Nat × Nat) :=
  s.asked.filter fun q => now - q.2 ≤ t.proof ∨ q.1 ∈ s.busy

def due (t : Times) (now : Nat) (s : State) (place : Nat) : Bool :=
  place ∉ s.busy ∧ (known t now s).all fun q => q.1 ≠ place ∨ now - q.2 ≥ t.every

/-- The state after `place` was asked, when it may be. -/
def ask (t : Times) (now : Nat) (s : State) (place : Nat) : State :=
  if s.busy.length < t.most ∧ due t now s place then
    ⟨known t now s ++ [(place, now)], place :: s.busy⟩
  else ⟨known t now s, s.busy⟩

/-- Never more than `most` questions are on their way. -/
theorem questions_bounded (t : Times) (now : Nat) (s : State) (place : Nat)
    (h : s.busy.length ≤ t.most) : (ask t now s place).busy.length ≤ t.most := by
  unfold ask; split
  · rename_i c; simp only [List.length_cons]; omega
  · exact h

/-- Nobody is asked twice within `every`, though what is older than `proof` is forgotten. -/
theorem not_asked_again_soon (t : Times) (h : t.every ≤ t.proof) (now at_ : Nat) (s : State)
    (place : Nat) (was : (place, at_) ∈ s.asked) (d : due t now s place = true) :
    now - at_ ≥ t.every := by
  by_cases old : now - at_ ≤ t.proof
  · simp only [due, decide_eq_true_eq] at d
    have k : (place, at_) ∈ known t now s :=
      List.mem_filter.mpr ⟨was, by simpa using Or.inl (by omega)⟩
    have := List.all_eq_true.mp d.2 _ k
    simpa using this
  · omega

end Waveglass.Asking
