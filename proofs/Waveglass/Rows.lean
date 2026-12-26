/-! The waterfall's rows: `of` of src/rows.js, in whole milliseconds and rows. -/
namespace Waveglass.Rows

def most : Int := 6
/-- The row that the moment `ms` ends in, counted from time zero. -/
def row (ms : Int) : Int := ms * 30 / 1000 + 1

/-- The rows a frame at row `now` fills, and the next row to fill, when `next` was. -/
def fill (next now : Int) : Int × Int :=
  let due := now - next
  if due < -1 then (1, now)
  else if due > most then (most, now)
  else if due = 0 then (1, next + 1)
  else (max 0 due, next + max 0 due)

/-- A frame never fills more than `most` rows, and never a negative number. -/
theorem rows_bounded (next now : Int) : 0 ≤ (fill next now).1 ∧ (fill next now).1 ≤ most := by
  unfold fill most; dsimp only; split
  · omega
  · split
    · omega
    · split <;> dsimp only <;> omega

/-- After any frame the canvas is at the frame's own time, at most one row ahead of it. -/
theorem on_time (next now : Int) : now ≤ (fill next now).2 ∧ (fill next now).2 ≤ now + 1 := by
  unfold fill most; dsimp only; split
  · dsimp only; omega
  · split
    · dsimp only; omega
    · split <;> dsimp only <;> omega

/-- Without a pause or another clock, what is filled is exactly how far the canvas moved. -/
theorem nothing_lost (next now : Int) (lo : -1 ≤ now - next) (hi : now - next ≤ most) :
    (fill next now).2 = next + (fill next now).1 := by
  unfold fill; dsimp only
  rw [ite_eq_right (by omega), ite_eq_right (by omega)]
  split <;> rfl

/-- The rows of a whole run of frames. -/
def run (next : Int) : List Int → Int × Int
  | [] => (0, next)
  | now :: rest => let f := fill next now; let r := run f.2 rest; (f.1 + r.1, r.2)

/-- Every frame comes in order, at most `most` rows after the one before. -/
def steady (last : Int) : List Int → Prop
  | [] => True
  | now :: rest => last ≤ now ∧ now - last ≤ most ∧ steady now rest

/-- However long it runs, at whatever pace, the rows filled are the time that passed: no drift. -/
theorem no_drift (frames : List Int) (last next : Int) (h : last ≤ next ∧ next ≤ last + 1)
    (s : steady last frames) : (run next frames).2 = next + (run next frames).1 := by
  induction frames generalizing last next with
  | nil => simp [run]
  | cons now rest ih =>
    obtain ⟨a, b, c⟩ := s
    have one := nothing_lost next now (by omega) (by omega)
    have more := ih now (fill next now).2 (on_time next now) c
    simp only [run]
    omega

end Waveglass.Rows
