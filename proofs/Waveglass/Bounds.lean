/-! What a stranger can take of the server: the connections and the bodies of native/server/http.rs. -/
namespace Waveglass.Bounds

inductive Event | comes | ends

/-- Connections open after one more event: one that comes when all are taken is closed unanswered. -/
def after (most : Nat) (now : Nat) : Event → Nat
  | .comes => if now ≥ most then now else now + 1
  | .ends => now - 1

/-- However they come and go, no more than `most` are open. -/
theorem connections_bounded (most : Nat) (events : List Event) (now : Nat) (h : now ≤ most) :
    events.foldl (after most) now ≤ most := by
  induction events generalizing now with
  | nil => exact h
  | cons e es ih => apply ih; cases e <;> simp only [after] <;> (try split) <;> omega

/-- The bytes read of a body sent in chunks; none once the next one would not fit. -/
def body (most : Nat) (have_ : Nat) : List Nat → Option Nat
  | [] => some have_
  | size :: rest => if size > most - have_ then none else body most (have_ + size) rest

/-- A body that is read is no longer than allowed, however it is cut. -/
theorem body_bounded (most : Nat) (chunks : List Nat) (now n : Nat) (h : now ≤ most)
    (r : body most now chunks = some n) : n ≤ most := by
  induction chunks generalizing now with
  | nil => simp only [body, Option.some.injEq] at r; omega
  | cons c cs ih =>
    unfold body at r
    split at r
    · simp at r
    · exact ih (now + c) (by omega) r

end Waveglass.Bounds
