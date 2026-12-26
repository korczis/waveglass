/-! What has been seen of a piece of spectrum: `Evidence` of native/core/ledger.rs. The counts are
unbounded here; the code's stop at the most 32 bits hold. -/
namespace Waveglass.Evidence

structure Evidence where
  visits : Nat
  hits : Nat
  time : Nat
  last : Int
  top : Int

def merge (a b : Evidence) : Evidence :=
  ⟨a.visits + b.visits, a.hits + b.hits, a.time + b.time, max a.last b.last, max a.top b.top⟩

theorem merge_comm (a b : Evidence) : merge a b = merge b a := by
  simp only [merge, Evidence.mk.injEq]; omega

theorem merge_assoc (a b c : Evidence) : merge (merge a b) c = merge a (merge b c) := by
  simp only [merge, Evidence.mk.injEq]; omega

/-- No visit and no hit is lost. -/
theorem merge_keeps (a b : Evidence) :
    (merge a b).visits = a.visits + b.visits ∧ (merge a b).hits = a.hits + b.hits := ⟨rfl, rfl⟩

inductive Use where
  | unseen
  | tooFewLooks (visits : Nat)
  | quiet (under : Nat)
  | heard (hits visits : Nat)
deriving DecidableEq

def enough : Nat := 30

def usage (visits hits : Nat) : Use :=
  if visits = 0 then .unseen
  else if 0 < hits then .heard hits visits
  else if visits < enough then .tooFewLooks visits
  else .quiet ((3000 + visits - 1) / visits)

/-- Quiet is never said of what was heard, nor under the least number of looks. -/
theorem quiet_needs_looks (v h u : Nat) (q : usage v h = .quiet u) : h = 0 ∧ enough ≤ v := by
  unfold usage at q
  split at q
  · cases q
  split at q
  · cases q
  split at q
  · cases q
  omega

/-- What was heard once stays heard, whatever is added. -/
theorem heard_stays (a b : Evidence) (ha : 0 < a.hits) (hv : 0 < a.visits) :
    usage (merge a b).visits (merge a b).hits = .heard (a.hits + b.hits) (a.visits + b.visits) := by
  unfold usage merge
  simp only
  rw [if_neg' (by omega), if_pos' (by omega)]
where
  if_neg' {c : Prop} [Decidable c] {α} {x y : α} (h : ¬c) : (if c then x else y) = y := by simp [h]
  if_pos' {c : Prop} [Decidable c] {α} {x y : α} (h : c) : (if c then x else y) = x := by simp [h]

/-- The bound is the rule of three, never rounded down: `under` thousandths times the looks is at
least three. -/
theorem bound_is_enough (v : Nat) (h : 0 < v) : 3000 ≤ (3000 + v - 1) / v * v := by
  have := Nat.div_add_mod (3000 + v - 1) v
  have r := Nat.mod_lt (3000 + v - 1) h
  rw [Nat.mul_comm] at this
  omega

end Waveglass.Evidence
