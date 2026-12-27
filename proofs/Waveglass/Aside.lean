/-! The queue beside the radio: `Aside::offer` of native/aside.rs. -/
namespace Waveglass.Aside

structure State where
  waiting : Nat
  lost : Nat
  done : Nat

inductive Event where
  /-- An item, where fewer than so many may wait. -/
  | offer (most : Nat)
  | work
  /-- The thread breaks: what waits for it is lost. -/
  | broke

def step (room : Nat) (s : State) : Event → State
  | .offer most => if s.waiting < min room most then { s with waiting := s.waiting + 1 } else { s with lost := s.lost + 1 }
  | .work => if 0 < s.waiting then { s with waiting := s.waiting - 1, done := s.done + 1 } else s
  | .broke => { s with waiting := 0, lost := s.lost + s.waiting }

def offers : List Event → Nat
  | [] => 0
  | .offer _ :: l => offers l + 1
  | .work :: l => offers l
  | .broke :: l => offers l

/-- Never more waits than there is room for, whatever comes in whatever order. -/
theorem bounded (room : Nat) (l : List Event) (s : State) (h : s.waiting ≤ room) :
    (l.foldl (step room) s).waiting ≤ room := by
  induction l generalizing s with
  | nil => exact h
  | cons e l ih =>
    apply ih
    cases e <;> simp only [step] <;> (try split) <;> simp_all <;> omega

/-- Every item offered is waiting, done or counted as lost: none goes missing unsaid. -/
theorem accounted (room : Nat) (l : List Event) (s : State) :
    let e := l.foldl (step room) s
    e.waiting + e.lost + e.done = s.waiting + s.lost + s.done + offers l := by
  induction l generalizing s with
  | nil => simp [offers]
  | cons e l ih =>
    simp only [List.foldl_cons]
    rw [ih]
    cases e <;> simp only [step, offers] <;> (try split) <;> simp <;> omega

end Waveglass.Aside
