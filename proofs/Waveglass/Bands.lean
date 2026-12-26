/-! The bands against the chosen radio: `edges`, `reach`, `opens` and `heard` of src/band-list.js,
in whole Hz. `lo` to `hi` is what the radio receives, `a` to `b` the band. -/
namespace Waveglass.Bands

inductive Reach | all | part | no
  deriving DecidableEq, Repr

def Reach.said : Reach → String
  | .all => "all" | .part => "part" | .no => "no"

def reach (lo hi a b : Int) : Reach :=
  if b < lo ∨ a > hi then .no else if lo ≤ a ∧ b ≤ hi then .all else .part

def within (lo hi x : Int) : Int := max lo (min hi x)

/-- Where a band opens: at its centre, or at the end of the radio's range nearest to it. -/
def opens (lo hi a b centre : Int) : Option Int :=
  if reach lo hi a b = .no then none else some (within lo hi centre)

/-- The lowest and the highest of the band's frequencies. -/
def edges (first : Int) (rest : List Int) : Int × Int :=
  rest.foldl (fun e x => (min e.1 x, max e.2 x)) (first, first)

/-- "Out of range" is said exactly when the radio receives no frequency of the band. -/
theorem no_iff (lo hi a b : Int) (hr : lo ≤ hi) (hb : a ≤ b) :
    reach lo hi a b = .no ↔ ∀ x, a ≤ x → x ≤ b → ¬(lo ≤ x ∧ x ≤ hi) := by
  constructor
  · intro h x _ _
    unfold reach at h
    split at h
    · omega
    · split at h <;> cases h
  · intro h
    unfold reach
    by_cases hn : b < lo ∨ a > hi
    · simp [hn]
    · exact absurd ⟨by omega, by omega⟩ (h (max lo a) (by omega) (by omega))

/-- Nothing is said against a band exactly when the radio receives all of it. -/
theorem all_iff (lo hi a b : Int) (hb : a ≤ b) :
    reach lo hi a b = .all ↔ ∀ x, a ≤ x → x ≤ b → lo ≤ x ∧ x ≤ hi := by
  constructor
  · intro h x _ _
    unfold reach at h
    split at h
    · cases h
    · split at h
      · omega
      · cases h
  · intro h
    have h1 := h a (by omega) hb
    have h2 := h b hb (by omega)
    unfold reach
    rw [ite_eq_right (by omega), ite_eq_left (by omega)]

/-- A click never asks the radio for a frequency it does not have. -/
theorem opens_in_range (lo hi a b centre f : Int) (hr : lo ≤ hi)
    (h : opens lo hi a b centre = some f) : lo ≤ f ∧ f ≤ hi := by
  unfold opens at h
  split at h
  · cases h
  · cases h
    unfold within
    omega

/-- A centre the radio has is not moved. -/
theorem opens_at_its_centre (lo hi a b centre : Int) (hc : lo ≤ centre ∧ centre ≤ hi)
    (h : reach lo hi a b ≠ .no) : opens lo hi a b centre = some centre := by
  unfold opens within
  rw [ite_eq_right h]
  congr 1
  omega

/-- Every channel and every part of the band lies within the limits the row shows. -/
theorem edges_hold (first : Int) (rest : List Int) :
    ∀ x ∈ first :: rest, (edges first rest).1 ≤ x ∧ x ≤ (edges first rest).2 := by
  suffices h : ∀ (l : List Int) (e : Int × Int),
      (l.foldl (fun e x => (min e.1 x, max e.2 x)) e).1 ≤ e.1 ∧
      e.2 ≤ (l.foldl (fun e x => (min e.1 x, max e.2 x)) e).2 ∧
      ∀ x ∈ l, (l.foldl (fun e x => (min e.1 x, max e.2 x)) e).1 ≤ x ∧
        x ≤ (l.foldl (fun e x => (min e.1 x, max e.2 x)) e).2 by
    have := h rest (first, first)
    intro x hx
    rcases List.mem_cons.mp hx with rfl | hx
    · exact ⟨this.1, this.2.1⟩
    · exact this.2.2 x hx
  intro l
  induction l with
  | nil => intro e; simp
  | cons y l ih =>
    intro e
    have := ih (min e.1 y, max e.2 y)
    simp only [List.foldl_cons]
    refine ⟨by omega, by omega, ?_⟩
    intro x hx
    rcases List.mem_cons.mp hx with rfl | hx
    · exact ⟨by omega, by omega⟩
    · exact this.2.2 x hx

/-- What is heard in a band the radio looks at from `c - r` to `c + r`; nothing of one elsewhere. -/
def heard (a b c r : Int) (signals : List Int) : Option Nat :=
  if b < c - r ∨ a > c + r then none
  else some (signals.filter fun s => decide (a ≤ s ∧ s ≤ b)).length

/-- No number stands beside a band nobody looked at. -/
theorem unseen_is_not_silent (a b c r : Int) (signals : List Int) (hr : 0 ≤ r) (hb : a ≤ b) :
    heard a b c r signals = none ↔ ∀ x, a ≤ x → x ≤ b → ¬(c - r ≤ x ∧ x ≤ c + r) := by
  constructor
  · intro h x _ _
    unfold heard at h
    split at h
    · omega
    · cases h
  · intro h
    unfold heard
    by_cases hn : b < c - r ∨ a > c + r
    · simp [hn]
    · exact absurd ⟨by omega, by omega⟩ (h (max (c - r) a) (by omega) (by omega))

end Waveglass.Bands
