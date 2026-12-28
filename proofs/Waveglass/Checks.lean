import Waveglass.Fields

/-! The checks a row carries: `native/rhai/protocol/check/` of the burst decoder, each over the bits its
record's `over` names.

What is proven of each is what one wrong place does to it: the check a changed row makes is not the check
the row carried, so the receiver refuses it. For `crc`, `lfsr` and `parity` the place is one bit; for `xor`
and `sum` it is one unit, however many of its bits are wrong. Nothing is claimed of two places.

How the models stand to the Rust:

- `xorOf`, `sumOf` and `parityOf` fold as `xor.rs`, `sum.rs` and `parity.rs` do. Units are cut by `chunks`,
  the Rust `chunks`. A total is a `Nat`: that it stays inside a `u64` is assumed, not proven.
- `crcOf` and `digest` hold the register in a `BitVec w`, where the Rust has a `u64` and a mask. The two are
  the same as long as `init`, `poly`, `xor`, `gen` and `key` have no bit above the width; that is assumed.
- `proof` then writes the number in the check's own order, and `whole` compares bits; `asked_differs` says
  that two numbers that fit the check are never written as the same bits.

Outside the model: the lookup of the covered bits, and a row that is wrong in the covered bits and in the
check it carries at once. -/
namespace Waveglass.Checks

open Waveglass.Fields

/-! ## Units -/

/-- Pieces of `w` from the start, the last piece what is left: the Rust `chunks`. A `w` of zero, where the
    Rust panics, gives nothing. -/
def chunks (w : Nat) (xs : List α) : List (List α) :=
  if _h : w = 0 ∨ xs = [] then [] else xs.take w :: chunks w (xs.drop w)
termination_by xs.length
decreasing_by
  have : 0 < xs.length := List.length_pos_iff.mpr (fun e => _h (Or.inr e))
  simp only [List.length_drop]; omega

theorem chunks_nil (w : Nat) : chunks w ([] : List α) = [] := by rw [chunks]; simp

theorem chunks_cons (w : Nat) (hw : 0 < w) (p xs : List α) (hp : p.length = w) :
    chunks w (p ++ xs) = p :: chunks w xs := by
  have hne : ¬ (w = 0 ∨ p ++ xs = []) := by
    intro h
    rcases h with h | h
    · omega
    · rw [(List.append_eq_nil_iff.mp h).1] at hp; simp at hp; omega
  rw [chunks, dite_eq_right hne, ← hp, List.take_left, List.drop_left]

/-- Whole units before a place do not move the units after it. -/
theorem chunks_append (w k : Nat) (hw : 0 < w) (a xs : List α) (ha : a.length = w * k) :
    chunks w (a ++ xs) = chunks w a ++ chunks w xs := by
  obtain ⟨ps, hp, rfl⟩ := pieces w k a ha
  clear ha
  induction ps with
  | nil => simp [chunks_nil]
  | cons p ps ih =>
    have hl := hp p (by simp)
    rw [List.flatten_cons, List.append_assoc, chunks_cons w hw p _ hl, chunks_cons w hw p _ hl,
      ih (fun q hq => hp q (by simp [hq])), List.cons_append]

/-- A unit in its place among whole units before it and anything after it. -/
theorem chunks_at (w k : Nat) (hw : 0 < w) (a u c : List α) (ha : a.length = w * k) (hu : u.length = w) :
    chunks w (a ++ (u ++ c)) = chunks w a ++ u :: chunks w c := by
  rw [chunks_append w k hw a _ ha, chunks_cons w hw u c hu]

/-- A fold whose every step keeps two states apart keeps them apart to its end. -/
theorem foldl_inj (f : β → α → β) (hf : ∀ s t x, f s x = f t x → s = t) (xs : List α) (s t : β)
    (h : xs.foldl f s = xs.foldl f t) : s = t := by
  induction xs generalizing s t with
  | nil => exact h
  | cons x xs ih => exact hf s t x (ih _ _ h)

/-- Two numbers that fit a check of `w` bits are written as different bits, in any order the check may have:
    what the theorems below say of the numbers holds of the bits `mod.rs::proof` compares. -/
theorem asked_differs (o : Order) (w m n : Nat) (hf : Fits o w) (hm : m < 2 ^ w) (hn : n < 2 ^ w)
    (hne : m ≠ n) : ordered o (written m w) ≠ ordered o (written n w) := by
  intro h
  have h1 := congrArg (fun bits => read (ordered o bits)) h
  simp only [read_ordered o _ w hf, Nat.mod_eq_of_lt hm, Nat.mod_eq_of_lt hn] at h1
  exact hne h1

/-! ## The exclusive or -/

/-- `xor.rs::of`: the exclusive or of the units and of `start`. -/
def xorOf (w start : Nat) (row : List Bool) : Nat :=
  (chunks w row).foldl (fun n u => n ^^^ read u) start

theorem xor_cancel (a b c : Nat) (h : a ^^^ c = b ^^^ c) : a = b := by
  have := congrArg (· ^^^ c) h
  simpa [Nat.xor_assoc, Nat.xor_self] using this

theorem xor_fold (us : List (List Bool)) (s : Nat) :
    us.foldl (fun n u => n ^^^ read u) s = s ^^^ us.foldl (fun n u => n ^^^ read u) 0 := by
  induction us generalizing s with
  | nil => simp
  | cons u us ih => rw [List.foldl_cons, List.foldl_cons, ih, ih (0 ^^^ read u)]; simp [Nat.xor_assoc]

/-- The exclusive or of whole units fits one unit, where the constant does. -/
theorem xorOf_lt (w k start : Nat) (hs : start < 2 ^ w) (row : List Bool)
    (hr : row.length = w * k) : xorOf w start row < 2 ^ w := by
  rcases Nat.eq_zero_or_pos w with rfl | hw
  · unfold xorOf; rw [chunks]; simpa using hs
  obtain ⟨ps, hp, rfl⟩ := pieces w k row hr
  clear hr
  unfold xorOf
  induction ps generalizing start with
  | nil => simpa [chunks_nil] using hs
  | cons p ps ih =>
    have hl := hp p (by simp)
    rw [List.flatten_cons, chunks_cons w hw p _ hl, List.foldl_cons]
    exact ih _ (Nat.xor_lt_two_pow hs (hl ▸ read_lt p)) (fun q hq => hp q (by simp [hq]))

/-- **A row with its own exclusive or after it folds to the constant**: to `start`, which is nothing for a
    record that states no `xor`. -/
theorem xor_own (w k start : Nat) (hw : 0 < w) (hs : start < 2 ^ w) (row : List Bool)
    (hr : row.length = w * k) : xorOf w 0 (row ++ written (xorOf w start row) w) = start := by
  have hlt := xorOf_lt w k start hs row hr
  have he := chunks_at w k hw row (written (xorOf w start row) w) [] hr (written_length _ _)
  rw [List.append_nil, chunks_nil] at he
  rw [xorOf, he, List.foldl_append, List.foldl_cons, List.foldl_nil, read_written,
    Nat.mod_eq_of_lt hlt, xorOf, xor_fold _ start, Nat.xor_comm start, ← Nat.xor_assoc, Nat.xor_self,
    Nat.zero_xor]

/-- **One changed unit changes the exclusive or**, whatever stands before and after it. -/
theorem xor_changed (w k start : Nat) (hw : 0 < w) (a u v c : List Bool) (ha : a.length = w * k)
    (hu : u.length = w) (hv : v.length = w) (hne : u ≠ v) :
    xorOf w start (a ++ (u ++ c)) ≠ xorOf w start (a ++ (v ++ c)) := by
  intro h
  unfold xorOf at h
  rw [chunks_at w k hw a u c ha hu, chunks_at w k hw a v c ha hv, List.foldl_append, List.foldl_append,
    List.foldl_cons, List.foldl_cons] at h
  have h1 := foldl_inj _ (fun s t x => xor_cancel s t (read x)) _ _ _ h
  rw [Nat.xor_comm _ (read u), Nat.xor_comm _ (read v)] at h1
  exact hne (read_inj u v (by rw [hu, hv]) (xor_cancel _ _ _ h1))

/-! ## Parity -/

/-- `parity.rs::of`, a `Bool` where the Rust has zero or one. -/
def parityOf (odd : Bool) (row : List Bool) : Bool := row.foldl (fun n b => n ^^ b) odd

theorem parity_fold (row : List Bool) (s : Bool) : parityOf s row = (s ^^ parityOf false row) := by
  unfold parityOf
  induction row generalizing s with
  | nil => simp
  | cons b row ih => rw [List.foldl_cons, List.foldl_cons, ih, ih (false ^^ b)]; simp

/-- It is what its name says: whether the ones are odd in number, turned about with `odd`. -/
theorem parity_counts (odd : Bool) (row : List Bool) :
    parityOf odd row = (odd ^^ decide (row.count true % 2 = 1)) := by
  induction row generalizing odd with
  | nil => simp [parityOf]
  | cons b row ih =>
    show parityOf (odd ^^ b) row = _
    rw [ih]
    cases b
    · simp
    · rw [List.count_cons_self]
      rcases Nat.mod_two_eq_zero_or_one (row.count true) with h | h
      · have : (row.count true + 1) % 2 = 1 := by omega
        simp [h, this]
      · have : (row.count true + 1) % 2 = 0 := by omega
        simp [h, this]

/-- The ones of a row and of its own parity bit are even in number, or with `odd` odd. -/
theorem parity_own (odd : Bool) (row : List Bool) :
    parityOf false (row ++ [parityOf odd row]) = odd := by
  have h : parityOf false (row ++ [parityOf odd row]) = (parityOf false row ^^ parityOf odd row) := by
    simp [parityOf]
  rw [h, parity_fold row odd]
  cases odd <;> cases parityOf false row <;> rfl

/-- **Any one covered bit turned about turns the parity about.** -/
theorem parity_flips (odd : Bool) (a c : List Bool) (b : Bool) :
    parityOf odd (a ++ (!b) :: c) = !parityOf odd (a ++ b :: c) := by
  have h : ∀ x, parityOf odd (a ++ x :: c) = parityOf (parityOf odd a ^^ x) c := by
    intro x; simp [parityOf]
  rw [h, h, parity_fold c, parity_fold c (parityOf odd a ^^ b)]
  cases parityOf odd a <;> cases b <;> cases parityOf false c <;> rfl

/-! ## The sum -/

/-- The total of `sum.rs::of`: `add`, and the number of every unit in the check's order. -/
def total (o : Order) (unit add : Nat) (row : List Bool) : Nat :=
  (chunks unit row).foldl (fun n u => n + read (ordered o u)) add

/-- What `minus` makes of a total: `wrapping_neg` of a `u64`. -/
def negated (t : Nat) : Nat := (2 ^ 64 - t % 2 ^ 64) % 2 ^ 64

/-- `sum.rs::of`: the total, or with `minus` its negative, in `w` bits (`& (2^w - 1)`, which is `% 2^w`). -/
def sumOf (minus : Bool) (o : Order) (w unit add : Nat) (row : List Bool) : Nat :=
  (if minus then negated (total o unit add row) else total o unit add row) % 2 ^ w

theorem negated_add (w t : Nat) (hw : w ≤ 64) : (t + negated t) % 2 ^ w = 0 := by
  have hd : 2 ^ w ∣ 2 ^ 64 := Nat.pow_dvd_pow 2 hw
  rw [← Nat.mod_mod_of_dvd _ hd]
  have : (t + negated t) % 2 ^ 64 = 0 := by unfold negated; omega
  rw [this]; exact Nat.zero_mod _

/-- **With `minus` it comes to nothing**: the total and the check are together 0 modulo `2 ^ w`. -/
theorem sum_minus (o : Order) (w unit add : Nat) (row : List Bool) (hw : w ≤ 64) :
    (total o unit add row + sumOf true o w unit add row) % 2 ^ w = 0 := by
  rw [sumOf, ite_eq_left rfl, Nat.add_mod_mod]
  exact negated_add w _ hw

theorem mod_cancel (a b c m : Nat) (h : (a + c) % m = (b + c) % m) : a % m = b % m := by
  have h' : ((a : Int) + c) % m = ((b : Int) + c) % m := by exact_mod_cast h
  exact_mod_cast (Int.emod_add_cancel_right (c : Int)).mp h'

theorem fold_sum (o : Order) (us : List (List Bool)) (s : Nat) :
    us.foldl (fun n u => n + read (ordered o u)) s
      = s + us.foldl (fun n u => n + read (ordered o u)) 0 := by
  induction us generalizing s with
  | nil => simp
  | cons u us ih => rw [List.foldl_cons, List.foldl_cons, ih, ih (0 + _)]; omega

/-- **A unit changed by an amount that is not 0 modulo `2 ^ w` changes the sum**, with `minus` and without. -/
theorem sum_changed (minus : Bool) (o : Order) (w unit add k : Nat) (hw : w ≤ 64) (hu0 : 0 < unit)
    (a u v c : List Bool) (ha : a.length = unit * k) (hu : u.length = unit) (hv : v.length = unit)
    (hne : read (ordered o u) % 2 ^ w ≠ read (ordered o v) % 2 ^ w) :
    sumOf minus o w unit add (a ++ (u ++ c)) ≠ sumOf minus o w unit add (a ++ (v ++ c)) := by
  intro h
  apply hne
  have key : total o unit add (a ++ (u ++ c)) % 2 ^ w = total o unit add (a ++ (v ++ c)) % 2 ^ w := by
    cases minus with
    | false => simpa [sumOf] using h
    | true =>
      simp only [sumOf, ite_true] at h
      apply mod_cancel _ _ (negated (total o unit add (a ++ (u ++ c))))
      rw [negated_add w _ hw, Nat.add_mod, h, ← Nat.add_mod, negated_add w _ hw]
  unfold total at key
  rw [chunks_at unit k hu0 a u c ha hu, chunks_at unit k hu0 a v c ha hv, List.foldl_append,
    List.foldl_append, List.foldl_cons, List.foldl_cons, fold_sum o (chunks unit c),
    fold_sum o (chunks unit c) (_ + read (ordered o v))] at key
  have h1 := mod_cancel _ _ _ _ key
  rw [Nat.add_comm _ (read (ordered o u)), Nat.add_comm _ (read (ordered o v))] at h1
  exact mod_cancel _ _ _ _ h1

theorem ordered_length (o : Order) (bits : List Bool) (h : Fits o bits.length) :
    (ordered o bits).length = bits.length := by
  cases o with
  | plain => rfl
  | lsb => exact List.length_reverse
  | little =>
    obtain ⟨k, hk⟩ := h
    obtain ⟨ps, hp, rfl⟩ := pieces 8 k bits hk
    have h1 := rchunks_flatten 8 (by decide) ps.reverse (fun p hm => hp p (List.mem_reverse.mp hm))
    rw [List.reverse_reverse] at h1
    simp only [ordered, h1, List.length_flatten, List.map_reverse, List.sum_reverse]

/-- So where a unit is no wider than the sum, any other unit in its place is found. -/
theorem sum_finds_unit (minus : Bool) (o : Order) (w unit add k : Nat) (hw : w ≤ 64) (hu0 : 0 < unit)
    (huw : unit ≤ w) (hf : Fits o unit) (a u v c : List Bool) (ha : a.length = unit * k)
    (hu : u.length = unit) (hv : v.length = unit) (hne : u ≠ v) :
    sumOf minus o w unit add (a ++ (u ++ c)) ≠ sumOf minus o w unit add (a ++ (v ++ c)) := by
  have fu : Fits o u.length := by rw [hu]; exact hf
  have fv : Fits o v.length := by rw [hv]; exact hf
  have lu := ordered_length o u fu
  have lv := ordered_length o v fv
  have hp : 2 ^ unit ≤ 2 ^ w := Nat.pow_le_pow_right (by decide) huw
  have ru := read_lt (ordered o u)
  have rv := read_lt (ordered o v)
  rw [lu, hu] at ru
  rw [lv, hv] at rv
  apply sum_changed minus o w unit add k hw hu0 a u v c ha hu hv
  rw [Nat.mod_eq_of_lt (by omega), Nat.mod_eq_of_lt (by omega)]
  intro h
  have he := congrArg (ordered o) (read_inj _ _ (by rw [lu, lv, hu, hv]) h)
  rw [ordered_twice o u fu, ordered_twice o v fv] at he
  exact hne he

/-! ## The remainder of a division -/

/-- One bit of `crc.rs::of`: the register goes up by one, and where the bit that fell out is not the bit
    that came, the polynomial over it. -/
def step (poly left : BitVec w) (b : Bool) : BitVec w :=
  (left <<< 1) ^^^ (if left.msb != b then poly else 0#w)

theorem step_low (hw : 0 < w) (poly left : BitVec w) (b : Bool) (hp : poly.getLsbD 0 = true) :
    (step poly left b).getLsbD 0 = (left.msb != b) := by
  unfold step
  cases h : (left.msb != b) <;> simp [hp, hw]

/-- **A step keeps two registers apart**, for a polynomial whose lowest bit is one. -/
theorem step_inj (poly : BitVec w) (hp : poly.getLsbD 0 = true) (s t : BitVec w) (b : Bool)
    (h : step poly s b = step poly t b) : s = t := by
  rcases Nat.eq_zero_or_pos w with rfl | hw
  · exact Subsingleton.elim s t
  have hm : s.msb = t.msb := by
    have h0 := congrArg (fun r => r.getLsbD 0) h
    simp only [step_low hw poly _ b hp] at h0
    revert h0; cases s.msb <;> cases t.msb <;> cases b <;> decide
  unfold step at h
  rw [hm] at h
  have hs : s <<< 1 = t <<< 1 := (BitVec.xor_left_inj _).mp h
  apply BitVec.eq_of_getLsbD_eq
  intro i hi
  by_cases hl : i = w - 1
  · subst hl
    rw [BitVec.msb_eq_getLsbD_last, BitVec.msb_eq_getLsbD_last] at hm; exact hm
  · have h1 := congrArg (fun r => r.getLsbD (i + 1)) hs
    have : i + 1 < w := by omega
    rw [BitVec.getLsbD_eq_getElem hi, BitVec.getLsbD_eq_getElem hi]
    simpa [BitVec.getLsbD_shiftLeft, this] using h1

/-- A step tells a zero from a one. -/
theorem step_bit (hw : 0 < w) (poly left : BitVec w) (b : Bool) (hp : poly.getLsbD 0 = true) :
    step poly left b ≠ step poly left (!b) := by
  intro h
  have h0 := congrArg (fun r => r.getLsbD 0) h
  simp only [step_low hw poly _ _ hp] at h0
  revert h0; cases left.msb <;> cases b <;> decide

/-- The bits of a reflected check: each byte from its lowest bit, a last short piece too. -/
def turned (row : List Bool) : List Bool := (chunks 8 row).flatMap List.reverse

/-- `crc.rs::of`: the covered bits, turned with `reflect`, then `pad` zeros, from `init`; at the end the
    register turned about with `reflect`, and `last` over it. -/
def crcOf (poly init last : BitVec w) (pad : Nat) (reflect : Bool) (row : List Bool) : BitVec w :=
  let left := ((if reflect then turned row else row) ++ List.replicate pad false).foldl (step poly) init
  (if reflect then left.reverse else left) ^^^ last

/-- Turning the bytes moves a bit to one other place, and that place does not depend on the bit. -/
theorem turned_at (n : Nat) (a c : List Bool) (hn : a.length ≤ n) :
    ∃ a' c', ∀ b, turned (a ++ b :: c) = a' ++ b :: c' := by
  induction n using Nat.strongRecOn generalizing a with
  | _ n ih =>
    have open1 : ∀ xs : List Bool, xs ≠ [] →
        turned xs = (xs.take 8).reverse ++ turned (xs.drop 8) := by
      intro xs hx
      have hne : ¬ (8 = 0 ∨ xs = []) := by simp [hx]
      rw [turned, chunks, dite_eq_right hne, List.flatMap_cons]; rfl
    by_cases ha : a.length < 8
    · obtain ⟨m, hm⟩ : ∃ m, 8 - a.length = m + 1 := ⟨7 - a.length, by omega⟩
      refine ⟨(c.take m).reverse, a.reverse ++ turned (c.drop m), fun b => ?_⟩
      rw [open1 _ (by simp), List.take_append, List.drop_append, List.take_of_length_le (by omega),
        List.drop_eq_nil_of_le (by omega), hm]
      simp
    · obtain ⟨a', c', h⟩ := ih (n - 8) (by omega) (a.drop 8) (by rw [List.length_drop]; omega)
      refine ⟨(a.take 8).reverse ++ a', c', fun b => ?_⟩
      rw [open1 _ (by simp), List.take_append_of_le_length (by omega),
        List.drop_append_of_le_length (by omega), h, List.append_assoc]

/-- **Any one covered bit turned about changes the remainder**, reflected or not, padded or not, for a
    polynomial whose lowest bit is one. -/
theorem crc_changed (hw : 0 < w) (poly init last : BitVec w) (hp : poly.getLsbD 0 = true) (pad : Nat)
    (reflect : Bool) (a c : List Bool) (b : Bool) :
    crcOf poly init last pad reflect (a ++ b :: c) ≠ crcOf poly init last pad reflect (a ++ (!b) :: c) := by
  have core : ∀ a c : List Bool,
      (a ++ b :: c).foldl (step poly) init ≠ (a ++ (!b) :: c).foldl (step poly) init := by
    intro a c h
    rw [List.foldl_append, List.foldl_append, List.foldl_cons, List.foldl_cons] at h
    exact step_bit hw poly _ b hp (foldl_inj _ (fun s t x => step_inj poly hp s t x) _ _ _ h)
  intro h
  unfold crcOf at h
  have h1 := (BitVec.xor_left_inj _).mp h
  cases reflect with
  | false =>
    simp only [Bool.false_eq_true, ite_false, List.append_assoc, List.cons_append] at h1
    exact core _ _ h1
  | true =>
    obtain ⟨a', c', ht⟩ := turned_at a.length a c (Nat.le_refl _)
    simp only [ite_true, ht, List.append_assoc, List.cons_append] at h1
    have h2 := congrArg BitVec.reverse h1
    rw [BitVec.reverse_reverse_eq, BitVec.reverse_reverse_eq] at h2
    exact core _ _ h2

/-! ## The digest of a shift register -/

/-- The next key of `lfsr.rs::of`: down by one, with the generator over it when a one fell out. -/
def next (g key : BitVec w) : BitVec w := (key >>> 1) ^^^ (if key.getLsbD 0 then g else 0#w)

/-- The loop of `lfsr.rs::of` over the bits in the order they are taken: the digest gets the key of each
    bit that is a one. -/
def digest (g : BitVec w) : BitVec w → BitVec w → List Bool → BitVec w
  | _, sofar, [] => sofar
  | key, sofar, b :: row => digest g (next g key) (sofar ^^^ (if b then key else 0#w)) row

/-- `lfsr.rs::of`: with `last` the row is taken from its end. -/
def lfsrOf (g key start : BitVec w) (last : Bool) (row : List Bool) : BitVec w :=
  digest g key start (if last then row.reverse else row)

/-- **A key step keeps two keys apart**, for a generator whose top bit is one. -/
theorem next_inj (g : BitVec w) (hg : g.msb = true) (s t : BitVec w) (h : next g s = next g t) : s = t := by
  rcases Nat.eq_zero_or_pos w with rfl | hw
  · exact Subsingleton.elim s t
  have top : ∀ k : BitVec w, (next g k).getLsbD (w - 1) = k.getLsbD 0 := by
    intro k
    rw [BitVec.msb_eq_getLsbD_last] at hg
    have : k.getLsbD (1 + (w - 1)) = false := BitVec.getLsbD_of_ge _ _ (by omega)
    unfold next
    cases h0 : k.getLsbD 0 <;> simp [hg, this]
  have hm : s.getLsbD 0 = t.getLsbD 0 := by rw [← top s, ← top t, h]
  unfold next at h
  rw [hm] at h
  have hs : s >>> 1 = t >>> 1 := (BitVec.xor_left_inj _).mp h
  apply BitVec.eq_of_getLsbD_eq
  intro i _
  cases i with
  | zero => exact hm
  | succ i =>
    have h1 := congrArg (fun r => r.getLsbD i) hs
    simpa [BitVec.getLsbD_ushiftRight, Nat.add_comm] using h1

/-- So a key that is something never becomes nothing. -/
theorem next_ne_zero (g : BitVec w) (hg : g.msb = true) (key : BitVec w) (hk : key ≠ 0#w) :
    next g key ≠ 0#w := by
  intro h
  apply hk
  apply next_inj g hg
  rw [h]; simp [next]

theorem digest_inj (g : BitVec w) (row : List Bool) (key s t : BitVec w)
    (h : digest g key s row = digest g key t row) : s = t := by
  induction row generalizing key s t with
  | nil => exact h
  | cons b row ih => exact (BitVec.xor_left_inj _).mp (ih _ _ _ h)

theorem digest_changed (g : BitVec w) (hg : g.msb = true) (a c : List Bool) (b : Bool)
    (key s : BitVec w) (hk : key ≠ 0#w) :
    digest g key s (a ++ b :: c) ≠ digest g key s (a ++ (!b) :: c) := by
  induction a generalizing key s with
  | nil =>
    intro h
    have h1 := (BitVec.xor_right_inj _).mp (digest_inj g c _ _ _ h)
    cases b
    · exact hk (by simpa using h1.symm)
    · exact hk (by simpa using h1)
  | cons x a ih => exact ih _ _ (next_ne_zero g hg key hk)

/-- **Any one covered bit turned about changes the digest**, from either end, for a generator whose top bit
    is one and a first key that is not zero. -/
theorem lfsr_changed (g key start : BitVec w) (hg : g.msb = true) (hk : key ≠ 0#w) (last : Bool)
    (a c : List Bool) (b : Bool) :
    lfsrOf g key start last (a ++ b :: c) ≠ lfsrOf g key start last (a ++ (!b) :: c) := by
  cases last with
  | false => exact digest_changed g hg a c b key start hk
  | true =>
    simp only [lfsrOf, ite_true, List.reverse_append, List.reverse_cons, List.append_assoc,
      List.cons_append, List.nil_append]
    exact digest_changed g hg _ _ b key start hk

/-! ## The models against the published values

The same numbers the Rust tests state, so that a model that drifted from the code would not build. -/

/-- CRC-16/KERMIT and CRC-16/CCITT-FALSE of "123456789", 0x2189 and 0x29b1. -/
theorem crc_published :
    let row := written 0x313233343536373839 72
    crcOf 0x1021#16 0#16 0#16 0 true row = 0x2189#16 ∧
      crcOf 0x1021#16 0xffff#16 0#16 0 false row = 0x29b1#16 := by
  decide +kernel

/-- The keys f1, e0, 70, 38 of the generator 98, from both ends. -/
theorem lfsr_by_hand :
    lfsrOf 0x98#8 0xf1#8 0#8 false (written 0b1100 4) = 0x11#8 ∧
      lfsrOf 0x98#8 0xf1#8 0#8 true (written 0b1100 4) = 0x48#8 := by
  decide +kernel

/-- The bytes 12, 34 and f0: their exclusive or, their sum, and what brings the sum to nothing. -/
theorem units_by_hand :
    let row := written 0x1234f0 24
    xorOf 8 0 row = 0xd6 ∧ sumOf false .plain 8 8 0 row = 0x36 ∧ sumOf true .plain 8 8 0 row = 0xca ∧
      sumOf false .lsb 8 8 0 row = 0x83 := by
  decide +kernel

end Waveglass.Checks
