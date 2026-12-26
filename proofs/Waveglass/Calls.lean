/-! How many may call one radio: the minute's window in `call` of native/server/rendezvous.rs. -/
namespace Waveglass.Calls

/-- The calls of the last minute, oldest first; older ones are forgotten. -/
def recent (minute now : Nat) (kept : List Nat) : List Nat :=
  kept.dropWhile (fun at_ => decide (now - at_ > minute))

/-- What is kept after a call comes at `now`: it is let in while the minute has room. -/
def after (minute most now : Nat) (kept : List Nat) : List Nat :=
  let k := recent minute now kept
  if k.length ≥ most then k else k ++ [now]

theorem recent_shorter (minute now : Nat) (kept : List Nat) :
    (recent minute now kept).length ≤ kept.length :=
  (List.dropWhile_sublist _).length_le

/-- However many call, no more than `most` are ever kept, so no more were let in. -/
theorem calls_bounded (minute most : Nat) (times kept : List Nat) (h : kept.length ≤ most) :
    (times.foldl (fun k t => after minute most t k) kept).length ≤ most := by
  induction times generalizing kept with
  | nil => exact h
  | cons t ts ih =>
    apply ih
    have := recent_shorter minute t kept
    simp only [after]
    split
    · omega
    · simp only [List.length_append, List.length_cons, List.length_nil]; omega

/-- None of the last minute is forgotten, so the bound above is a bound of each minute. -/
theorem no_recent_call_forgotten (minute now : Nat) (kept : List Nat) :
    (recent minute now kept).filter (fun at_ => decide (now - at_ ≤ minute)) =
      kept.filter (fun at_ => decide (now - at_ ≤ minute)) := by
  induction kept with
  | nil => rfl
  | cons x xs ih =>
    by_cases h : now - x > minute
    · have h' : ¬ now - x ≤ minute := by omega
      rw [List.filter_cons_of_neg (by simpa using h'), ← ih]
      simp only [recent]
      rw [List.dropWhile_cons_of_pos (by simpa using h)]
    · simp only [recent]
      rw [List.dropWhile_cons_of_neg (by simpa using h)]

end Waveglass.Calls
