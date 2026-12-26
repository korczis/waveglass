/-! The page's side of a radio over the internet, src/remote.js: whose answer an answer is, and what
becomes of a key that came in a link. -/
namespace Waveglass.Remote

/-! Questions are numbered from 1; an answer carries its number. -/

inductive Event
  | ask
  | answer (n : Nat)
  | ends

/-- How many were asked, which of them wait, and what became of the others: answered or refused. -/
structure Line where
  asked : Nat
  waiting : List Nat
  settled : List (Nat × Bool)

def step (l : Line) : Event → Line
  | .ask => { l with asked := l.asked + 1, waiting := l.waiting ++ [l.asked + 1] }
  | .answer n => if n ∈ l.waiting then { l with waiting := l.waiting.erase n, settled := l.settled ++ [(n, true)] } else l
  | .ends => { l with waiting := [], settled := l.settled ++ l.waiting.map (·, false) }

def after (es : List Event) : Line := es.foldl step ⟨0, [], []⟩

/-- Where question `k` stands: how often it waits and was settled, together. -/
def places (l : Line) (k : Nat) : Nat := l.waiting.count k + (l.settled.map (·.1)).count k

theorem step_places (l : Line) (e : Event) (h : ∀ k, places l k = if 1 ≤ k ∧ k ≤ l.asked then 1 else 0) :
    ∀ k, places (step l e) k = if 1 ≤ k ∧ k ≤ (step l e).asked then 1 else 0 := by
  intro k
  have hk := h k
  cases e with
  | ask =>
    show places (step l .ask) k = if 1 ≤ k ∧ k ≤ l.asked + 1 then 1 else 0
    simp only [places, step, List.count_append, List.count_singleton] at hk ⊢
    by_cases e : l.asked + 1 = k
    · have : (l.asked + 1 == k) = true := by simp [e]
      rw [this]
      rw [ite_eq_right (by omega)] at hk
      rw [ite_eq_left (show 1 ≤ k ∧ k ≤ l.asked + 1 by omega)]
      simp only [ite_true]; omega
    · have : (l.asked + 1 == k) = false := by simp [e]
      rw [this]
      by_cases r : 1 ≤ k ∧ k ≤ l.asked
      · rw [ite_eq_left r] at hk
        rw [ite_eq_left (show 1 ≤ k ∧ k ≤ l.asked + 1 by omega)]
        simpa using hk
      · rw [ite_eq_right r] at hk
        rw [ite_eq_right (show ¬(1 ≤ k ∧ k ≤ l.asked + 1) by omega)]
        simpa using hk
  | answer n =>
    simp only [step]
    split
    · next m =>
      rw [← hk]
      simp only [places, List.map_append, List.map_cons, List.map_nil, List.count_append, List.count_singleton, List.count_erase]
      have pos := List.count_pos_iff.mpr m
      by_cases e : n = k
      · subst e; simp; omega
      · have a : (n == k) = false := by simp [e]
        simp [a]
    · exact hk
  | ends =>
    show places (step l .ends) k = if 1 ≤ k ∧ k ≤ l.asked then 1 else 0
    rw [← hk]
    simp [places, step, Function.comp_def, Nat.add_comm]

/-- Every question stands in one place at any time: it waits, or it was settled, once. No answer reaches
two askers, and none is forgotten. -/
theorem once (es : List Event) (k : Nat) : places (after es) k = if 1 ≤ k ∧ k ≤ (after es).asked then 1 else 0 := by
  have go : ∀ (es : List Event) (l : Line), (∀ k, places l k = if 1 ≤ k ∧ k ≤ l.asked then 1 else 0) →
      ∀ k, places (es.foldl step l) k = if 1 ≤ k ∧ k ≤ (es.foldl step l).asked then 1 else 0 := by
    intro es
    induction es with
    | nil => exact fun _ h => h
    | cons e rest ih => exact fun l h => ih _ (step_places l e h)
  exact go es _ (fun k => by simp only [places, List.map_nil, List.count_nil]; rw [ite_eq_right (by omega)]) k

/-- When the connection ends, nobody is left waiting. -/
theorem none_left (es : List Event) : (after (es ++ [.ends])).waiting = [] := by simp [after, step]

/-- `true`: answered, `false`: refused as the connection ended; 0 stands for asking, a number for the
answer to that question, and the end comes last. -/
def settled (es : List Nat) : List (Nat × Bool) :=
  (after (es.map (fun n => if n = 0 then .ask else .answer n) ++ [.ends])).settled

/-! A key is tried from a link or the form first, then the one this browser keeps for the radio, then the one
the radio in use took. The first stays with its call until the radio has judged it; what is written then is
`after` of RemoteKeys.lean. -/

def tried (link own other : Option Nat) : Option Nat := link.or (own.or other)

/-- The key of the radio in use is lent to another only for a click on its row, never for an address. -/
def asked (clicked : Bool) (link own inUse : Option Nat) : Option Nat := tried link own (if clicked then inUse else none)
theorem address_borrows_none (link own inUse : Option Nat) : asked false link own inUse = link.or own := by cases link <;> cases own <;> rfl

/-- What the browser keeps for this radio once it said whether the key may tune. -/
def kept (link own other : Option Nat) (taken : Bool) : Option Nat := if taken then (tried link own other).or own else own

/-- A wrong key in a link never costs this browser the one it had. -/
theorem wrong_link (link own other : Option Nat) : kept link own other false = own := rfl

/-- A good one is there at the next visit, when the link is gone. -/
theorem good_link (k : Nat) (own other : Option Nat) : tried none (kept (some k) own other true) other = some k := rfl

/-- Without a link, a browser's own key is never put away for another radio's. -/
theorem own_stays (k : Nat) (other : Option Nat) (taken : Bool) : kept none (some k) other taken = some k := by cases taken <;> rfl

/-- What a key is, the answer changes nothing the next time: the same one is tried again. -/
theorem steady (link own other : Option Nat) : kept none (kept link own other true) other true = kept link own other true := by
  cases link <;> cases own <;> cases other <;> rfl

-- what the page's own code is held to as well (test/guards.mjs)
#guard settled [0, 0, 1, 2] = [(1, true), (2, true)]
#guard settled [0, 0, 0, 3, 1] = [(3, true), (1, true), (2, false)]
#guard settled [0, 1, 1, 0, 9] = [(1, true), (2, false)]
#guard settled [0, 0, 2, 0, 2, 3] = [(2, true), (3, true), (1, false)]
#guard kept (some 1) (some 2) none true = some 1
#guard kept (some 1) (some 2) none false = some 2
#guard kept (some 1) none none true = some 1
#guard kept (some 1) none none false = none
#guard kept none (some 2) (some 3) true = some 2
#guard kept none (some 2) (some 3) false = some 2
#guard kept none none (some 3) true = some 3
#guard kept none none (some 3) false = none
#guard kept none none none false = none
#guard asked true (some 1) (some 2) (some 3) = some 1
#guard asked true none (some 2) (some 3) = some 2
#guard asked true none none (some 3) = some 3
#guard asked false none none (some 3) = none
#guard asked false (some 1) none (some 3) = some 1
#guard asked true none none none = none

end Waveglass.Remote
