/-! Which samples of a sound are there and which are missing: `Numbers::pass`, `step`, `Piece::since` and `Store` of
native/core/sound.rs, `step` and `audit` of src/whole.js. Time in microseconds. The numbers here have no bound; the
program's have 64 bits and stop at the top of them, where the sound would be six million years long, so what is proven
of a gap and a place is true of the program for numbers below that. What is written is proven with its bounds: `put`
is the loop of `joined` and `claim` the one of the page, whatever the numbers say. -/
namespace Waveglass.Whole

structure Head where
  run : Nat
  count : Nat
  first : Nat
  at_ : Nat

def Head.end_ (h : Head) : Nat := h.first + h.count

structure Step where
  gap : Nat
  about : Bool
  had : Nat
deriving DecidableEq

/-- How `b` follows `a`: natural subtraction stops at 0, as the program's does. -/
def step (a b : Head) (rate : Nat) : Step :=
  if a.run ≠ b.run then
    ⟨(b.at_ - b.count * 1000000 / rate - a.at_) * rate / 1000000, true, 0⟩
  else ⟨b.first - a.end_, false, min (a.end_ - b.first) b.count⟩

/-- What a block adds: silence for its gap, and what of it is new. -/
def adds (a b : Head) (rate : Nat) : Nat := (step a b rate).gap + (b.count - (step a b rate).had)

/-- Within a run the file ends at the number of the newest sample: whether a block is the next one, comes after a gap,
overlaps or came twice, no sample is counted twice and none is left out. -/
theorem in_its_place (a b : Head) (rate : Nat) (h : a.run = b.run) :
    a.end_ + adds a b rate = max a.end_ b.end_ := by
  simp only [adds, step, h, ne_eq, not_true_eq_false, ite_false, Head.end_]
  omega

/-- A gap is told exactly where samples are missing, and is as long as they are. -/
theorem gap_exact (a b : Head) (rate : Nat) (h : a.run = b.run) :
    (0 < (step a b rate).gap ↔ a.end_ < b.first) ∧
    (a.end_ ≤ b.first → a.end_ + (step a b rate).gap = b.first) := by
  simp only [step, h, ne_eq, not_true_eq_false, ite_false]
  omega

/-- The block with the next number is no gap. -/
theorem next_is_no_gap (a b : Head) (rate : Nat) (h : a.run = b.run) (n : b.first = a.end_) :
    step a b rate = ⟨0, false, 0⟩ := by
  simp only [step, h, ne_eq, not_true_eq_false, ite_false, n]
  simp

/-- The place of the newest sample after blocks of one run, in order. -/
def place (rate : Nat) : Head → List Head → Nat
  | a, [] => a.end_
  | a, b :: rest => place rate (if a.end_ < b.end_ then b else a) rest
/-- How long the file grows with them. -/
def grown (rate : Nat) : Head → List Head → Nat
  | _, [] => 0
  | a, b :: rest => adds a b rate + grown rate (if a.end_ < b.end_ then b else a) rest

/-- However many blocks are lost, repeated or late, the file is as long as the sound was. -/
theorem right_length (rate : Nat) (a : Head) (bs : List Head) (h : ∀ b ∈ bs, b.run = a.run) :
    a.end_ + grown rate a bs = place rate a bs := by
  induction bs generalizing a with
  | nil => simp [grown, place]
  | cons b rest ih =>
    have hb : b.run = a.run := h b (List.mem_cons_self ..)
    have one := in_its_place a b rate hb.symm
    simp only [grown, place]
    by_cases c : a.end_ < b.end_
    · have := ih b (fun x hx => (h x (List.mem_cons_of_mem _ hx)).trans hb.symm)
      simp only [c, ite_true]; omega
    · have := ih a (fun x hx => h x (List.mem_cons_of_mem _ hx))
      simp only [c, ite_false]; omega

/-- A recording without a mark: at no block a gap, and at none another run. -/
def exact (rate : Nat) : Head → List Head → Prop
  | _, [] => True
  | a, b :: rest => (step a b rate).gap = 0 ∧ (step a b rate).about = false ∧ exact rate (if a.end_ < b.end_ then b else a) rest

/-- Another run is marked whatever the clocks say. -/
theorem another_run_is_marked (a b : Head) (rate : Nat) (h : a.run ≠ b.run) : (step a b rate).about = true := by
  simp only [step, h, ne_eq, not_false_eq_true, ite_true]

/-- So a recording without a mark is of one run, and as long as the sound up to its last block. -/
theorem exact_is_whole (rate : Nat) (a : Head) (bs : List Head) (h : exact rate a bs) :
    (∀ b ∈ bs, b.run = a.run) ∧ a.end_ + grown rate a bs = place rate a bs := by
  have one : ∀ b ∈ bs, b.run = a.run := by
    induction bs generalizing a with
    | nil => intro b hb; cases hb
    | cons b rest ih =>
      obtain ⟨_, about, more⟩ := h
      have hb : a.run = b.run := Decidable.byContradiction fun c => by
        rw [another_run_is_marked a b rate c] at about; cases about
      have hn : (if a.end_ < b.end_ then b else a).run = a.run := by
        split
        · exact hb.symm
        · rfl
      intro x hx
      cases hx with
      | head => exact hb.symm
      | tail _ hx => exact (ih _ more x hx).trans hn
  exact ⟨one, right_length rate a bs one⟩

/-- `joined`: how long the file is and how much of it is silence, after a block with `gap` missing before it and `new`
samples. The reader wants `most` samples; `long` of silence are written at most, and a gap over it is only told. -/
def put (most long : Nat) (s : Nat × Nat) (b : Nat × Nat) : Nat × Nat :=
  let gap := min b.1 (most - s.1)
  let w := if s.2 + gap ≤ long then gap else 0
  (s.1 + w + min b.2 (most - (s.1 + w)), s.2 + w)

theorem put_one (most long : Nat) (s b : Nat × Nat) (h : s.1 ≤ most ∧ s.2 ≤ long) :
    (put most long s b).1 ≤ most ∧ (put most long s b).2 ≤ long ∧
    (put most long s b).1 + s.2 ≤ s.1 + b.2 + (put most long s b).2 := by
  simp only [put]
  split <;> omega

/-- Whatever the heads claim, the file is no longer than the reader wants, and no longer than what came and `long`. -/
theorem put_bounded (most long : Nat) (bs : List (Nat × Nat)) (s : Nat × Nat) (h : s.1 ≤ most ∧ s.2 ≤ long) :
    (bs.foldl (put most long) s).1 ≤ most ∧ (bs.foldl (put most long) s).2 ≤ long ∧
    (bs.foldl (put most long) s).1 + s.2 ≤ s.1 + (bs.map (·.2)).sum + (bs.foldl (put most long) s).2 := by
  induction bs generalizing s with
  | nil => simp only [List.foldl_nil, List.map_nil, List.sum_nil]; omega
  | cons b rest ih =>
    have one := put_one most long s b h
    have more := ih (put most long s b) ⟨one.1, one.2.1⟩
    simp only [List.foldl_cons, List.map_cons, List.sum_cons]
    omega

/-- Within the bounds nothing is cut: silence of the gap's length, and all that is new. -/
theorem put_all (most long : Nat) (s b : Nat × Nat) (h : s.1 + b.1 + b.2 ≤ most) (l : s.2 + b.1 ≤ long) :
    put most long s b = (s.1 + b.1 + b.2, s.2 + b.1) := by
  have g : min b.1 (most - s.1) = b.1 := by omega
  have n : min b.2 (most - (s.1 + b.1)) = b.2 := by omega
  simp only [put, g, l, n, ite_true]

/-- The page: what may still be missing, and the silence so far, after a block that came `passed` samples of time after
the one before, claims a gap and brings `new` samples. -/
def claim (slack : Nat) (s : Nat × Nat) (b : Nat × Nat × Nat) : Nat × Nat :=
  let gap := min b.2.1 (min (b.1 + slack) (s.1 + b.1))
  let rest := s.1 + b.1 - gap
  (max (min rest slack) (rest - b.2.2), s.2 + gap)

/-- However many blocks claim however much, all silence is no longer than the time that passed and what was spare. -/
theorem claim_bounded (slack : Nat) (bs : List (Nat × Nat × Nat)) (s : Nat × Nat) :
    (bs.foldl (claim slack) s).1 + (bs.foldl (claim slack) s).2 ≤ s.1 + s.2 + (bs.map (·.1)).sum := by
  induction bs generalizing s with
  | nil => simp
  | cons b rest ih =>
    have one : (claim slack s b).1 + (claim slack s b).2 ≤ s.1 + s.2 + b.1 := by simp only [claim]; omega
    have more := ih (claim slack s b)
    simp only [List.foldl_cons, List.map_cons, List.sum_cons]
    omega

/-- Samples at the rate `r` that nobody made sound of, as samples of a sound at the rate `s`: what is less than one
is kept for the next time. -/
def pass (s r : Nat) (at_ : Nat × Nat) (n : Nat) : Nat × Nat :=
  (at_.1 + (at_.2 + n * s) / r, (at_.2 + n * s) % r)

/-- However the samples came, together they are the sound they would have been: nothing is rounded away. -/
theorem pass_exact (s r : Nat) (at_ : Nat × Nat) (ns : List Nat) :
    (ns.foldl (pass s r) at_).1 * r + (ns.foldl (pass s r) at_).2 = at_.1 * r + at_.2 + ns.sum * s := by
  induction ns generalizing at_ with
  | nil => simp
  | cons n rest ih =>
    have one : (pass s r at_ n).1 * r + (pass s r at_ n).2 = at_.1 * r + at_.2 + n * s := by
      have := Nat.div_add_mod (at_.2 + n * s) r
      simp only [pass, Nat.add_mul]
      rw [Nat.mul_comm r] at this
      omega
    simp only [List.foldl_cons, List.sum_cons, Nat.add_mul]
    rw [ih, one]; omega

/-- What of a piece from `first` to `last` a listener may have who began at `from_`. -/
def since (first last from_ : Nat) : Nat × Nat := (max first from_, last - max first from_)

/-- Nothing from before they began, and nothing they did not ask for. -/
theorem since_bound (first last from_ n : Nat)
    (h : (since first last from_).1 ≤ n ∧ n < (since first last from_).1 + (since first last from_).2) :
    from_ ≤ n ∧ first ≤ n ∧ n < last := by
  simp only [since] at h; omega

/-- The store after a block of `n`: the oldest go while it is over its room. The newest is the last. -/
def drop (room : Nat) : List Nat → List Nat
  | [] => []
  | x :: rest => if room < (x :: rest).sum then drop room rest else x :: rest

theorem bounded (room : Nat) (q : List Nat) : (drop room q).sum ≤ room := by
  induction q with
  | nil => simp [drop]
  | cons x rest ih => unfold drop; split <;> omega

/-- What stays is the newest, with nothing left out between. -/
theorem newest (room : Nat) (q : List Nat) : drop room q <:+ q := by
  induction q with
  | nil => simp [drop]
  | cons x rest ih =>
    unfold drop; split
    · exact ih.trans (List.suffix_cons ..)
    · exact List.suffix_refl _

/-- What the page counts while it writes a file (`account` of src/whole.js): the parts, whether anything was lost or did
not follow by its number, the run, and the number the next sample has to have. -/
structure Account where
  parts : Nat
  lost : Bool
  run : Nat
  next : Nat

/-- A block is written: the first one begins the part, each other one has to go on where the last one ended. -/
def write (s : Account) (b : Head) : Account :=
  if s.parts = 0 then ⟨1, s.lost, b.run, b.end_⟩
  else ⟨s.parts, s.lost || decide (b.run ≠ s.run ∨ b.first ≠ s.next), b.run, b.end_⟩

/-- The one verdict: `stands` is the run and the number that the radio gave for the end. -/
def audit (s : Account) (stands : Option (Nat × Nat)) : Bool :=
  match stands with
  | none => false
  | some (run, first) => s.parts = 1 && !s.lost && run = s.run && decide (first ≤ s.next)

/-- What was lost once stays lost. -/
theorem lost_stays (bs : List Head) (s : Account) (h : (bs.foldl write s).lost = false) : s.lost = false := by
  induction bs generalizing s with
  | nil => exact h
  | cons b rest ih =>
    have := ih (write s b) h
    unfold write at this
    split at this
    · exact this
    · simp only [Bool.or_eq_false_iff] at this; exact this.1

/-- Every number from the one after `s` to the last one written is in some block of the run. -/
theorem written (bs : List Head) (s : Account) (p : s.parts ≠ 0) (h : (bs.foldl write s).lost = false) :
    (bs.foldl write s).run = s.run ∧ (bs.foldl write s).parts = s.parts ∧
    ∀ n, s.next ≤ n → n < (bs.foldl write s).next → ∃ b ∈ bs, b.run = s.run ∧ b.first ≤ n ∧ n < b.end_ := by
  induction bs generalizing s with
  | nil => exact ⟨rfl, rfl, fun n a b => absurd b (Nat.not_lt.mpr a)⟩
  | cons b rest ih =>
    have here := lost_stays rest (write s b) h
    have follows : b.run = s.run ∧ b.first = s.next := by
      simp only [write, p, ite_false, Bool.or_eq_false_iff, decide_eq_false_iff_not, not_or, Decidable.not_not] at here
      exact here.2
    have w : (write s b).parts = s.parts ∧ (write s b).run = b.run ∧ (write s b).next = b.end_ := by
      simp [write, p]
    have more := ih (write s b) (by rw [w.1]; exact p) h
    refine ⟨more.1.trans (w.2.1.trans follows.1), more.2.1.trans w.1, fun n low high => ?_⟩
    by_cases c : n < b.end_
    · exact ⟨b, List.mem_cons_self .., follows.1, by omega, c⟩
    · obtain ⟨x, hx, r, l, u⟩ := more.2.2 n (by rw [w.2.2]; omega) high
      exact ⟨x, List.mem_cons_of_mem _ hx, r.trans (w.2.1.trans follows.1), l, u⟩

/-- "Exact": from the first sample of the file to the number that the radio gave for the end, each one is in the file. -/
theorem audit_is_whole (a : Head) (bs : List Head) (run first : Nat)
    (h : audit ((a :: bs).foldl write ⟨0, false, 0, 0⟩) (some (run, first)) = true) :
    ∀ n, a.first ≤ n → n < first → ∃ b ∈ a :: bs, b.run = run ∧ b.first ≤ n ∧ n < b.end_ := by
  simp only [audit, Bool.and_eq_true, decide_eq_true_eq, Bool.not_eq_true'] at h
  obtain ⟨⟨⟨_, clean⟩, same⟩, far⟩ := h
  have w := written bs (write ⟨0, false, 0, 0⟩ a) (by simp [write]) clean
  have r : run = a.run := same.trans (w.1.trans (by simp [write]))
  have e : (write ⟨0, false, 0, 0⟩ a).next = a.end_ := by simp [write]
  have f : (write ⟨0, false, 0, 0⟩ a).run = a.run := by simp [write]
  simp only [List.foldl_cons] at far
  intro n low high
  by_cases c : n < a.end_
  · exact ⟨a, List.mem_cons_self .., r.symm, low, c⟩
  · obtain ⟨b, hb, br, l, u⟩ := w.2.2 n (by rw [e]; omega) (by omega)
    exact ⟨b, List.mem_cons_of_mem _ hb, br.trans (f.trans r.symm), l, u⟩

/-- An end that nobody confirmed is not proven, whatever the file holds. -/
theorem no_end_no_proof (s : Account) : audit s none = false := rfl

end Waveglass.Whole
