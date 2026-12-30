/-!
# The pulses of a recording (`native/recording.rs`)

A Flipper writes a recording as signed lengths, a pulse above zero and a gap below it, over many
lines. A length cut in two by the end of a line stands there as two of one sign; `runs` adds such
neighbours up. Proven here: no microsecond is lost by it, and what is left alternates, so the
decoder can take every second one for a gap.

A file is read in pieces that end anywhere, and what is begun in one goes on in the next: a sample, a
look of samples, a burst too long for the decoder. Each is cut from the front as soon as enough stands
there. Proven here: whatever the pieces are, the parts and what is left over are those of the whole file
(`pieces_are_the_whole`), and nothing is lost between them (`cuts_lose_nothing`).

The file is gone through twice, and a sum over its bytes tells whether it was the same file both times. Proven here:
the sum is that of the whole, whatever the pieces are (`sum_of_pieces`), so the two passes may cut it differently, and
one byte that differs always tells (`one_byte_tells`).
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

/-- Cuts from the front of `l` as long as `m` things stand there; how many, `k` says by these `m` alone. For a
sample of `n` bytes `m` and `k` are `n` (`Cut::take`); for a burst `m` is one more than the decoder takes, and
`k` ends at its longest gap (`Runs::cut`). -/
def cuts {α : Type} (m : Nat) (k : List α → Nat) (l : List α) : List (List α) × List α :=
  if _h : m ≤ l.length ∧ 0 < m ∧ 0 < k (l.take m) then
    (l.take (k (l.take m)) :: (cuts m k (l.drop (k (l.take m)))).1, (cuts m k (l.drop (k (l.take m)))).2)
  else ([], l)
termination_by l.length
decreasing_by all_goals (simp only [List.length_drop]; omega)

/-- What was cut off so far and what is left over, with one more piece of the file. -/
def feed {α : Type} (m : Nat) (k : List α → Nat) (s : List (List α) × List α) (piece : List α) : List (List α) × List α :=
  (s.1 ++ (cuts m k (s.2 ++ piece)).1, (cuts m k (s.2 ++ piece)).2)

theorem cuts_whole {α : Type} {m : Nat} {k : List α → Nat} {l : List α} (h : m ≤ l.length ∧ 0 < m ∧ 0 < k (l.take m)) :
    cuts m k l = (l.take (k (l.take m)) :: (cuts m k (l.drop (k (l.take m)))).1, (cuts m k (l.drop (k (l.take m)))).2) := by
  rw [cuts]; exact dite_eq_left h

theorem cuts_short {α : Type} {m : Nat} {k : List α → Nat} {l : List α} (h : ¬(m ≤ l.length ∧ 0 < m ∧ 0 < k (l.take m))) :
    cuts m k l = ([], l) := by
  rw [cuts]; exact dite_eq_right h

theorem cuts_append {α : Type} (m : Nat) (k : List α → Nat) (hk : ∀ x, k x ≤ m) (b : List α) (n : Nat) :
    ∀ a : List α, a.length = n → cuts m k (a ++ b) = feed m k (cuts m k a) b := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    intro a len
    by_cases h : m ≤ a.length ∧ 0 < m ∧ 0 < k (a.take m)
    · have same : (a ++ b).take m = a.take m := List.take_append_of_le_length h.1
      have within : k (a.take m) ≤ a.length := Nat.le_trans (hk _) h.1
      have more : m ≤ (a ++ b).length ∧ 0 < m ∧ 0 < k ((a ++ b).take m) := by
        rw [same, List.length_append]; exact ⟨by omega, h.2⟩
      have rest := ih (a.drop (k (a.take m))).length (by rw [List.length_drop]; omega) _ rfl
      rw [cuts_whole more, cuts_whole h, same, List.take_append_of_le_length within, List.drop_append_of_le_length within, rest]
      simp [feed]
    · rw [cuts_short h]; simp [feed]

/-- Whatever the pieces of a file are, what is cut from them is what is cut from the whole. -/
theorem pieces_are_the_whole {α : Type} (m : Nat) (k : List α → Nat) (hk : ∀ x, k x ≤ m) (pieces : List (List α)) :
    pieces.foldl (feed m k) ([], []) = cuts m k pieces.flatten := by
  suffices ∀ a, pieces.foldl (feed m k) (cuts m k a) = cuts m k (a ++ pieces.flatten) by
    have none : cuts m k [] = ([], []) := cuts_short (by simp only [List.length_nil]; omega)
    simpa [none] using this []
  induction pieces with
  | nil => simp
  | cons p ps ih =>
    intro a
    rw [List.foldl_cons, ← cuts_append m k hk p _ a rfl, ih, List.flatten_cons, List.append_assoc]

/-- The parts and what is left over, put together, are the file. -/
theorem cuts_lose_nothing {α : Type} (m : Nat) (k : List α → Nat) (n : Nat) :
    ∀ l : List α, l.length = n → (cuts m k l).1.flatten ++ (cuts m k l).2 = l := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    intro l len
    by_cases h : m ≤ l.length ∧ 0 < m ∧ 0 < k (l.take m)
    · have rest := ih (l.drop (k (l.take m))).length (by rw [List.length_drop]; omega) _ rfl
      rw [cuts_whole h, List.flatten_cons, List.append_assoc, rest, List.take_append_drop]
    · rw [cuts_short h]; simp

/-- One more byte: the sum, and the sum of all the sums on the way (`Sum::add`, whose numbers go round at 2^64). -/
def add (s : BitVec 64 × BitVec 64) (b : BitVec 64) : BitVec 64 × BitVec 64 := (s.1 + b, s.2 + (s.1 + b))

/-- Adding piece by piece is adding the whole. -/
theorem sum_of_pieces (pieces : List (List (BitVec 64))) : ∀ s, pieces.foldl (fun t p => p.foldl add t) s = pieces.flatten.foldl add s := by
  induction pieces with
  | nil => intro s; rfl
  | cons p ps ih => intro s; rw [List.foldl_cons, ih, List.flatten_cons, List.foldl_append]

theorem first_sum (xs : List (BitVec 64)) : ∀ s, (xs.foldl add s).1 = s.1 + xs.sum := by
  induction xs with
  | nil => intro s; simp
  | cons x xs ih => intro s; rw [List.foldl_cons, ih, List.sum_cons]; simp only [add]; rw [BitVec.add_assoc]

/-- Two files that differ in one byte come to two sums. -/
theorem one_byte_tells (before after : List (BitVec 64)) (x y : BitVec 64) (s : BitVec 64 × BitVec 64) (h : x ≠ y) :
    (before ++ x :: after).foldl add s ≠ (before ++ y :: after).foldl add s := by
  intro same
  have first := congrArg Prod.fst same
  rw [first_sum, first_sum] at first
  simp only [List.sum_append, List.sum_cons] at first
  rw [BitVec.add_right_inj, BitVec.add_right_inj, BitVec.add_left_inj] at first
  exact h first

end Waveglass.Recording
