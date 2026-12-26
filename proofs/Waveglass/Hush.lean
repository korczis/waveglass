/-! The silence between two stations, as src/hush.js keeps it. Times are whole ms. -/
namespace Waveglass.Hush

/-- When the sound may return: `limit` after the change, or `settle` after the station was first seen. -/
def opens (limit settle changed : Nat) : Option Nat → Nat
  | none => changed + limit
  | some seen => min (changed + limit) (seen + settle)

/-- May it sound at `t`? -/
def sounds (limit settle changed : Nat) (seen : Option Nat) (t : Nat) : Bool :=
  decide (opens limit settle changed seen ≤ t)

/-- Whatever comes or stays away, no silence outlasts the limit. -/
theorem silence_ends (limit settle changed t : Nat) (seen : Option Nat) (h : changed + limit ≤ t) :
    sounds limit settle changed seen t = true := by
  apply decide_eq_true
  cases seen <;> simp only [opens] <;> omega

/-- Before the limit nothing sounds until the station was seen and has settled. So what a radio holds of
the old frequency is not heard, when it is gone by then. -/
theorem nothing_early (limit settle changed seen t : Nat) (h : t < changed + limit) (k : t < seen + settle) :
    sounds limit settle changed (some seen) t = false := by
  apply decide_eq_false
  simp only [opens]; omega

/-- A station never seen is waited for until the limit. -/
theorem unseen_waits (limit settle changed t : Nat) (h : t < changed + limit) :
    sounds limit settle changed none t = false := by
  apply decide_eq_false
  simp only [opens]; omega

end Waveglass.Hush
