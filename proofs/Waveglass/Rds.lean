/-! The check word of an RDS block: `remainder` and `block` of native/rds_code.rs. -/
namespace Waveglass.Rds

abbrev Word := BitVec 26

/-- One step of the division: when bit `i` stands, the generator is taken away under it. -/
def step (w : Word) (i : Nat) : Word := if w.getLsbD i then w ^^^ (0x5B9#26 <<< (i - 10)) else w

/-- The bits the division goes through, from the top. -/
def down : List Nat := (List.range 16).map (25 - ·)

/-- The remainder: below bit 10 after sixteen steps. -/
def remainder (w : Word) : Word := down.foldl step w

theorem step_xor (a b : Word) (i : Nat) : step (a ^^^ b) i = step a i ^^^ step b i := by
  unfold step
  rw [BitVec.getLsbD_xor]
  have twice (s : Word) : a ^^^ b = a ^^^ s ^^^ (b ^^^ s) := by
    rw [show a ^^^ s ^^^ (b ^^^ s) = a ^^^ b ^^^ (s ^^^ s) by ac_rfl, BitVec.xor_self, BitVec.xor_zero]
  cases a.getLsbD i <;> cases b.getLsbD i
  · rfl
  · simp; ac_rfl
  · simp; ac_rfl
  · exact twice _

theorem fold_xor (l : List Nat) (a b : Word) :
    l.foldl step (a ^^^ b) = l.foldl step a ^^^ l.foldl step b := by
  induction l generalizing a b with
  | nil => rfl
  | cons i l ih => simp only [List.foldl_cons, step_xor, ih]

/-- The remainder of a sum is the sum of the remainders. -/
theorem remainder_xor (a b : Word) : remainder (a ^^^ b) = remainder a ^^^ remainder b :=
  fold_xor down a b

/-- No bit of `w` stands at `n` or above. -/
def Below (w : Word) (n : Nat) : Prop := ∀ j, n ≤ j → w.getLsbD j = false

/-- The generator under bit `i` has its top bit there. -/
theorem top : ∀ i : Fin 26, 10 ≤ i.val → ∀ j : Fin 26, i.val ≤ j.val →
    (0x5B9#26 <<< (i.val - 10)).getLsbD j.val = decide (j.val = i.val) := by decide

theorem step_clears (w : Word) (i : Nat) (hi : 10 ≤ i) (hi' : i < 26) (h : Below w (i + 1)) :
    Below (step w i) i := by
  intro j hj
  by_cases big : 26 ≤ j
  · exact BitVec.getLsbD_of_ge _ _ big
  unfold step
  by_cases hb : w.getLsbD i = true
  · have t := top ⟨i, hi'⟩ hi ⟨j, by omega⟩ hj
    simp only [hb, ite_true, BitVec.getLsbD_xor, t]
    by_cases e : j = i
    · subst e; simp [hb]
    · simp [e, h j (by omega)]
  · simp only [hb]
    by_cases e : j = i
    · subst e; simpa using hb
    · simpa using h j (by omega)

/-- The remainder has ten bits. -/
theorem remainder_below (w : Word) : Below (remainder w) 10 := by
  have start : Below w 26 := fun j hj => BitVec.getLsbD_of_ge _ _ hj
  have go (n : Nat) (hn : n ≤ 16) : Below (((List.range n).map (25 - ·)).foldl step w) (26 - n) := by
    induction n with
    | zero => exact start
    | succ n ih =>
      rw [List.range_succ, List.map_append, List.foldl_append]
      have := step_clears _ (25 - n) (by omega) (by omega)
        (by rw [show 25 - n + 1 = 26 - n by omega]; exact ih (by omega))
      rw [show 26 - (n + 1) = 25 - n by omega]
      exact this
  exact go 16 (by omega)

theorem fold_low (l : List Nat) (hl : ∀ i ∈ l, 10 ≤ i) (w : Word) (h : Below w 10) :
    l.foldl step w = w := by
  induction l with
  | nil => rfl
  | cons i l ih =>
    have : step w i = w := by unfold step; simp [h i (hl i (by simp))]
    rw [List.foldl_cons, this]
    exact ih (fun j hj => hl j (by simp [hj]))

/-- What is under ten bits is its own remainder. -/
theorem remainder_low (w : Word) (h : Below w 10) : remainder w = w :=
  fold_low down (by decide) w h

/-- A block on the air, of a data word already moved up by ten bits. -/
def block (word offset : Word) : Word := word ^^^ (remainder word ^^^ offset)

/-- Whatever a station says, the remainder of each block is the offset of its place: that is what
a receiver finds the blocks by. -/
theorem block_leaves_offset (word offset : Word) (h : Below offset 10) :
    remainder (block word offset) = offset := by
  unfold block
  rw [remainder_xor, remainder_xor, remainder_low _ (remainder_below word), remainder_low _ h, ← BitVec.xor_assoc,
    BitVec.xor_self, BitVec.zero_xor]

end Waveglass.Rds
