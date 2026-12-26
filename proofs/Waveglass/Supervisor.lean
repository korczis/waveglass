/-! The pause before a radio that failed is started again: `Life::run` of native/server/supervisor.rs. -/
namespace Waveglass.Supervisor

inductive Event | failed | ran_well

def after (first longest pause : Nat) : Event → Nat
  | .failed => min (pause * 2) longest
  | .ran_well => first

/-- Whatever a radio does, it is started again, neither in a rush nor later than the longest pause. -/
theorem pause_bounded (first longest : Nat) (h : first ≤ longest) (events : List Event) (pause : Nat)
    (hp : first ≤ pause ∧ pause ≤ longest) :
    first ≤ events.foldl (after first longest) pause ∧ events.foldl (after first longest) pause ≤ longest := by
  induction events generalizing pause with
  | nil => exact hp
  | cons e rest ih => apply ih; cases e <;> simp only [after] <;> omega

/-- One that goes on failing waits longer each time, until the longest. -/
theorem failing_waits_longer (first longest pause : Nat) (hp : 1 ≤ pause) (h : pause < longest) :
    pause < after first longest pause .failed := by
  simp only [after]; omega

end Waveglass.Supervisor
