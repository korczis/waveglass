/-! The audio kept in hand: `cushion` of src/cushion.js, in whole samples. -/
namespace Waveglass.Cushion

/-- After the player ran dry: half as deep again, `most` at most. -/
def dry (most t : Nat) : Nat := min most (t + t / 2)
/-- After a calm minute: a tenth less, `least` at least. -/
def calm (least t : Nat) : Nat := max least (t - t / 10)
/-- What is missing of the target with `n` samples in hand: put back after a change of station or centre. -/
def lack (t n : Nat) : Nat := t - n
/-- What is dropped of `n` samples in hand. -/
def excess (room t n : Nat) : Nat := if n > t + room then n - t else 0

inductive Event | dry | calm

def after (least most : Nat) (t : Nat) : Event → Nat
  | .dry => dry most t
  | .calm => calm least t

/-- Whatever the network does, for however long, the depth stays between its two bounds. -/
theorem depth_bounded (least most : Nat) (h : least ≤ most) (events : List Event) (t : Nat)
    (ht : least ≤ t ∧ t ≤ most) :
    least ≤ events.foldl (after least most) t ∧ events.foldl (after least most) t ≤ most := by
  induction events generalizing t with
  | nil => exact ht
  | cons e es ih =>
    apply ih
    cases e <;> simp only [after, dry, calm] <;> omega

/-- Running dry makes it deeper until it is as deep as it may be. -/
theorem dry_deepens (most t : Nat) (ht : 2 ≤ t) (h : t < most) : t < dry most t := by
  unfold dry; omega

/-- A drop leaves the whole target in hand, so dropping never makes the player run dry. -/
theorem excess_leaves_target (room t n : Nat) (h : 0 < excess room t n) :
    n - excess room t n = t := by
  unfold excess at *; split at h <;> simp_all <;> omega

/-- Nothing is dropped of what the player waits for before it plays. -/
theorem nothing_dropped_while_filling (room t n : Nat) (h : n ≤ t) : excess room t n = 0 := by
  unfold excess; split <;> omega

/-- Putting back what is missing leaves the target in hand, or more where more was there, and nothing of it is
dropped again. -/
theorem lack_fills (room t n : Nat) (h : n ≤ t + room) :
    t ≤ n + lack t n ∧ excess room t (n + lack t n) = 0 := by
  unfold lack excess; split <;> omega

end Waveglass.Cushion
