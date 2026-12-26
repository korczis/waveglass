/-! A cut with gaps written as captures and read back: `meta` and `runs` of native/sigmf/lib.rs. A run
is samples with no gap inside; a capture says where in the file it begins and which sample of the
radio's stands there. A loss nobody counted is a field of its own and not modelled here. -/
namespace Waveglass.Sigmf

structure Run where
  first : Nat
  count : Nat
deriving DecidableEq

structure Capture where
  start : Nat
  index : Nat

/-- The captures of runs that begin at sample `at_` of the file. -/
def captures (at_ : Nat) : List Run → List Capture
  | [] => []
  | r :: rest => ⟨at_, r.first⟩ :: captures (at_ + r.count) rest

def total : List Run → Nat
  | [] => 0
  | r :: rest => r.count + total rest

/-- Each capture lasts until the next begins, the last one until the file ends. -/
def runs (end_ : Nat) : List Capture → List Run
  | [] => []
  | [c] => [⟨c.index, end_ - c.start⟩]
  | c :: d :: rest => ⟨c.index, d.start - c.start⟩ :: runs end_ (d :: rest)

/-- What is read is what was written, every gap in its place. -/
theorem back (at_ : Nat) (rs : List Run) : runs (at_ + total rs) (captures at_ rs) = rs := by
  induction rs generalizing at_ with
  | nil => rfl
  | cons r rest ih =>
    cases rest with
    | nil => simp [captures, runs, total]
    | cons s more =>
      have h := ih (at_ + r.count)
      simp only [captures, runs, total] at h ⊢
      rw [show at_ + (r.count + (s.count + total more)) = at_ + r.count + (s.count + total more) by omega, h]
      simp

/-- The captures stand in order, as SigMF asks. -/
theorem ordered (at_ : Nat) (rs : List Run) : ∀ c ∈ captures at_ rs, at_ ≤ c.start := by
  induction rs generalizing at_ with
  | nil => simp [captures]
  | cons r rest ih =>
    intro c hc
    simp only [captures, List.mem_cons] at hc
    rcases hc with rfl | hc
    · exact Nat.le_refl _
    · have := ih _ c hc; omega

end Waveglass.Sigmf
