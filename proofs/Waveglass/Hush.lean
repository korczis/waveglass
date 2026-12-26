/-! The silence between two stations, as src/hush.js keeps it. Times are whole ms. -/
namespace Waveglass.Hush

/-- When the sound may return: `limit` after the change, or `settle` after the station was first seen. -/
def opens (limit settle changed : Nat) : Option Nat → Nat
  | none => changed + limit
  | some seen => min (changed + limit) (seen + settle)

/-- May it sound at `t`, with `muted` ms of sound silenced since the station was seen? -/
def sounds (limit settle changed : Nat) (seen : Option Nat) (muted t : Nat) : Bool :=
  decide (opens limit settle changed seen ≤ t ∧ (changed + limit ≤ t ∨ settle ≤ muted))

/-- Whatever comes or stays away, no silence outlasts the limit. -/
theorem silence_ends (limit settle changed muted t : Nat) (seen : Option Nat) (h : changed + limit ≤ t) :
    sounds limit settle changed seen muted t = true := by
  apply decide_eq_true
  cases seen <;> simp only [opens] <;> omega

/-- Before the limit nothing sounds until the station was seen and has settled. So what a radio holds of
the old frequency is not heard, when it is gone by then. -/
theorem nothing_early (limit settle changed seen muted t : Nat) (h : t < changed + limit) (k : t < seen + settle) :
    sounds limit settle changed (some seen) muted t = false := by
  apply decide_eq_false
  simp only [opens]; omega

/-- Sound that was held up and comes late is silenced too: before the limit it takes `settle` of sound,
however much time went by. -/
theorem late_sound_is_silenced (limit settle changed muted t : Nat) (seen : Option Nat)
    (h : t < changed + limit) (k : muted < settle) :
    sounds limit settle changed seen muted t = false := by
  apply decide_eq_false
  omega

/-- A station never seen is waited for until the limit. -/
theorem unseen_waits (limit settle changed muted t : Nat) (h : t < changed + limit) :
    sounds limit settle changed none muted t = false := by
  apply decide_eq_false
  simp only [opens]; omega

end Waveglass.Hush
