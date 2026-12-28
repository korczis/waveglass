/-!
# The pulses of a recording (`native/recording.rs`)

A Flipper writes a recording as signed lengths, a pulse above zero and a gap below it, over many
lines. A length cut in two by the end of a line stands there as two of one sign; `runs` adds such
neighbours up. Proven here: no microsecond is lost by it, and what is left alternates, so the
decoder can take every second one for a gap.
-/
namespace Waveglass.Recording

/-- One more length: `l` holds what was joined so far, the last first. -/
def put (l : List Int) (x : Int) : List Int :=
  match l with
  | [] => [x]
  | y :: ys => if (0 < y ↔ 0 < x) then (y + x) :: ys else x :: y :: ys

def join (xs : List Int) : List Int := xs.foldl put []

/-- How long they last together. -/
def time : List Int → Nat
  | [] => 0
  | x :: xs => x.natAbs + time xs

/-- No two neighbours are of one kind. -/
def Alternates : List Int → Prop
  | [] => True
  | [_] => True
  | x :: y :: ys => ¬(0 < y ↔ 0 < x) ∧ Alternates (y :: ys)

theorem put_joins {x y : Int} (ys : List Int) (h : 0 < y ↔ 0 < x) : put (y :: ys) x = (y + x) :: ys := ite_eq_left h
theorem put_adds {x y : Int} (ys : List Int) (h : ¬(0 < y ↔ 0 < x)) : put (y :: ys) x = x :: y :: ys := ite_eq_right h

theorem put_keeps_time (l : List Int) (x : Int) : time (put l x) = time l + x.natAbs := by
  cases l with
  | nil => simp [put, time]
  | cons y ys =>
    by_cases h : (0 < y ↔ 0 < x)
    · rw [put_joins ys h]; simp only [time]; omega
    · rw [put_adds ys h]; simp only [time]; omega

theorem fold_keeps_time (xs l : List Int) : time (xs.foldl put l) = time l + time xs := by
  induction xs generalizing l with
  | nil => simp [time]
  | cons x xs ih => simp only [List.foldl_cons, ih, put_keeps_time, time]; omega

/-- Joining loses no time: every burst begins when the file says it did. -/
theorem join_keeps_time (xs : List Int) : time (join xs) = time xs := by
  simp [join, fold_keeps_time, time]

theorem put_alternates (l : List Int) (x : Int) (h : Alternates l) : Alternates (put l x) := by
  cases l with
  | nil => trivial
  | cons y ys =>
    by_cases k : (0 < y ↔ 0 < x)
    · rw [put_joins ys k]
      cases ys with
      | nil => trivial
      | cons z zs => exact ⟨by have := h.1; omega, h.2⟩
    · rw [put_adds ys k]; exact ⟨k, h⟩

/-- What is left is a pulse and a gap in turn. -/
theorem join_alternates (xs : List Int) : Alternates (join xs) := by
  suffices ∀ l, Alternates l → Alternates (xs.foldl put l) from this [] trivial
  induction xs with
  | nil => exact fun _ h => h
  | cons x xs ih => exact fun l h => ih _ (put_alternates l x h)

end Waveglass.Recording
