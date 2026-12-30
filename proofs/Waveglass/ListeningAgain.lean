/-! The sound of a listener whose shared radio somebody else retunes: `comes` and `next` of
src/listening-again.js. A frequency is a number, and 0 is none. -/
namespace Waveglass.ListeningAgain

inductive Act where
  | none | stop | start
  deriving DecidableEq

inductive Told where
  | none | gone | elsewhere
  deriving DecidableEq

/-- A tuning of the radio, as the page meets it. -/
structure Tuning where
  own : Bool
  moved : Bool
  was : Nat
  now : Nat
  hears : Bool

structure Answer where
  waits : Nat
  act : Act
  told : Told

def comes (waits now : Nat) (hears : Bool) : Bool := decide (0 < waits) && hears && now == waits

def next (waits : Nat) (plays : Bool) (t : Tuning) : Answer :=
  if plays && t.hears then ⟨0, .none, .none⟩
  else if plays then (if t.own || t.was == 0 then ⟨0, .stop, .none⟩ else ⟨t.was, .stop, .gone⟩)
  else if comes waits t.now t.hears then ⟨waits, .start, .none⟩
  else if waits == 0 || (t.own && t.moved) then ⟨0, .none, .none⟩
  else ⟨waits, .none, if t.hears then .elsewhere else .gone⟩

/-- The sound begins only where there is something to hear, at the very frequency that is waited for. -/
theorem starts_only_there (waits : Nat) (plays : Bool) (t : Tuning) (h : (next waits plays t).act = .start) :
    plays = false ∧ 0 < waits ∧ t.now = waits ∧ t.hears = true := by
  cases plays <;> cases e : t.hears <;> simp [next, comes, e] at h ⊢
  · split at h <;> simp at h
  · split at h
    · rename_i c; exact c
    · split at h <;> simp at h
  · split at h <;> simp at h

/-- It does begin there, whoever brought the radio back. -/
theorem comes_back (waits : Nat) (t : Tuning) (w : 0 < waits) (n : t.now = waits) (h : t.hears = true) :
    (next waits false t).act = .start := by
  simp [next, comes, w, n, h]

/-- The page after one tuning, when each start and stop is carried out: what it waits for, and whether it plays. -/
def after (s : Nat × Bool) (t : Tuning) : Nat × Bool :=
  let a := next s.1 s.2 t
  match a.act with
  | .start => (0, true)
  | .stop => (a.waits, false)
  | .none => (a.waits, s.2)

/-- A page that was just loaded, or whose listener pressed Stop, waits for nothing: no tuning makes it sound. -/
theorem silence_stays (ts : List Tuning) : ts.foldl after (0, false) = (0, false) := by
  induction ts with
  | nil => rfl
  | cons t ts ih => simpa [List.foldl, after, next, comes] using ih

/-- The same tuning met again changes nothing: it neither starts what it stopped nor stops what it started. -/
theorem settles (s : Nat × Bool) (t : Tuning) (hw : s.2 = true → s.1 = 0) :
    after (after s t) t = after s t := by
  obtain ⟨waits, plays⟩ := s
  obtain ⟨own, moved, was, now, hears⟩ := t
  cases plays <;> cases hears <;> cases own <;> cases moved <;>
    by_cases a : waits = 0 <;> by_cases b : was = 0 <;> by_cases c : now = waits <;>
    simp_all [after, next, comes, Nat.pos_iff_ne_zero]

/-- The listener's own way to a silent place is waited for by nobody. -/
theorem own_stop_is_final (waits : Nat) (t : Tuning) (o : t.own = true) (h : t.hears = false) :
    after (waits, true) t = (0, false) := by
  simp [after, next, o, h]

/-- Whoever plays waits for nothing, so there is never a second player to come. -/
theorem playing_waits_not (s : Nat × Bool) (t : Tuning) (h : (after s t).2 = true) : (after s t).1 = 0 := by
  obtain ⟨waits, plays⟩ := s
  obtain ⟨own, moved, was, now, hears⟩ := t
  cases plays <;> cases hears <;> cases own <;> cases moved <;>
    by_cases a : waits = 0 <;> by_cases b : was = 0 <;> by_cases c : now = waits <;>
    simp_all [after, next, comes, Nat.pos_iff_ne_zero]

end Waveglass.ListeningAgain
