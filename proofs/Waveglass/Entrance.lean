/-! Who listens where listening needs a key: `guard`, `known`, `enter`, `leave`, `sweep`, `tunes` and `Tries` of
native/server/entrance.rs. Times are in milliseconds. -/
namespace Waveglass.Entrance

inductive Key where
  | wrong | listen | token | admin

/-- It opens listening. -/
def opens : Key → Bool
  | .wrong => false
  | _ => true

/-- It tunes. -/
def tunes : Key → Bool
  | .token | .admin => true
  | _ => false

/-- What a browser has of this radio. -/
inductive Session where
  | none | entered (till : Nat) | ended | left

inductive Event where
  | enter (key : Key) | look | leave | restart

/-- What becomes of it when this happens at `now`; a session lasts `lasts`. -/
def step (lasts : Nat) (s : Session) (now : Nat) : Event → Session
  | .enter k => if opens k then .entered (now + lasts) else s
  | .look => match s with
    | .entered till => if now < till then s else .ended
    | s => s
  | .leave => match s with
    | .entered _ => .left
    | s => s
  | .restart => match s with
    | .entered _ => .ended
    | s => s

/-- All that happened, one after another, to a browser that began with nothing. -/
def after (lasts : Nat) : Session → List (Nat × Event) → Session
  | s, [] => s
  | s, (now, e) :: rest => after lasts (step lasts s now e) rest

/-- The session listens at `now`. -/
def runs (s : Session) (now : Nat) : Bool := match s with
  | .entered till => decide (now < till)
  | _ => false

/-- Whether the answer at a path is given: `closed` says that listening needs a key, `free` that the path is on the
short list, `key` is the bearer the request came with. -/
def answered (closed free : Bool) (key : Key) (s : Session) (now : Nat) : Bool :=
  !closed || free || opens key || runs s now

/-- Somebody entered with a key that opens, so late that its time is not over at `now`. -/
def Entered (lasts : Nat) (did : List (Nat × Event)) (now : Nat) : Prop :=
  ∃ at', ∃ k, (at', Event.enter k) ∈ did ∧ opens k = true ∧ now < at' + lasts

theorem step_runs {lasts now at' : Nat} {s : Session} {e : Event} (h : runs (step lasts s at' e) now = true) :
    runs s now = true ∨ ∃ k, e = .enter k ∧ opens k = true ∧ now < at' + lasts := by
  cases e with
  | enter k =>
    cases o : opens k with
    | false => left; simpa [step, o] using h
    | true => right; exact ⟨k, rfl, o, by simpa [step, o, runs] using h⟩
  | look =>
    left
    cases s with
    | entered till => by_cases c : at' < till <;> simp_all [step, runs]
    | _ => simp_all [step, runs]
  | leave => left; cases s <;> simp_all [step, runs]
  | restart => left; cases s <;> simp_all [step, runs]

theorem after_runs {lasts now : Nat} (did : List (Nat × Event)) (s : Session)
    (h : runs (after lasts s did) now = true) : runs s now = true ∨ Entered lasts did now := by
  induction did generalizing s with
  | nil => exact .inl h
  | cons d rest ih =>
    obtain ⟨at', e⟩ := d
    rcases ih _ h with r | ⟨t, k, m, o, l⟩
    · rcases step_runs r with r | ⟨k, rfl, o, l⟩
      · exact .inl r
      · exact .inr ⟨at', k, by simp, o, l⟩
    · exact .inr ⟨t, k, by simp [m], o, l⟩

/-- No way leads to listening without a key: whatever a browser did, an answer at a closed path means that this very
request shows a key that opens, or that the browser entered with one and its time is not over. -/
theorem no_way_without_a_key {lasts now : Nat} {key : Key} (did : List (Nat × Event))
    (h : answered true false key (after lasts .none did) now = true) : opens key = true ∨ Entered lasts did now := by
  simp only [answered, Bool.not_true, Bool.false_or, Bool.or_eq_true] at h
  rcases h with h | h
  · exact .inl h
  · rcases after_runs did _ h with r | e
    · simp [runs] at r
    · exact .inr e

theorem after_append (lasts : Nat) (a b : List (Nat × Event)) (s : Session) :
    after lasts s (a ++ b) = after lasts (after lasts s a) b := by
  induction a generalizing s with
  | nil => rfl
  | cons d rest ih => exact ih _

/-- After leaving, or a restart, nothing that went before listens: only who enters again does. -/
theorem over_until_entered_again {lasts now at' : Nat} {e : Event} (h : e = .leave ∨ e = .restart) (before since : List (Nat × Event))
    (r : runs (after lasts .none (before ++ (at', e) :: since)) now = true) : Entered lasts since now := by
  rw [after_append] at r
  rcases after_runs since _ r with q | q
  · rcases h with rfl | rfl <;> · generalize after lasts .none before = s at q; cases s <;> simp [step, runs] at q
  · exact q

/-- A session whose time is over never listens again. -/
theorem ended_for_good {s : Session} {now later : Nat} (h : runs s now = false) (l : now ≤ later) : runs s later = false := by
  cases s <;> simp_all [runs]; omega

/-- Listening open to all, every answer is given, and a session is no part of it. -/
theorem open_to_all (free : Bool) (key : Key) (s : Session) (now : Nat) : answered false free key s now = true := rfl

/-- Who tunes listens, and the listening key alone does not tune. -/
theorem tuning_is_more : (∀ k, tunes k = true → opens k = true) ∧ tunes .listen = false :=
  ⟨fun k h => by cases k <;> simp_all [tunes, opens], rfl⟩

/-- What one address showed: `wrong` different wrong keys, remembered `till`. -/
structure Tried where
  till : Nat
  wrong : Nat

/-- Whether the address is let in with no key at `now`. -/
def shutOut (tries : Nat) (t : Tried) (now : Nat) : Bool := decide (now < t.till) && decide (tries ≤ t.wrong)

/-- What is told of a key: nothing of it while the address is shut out, else whether it opens. -/
def told (tries : Nat) (t : Tried) (now : Nat) (key : Key) : Option Bool :=
  if shutOut tries t now then none else some (opens key)

/-- After one more wrong key that was compared at `now`. -/
def missed (tries shut : Nat) (t : Tried) (now : Nat) : Tried :=
  if now < t.till then ⟨if t.wrong + 1 = tries then now + shut else t.till, t.wrong + 1⟩
  else ⟨now + shut, 1⟩

/-- Shut out, a right key and a wrong one are answered alike: nothing is learned of any. -/
theorem told_alike {tries now : Nat} {t : Tried} (h : shutOut tries t now = true) (a b : Key) :
    told tries t now a = told tries t now b := by simp [told, h]

/-- The last wrong key it has shuts an address out for the whole time. -/
theorem shut_for_all_of_it {tries shut now later : Nat} {t : Tried} (r : now < t.till) (last : t.wrong + 1 = tries)
    (l : later < now + shut) : shutOut tries (missed tries shut t now) later = true := by
  simp [shutOut, missed, r, last, l]

/-- No more wrong keys than `tries` are compared before that. -/
theorem no_more_than {tries shut now : Nat} {t : Tried} (one : 1 ≤ tries) (open_ : shutOut tries t now = false) :
    (missed tries shut t now).wrong ≤ tries := by
  simp only [shutOut, Bool.and_eq_false_iff, decide_eq_false_iff_not] at open_
  simp only [missed]
  split <;> simp <;> omega

-- the cases native/server/tests/entrance.rs holds the program to: the fifth, at 10 s, shuts it out until 70 s
#guard shutOut 5 ⟨60000, 4⟩ 10000 = false
#guard (missed 5 60000 ⟨60000, 4⟩ 10000).till = 70000
#guard shutOut 5 (missed 5 60000 ⟨60000, 4⟩ 10000) 69999 = true
#guard shutOut 5 (missed 5 60000 ⟨60000, 4⟩ 10000) 70000 = false

end Waveglass.Entrance
