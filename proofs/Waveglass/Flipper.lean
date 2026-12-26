/-! What a Flipper Zero is sent: the varint of src/flipper/wire.js, and the word and the hold of
src/flipper/air.js. -/
namespace Waveglass.Flipper

/-- Seven bits a byte, the least first; the top bit says that more follow. -/
def varint (n : Nat) : List Nat :=
  if n < 128 then [n] else (n % 128 + 128) :: varint (n / 128)
termination_by n
decreasing_by omega

/-- The number at the front of the bytes and what stands behind it, or none when it is not all here. -/
def read : List Nat → Option (Nat × List Nat)
  | [] => none
  | b :: rest =>
    if b < 128 then some (b, rest)
    else (read rest).map fun p => (b % 128 + 128 * p.1, p.2)

/-- Every number is read back as it was written, whatever follows it. -/
theorem read_varint (n : Nat) (rest : List Nat) : read (varint n ++ rest) = some (n, rest) := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    unfold varint
    split
    · rename_i h; simp [read, h]
    · rename_i h
      have hb : ¬ (n % 128 + 128 < 128) := by omega
      have hn : (n % 128 + 128) % 128 + 128 * (n / 128) = n := by omega
      simp only [List.cons_append, read, hb, ite_false, ih (n / 128) (by omega), Option.map_some, hn]

/-- How long the key is held, ms. -/
def hold (ms : Nat) : Nat := max 100 (min 10000 ms)

/-- Whatever is asked, the key is let go after ten seconds at the latest. -/
theorem hold_bounded (ms : Nat) : 100 ≤ hold ms ∧ hold ms ≤ 10000 := by
  unfold hold; omega

/-- The gate: the last word given, and whether it is still good. -/
structure Gate where
  word : Nat
  good : Bool

inductive Event | agree | take (word : Nat)

/-- One event: the gate after it, and whether it let a send through. -/
def Gate.step (g : Gate) : Event → Gate × Bool
  | .agree => ({ word := g.word + 1, good := true }, false)
  | .take w => if g.good && w == g.word then ({ g with good := false }, true) else (g, false)

/-- The sends and the words given over a run of events. -/
def sends (g : Gate) : List Event → Nat
  | [] => 0
  | e :: es => (if (g.step e).2 then 1 else 0) + sends (g.step e).1 es
def words : List Event → Nat
  | [] => 0
  | .agree :: es => 1 + words es
  | .take _ :: es => words es

theorem sends_le (es : List Event) (g : Gate) :
    sends g es ≤ words es + (if g.good then 1 else 0) := by
  induction es generalizing g with
  | nil => simp [sends]
  | cons e es ih =>
    cases e with
    | agree =>
      have := ih { word := g.word + 1, good := true }
      simp only [sends, words, Gate.step] at *
      simp at *
      omega
    | take w =>
      simp only [sends, words, Gate.step]
      split
      · rename_i h
        have := ih { g with good := false }
        simp at h this ⊢
        simp [h.1]
        omega
      · have := ih g
        simp at this ⊢
        omega

/-- From the start, nothing is ever sent without a word of its own. -/
theorem no_send_without_a_word (es : List Event) : sends { word := 0, good := false } es ≤ words es := by
  simpa using sends_le es { word := 0, good := false }

end Waveglass.Flipper
