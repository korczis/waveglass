/-! When the receiver follows the frequency: `next` and `silent` of src/auto-receiver.js. Receivers are
numbers here; `has` says which the radio has and `hears` which give sound. -/
namespace Waveglass.AutoReceiver

structure Band where
  mode : Nat
  audible : Bool

/-- The receiver to go over to; none is to stay. -/
def next (has : Nat → Bool) (hand : Bool) (now : Nat) : Option Band → Option Nat
  | none => none
  | some b => if hand || !has b.mode || now == b.mode then none else some b.mode

/-- What runs afterwards. -/
def after (has : Nat → Bool) (hand : Bool) (now : Nat) (band : Option Band) : Nat :=
  (next has hand now band).getD now

def silent (hears : Nat → Bool) (hand : Bool) (now : Nat) : Option Band → Bool
  | none => !hears now
  | some b => !hears now || (!hand && !b.audible)

/-- Whether the receiver that runs is taken for the choice of somebody else on the radio. -/
def theirs (has : Nat → Bool) (others : Nat) (now : Nat) (band : Option Band) : Bool :=
  decide (0 < others) && (next has false now band).isSome

/-- Coming to a radio somebody is on changes nobody's receiver: what differs from the band's own counts as
picked, and what does not differ is left as it is. -/
theorem coming_changes_nothing (has : Nat → Bool) (others now : Nat) (band : Option Band) (h : 0 < others) :
    after has (theirs has others now band) now band = now := by
  cases e : next has false now band with
  | none => simp [theirs, after, e]
  | some r =>
    have t : theirs has others now band = true := by simp [theirs, e, h]
    rw [t]
    cases band <;> simp [after, next]

/-- With nobody else there, the receiver is the band's own. -/
theorem alone_it_follows (has : Nat → Bool) (now : Nat) (b : Band) (h : has b.mode = true) :
    after has (theirs has 0 now (some b)) now (some b) = b.mode := by
  by_cases e : now = b.mode <;> simp [theirs, after, next, h, e]

/-- What the reader picked is never changed. -/
theorem hand_stays (has : Nat → Bool) (now : Nat) (band : Option Band) : after has true now band = now := by
  cases band <;> simp [after, next]

/-- Left to itself, the receiver is the band's own wherever the radio has it. -/
theorem follows (has : Nat → Bool) (now : Nat) (b : Band) (h : has b.mode = true) :
    after has false now (some b) = b.mode := by
  by_cases e : now = b.mode <;> simp [after, next, h, e]

/-- It never goes over to a receiver the radio has not. -/
theorem only_what_it_has (has : Nat → Bool) (hand : Bool) (now r : Nat) (band : Option Band)
    (h : next has hand now band = some r) : has r = true := by
  cases band with
  | none => simp [next] at h
  | some b =>
    simp only [next] at h
    split at h
    · cases h
    · rename_i c
      cases h
      cases e : has b.mode <;> simp_all

/-- Asked again at the same place it stays: a tune cannot swing between two receivers. -/
theorem settles (has : Nat → Bool) (hand : Bool) (now : Nat) (band : Option Band) :
    next has hand (after has hand now band) band = none := by
  cases band with
  | none => rfl
  | some b =>
    by_cases c : (hand || !has b.mode || now == b.mode) = true
    · simp only [after, next, c, ite_true, Option.getD_none]
    · simp [after, next, c]

/-- In a band without sound nothing plays unless the reader asked for it, whatever the radio runs. -/
theorem no_noise (hears : Nat → Bool) (now : Nat) (b : Band) (h : b.audible = false) :
    silent hears false now (some b) = true := by
  simp [silent, h]

end Waveglass.AutoReceiver
