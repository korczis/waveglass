/-! When a signal is gone: `missed` of native/core/signals.rs, over all the looks there were. -/
namespace Waveglass.Signals

def misses : Nat := 3

def missed (n : Nat) (heard : Bool) : Nat × Bool :=
  let m := if heard then 0 else n + 1
  (m, misses ≤ m)

inductive Look where
  /-- Its frequency was not looked at. -/
  | elsewhere
  | here (heard : Bool)

/-- The misses in a row after a look; one elsewhere says nothing of it. -/
def after (n : Nat) : Look → Nat
  | .elsewhere => n
  | .here heard => (missed n heard).1

def looksHere : List Look → Nat
  | [] => 0
  | .elsewhere :: l => looksHere l
  | .here _ :: l => looksHere l + 1

theorem after_bounded (l : List Look) (n : Nat) : l.foldl after n ≤ n + looksHere l := by
  induction l generalizing n with
  | nil => simp [looksHere]
  | cons e l ih =>
    have := ih (after n e)
    cases e with
    | elsewhere => simpa [after, looksHere] using this
    | here heard => cases heard <;> simp only [List.foldl_cons, after, missed, looksHere] at * <;> simp at * <;> omega

/-- It is never called gone on fewer than three looks at its own frequency, however long the radio
was elsewhere. -/
theorem gone_needs_looks (l : List Look) (h : misses ≤ l.foldl after 0) : misses ≤ looksHere l := by
  have := after_bounded l 0
  omega

/-- A look that hears it is no miss, whatever came before. -/
theorem heard_is_there (n : Nat) : missed n true = (0, false) := by simp [missed, misses]

end Waveglass.Signals
