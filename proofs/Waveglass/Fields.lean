/-! The numbers a row of bits is: `bits.rs` and the signs of `field.rs` in `native/rhai/protocol/`.

- `read` and `written` follow the functions of the same names step by step, over `Nat` where the Rust has
  `u64`. `read_lt` bounds the number by the bits read, so for up to 64 bits nothing is lost in a `u64`.
- `ordered` has the three branches of `bits.rs::ordered`; an `Order` stands for the record's `lsb` and
  `little`. The Rust `rchunks` is `rchunks` here: pieces from the end, the last one short.
- `signed` and `unsigned` follow the `signed` branch of `field.rs::value` and of `field.rs::bits`, over `Int`
  where the Rust has `i64`; `magnitude` and `sized` follow the `magnitude` branches.

Outside the model: decimal digits, scale, offset, and the one-bit field, which `value` reads as a truth
and never as a signed number. -/
namespace Waveglass.Fields

/-- The number bits are, the highest first: `n << 1 | b` for each bit. -/
def read (bits : List Bool) : Nat := bits.foldl (fun n b => n <<< 1 ||| b.toNat) 0

/-- The lowest `n` bits of a number, the highest first. -/
def written (v n : Nat) : List Bool := (List.range n).reverse.map v.testBit

/-- One step of `read` doubles and adds the bit. -/
theorem step_eq (n : Nat) (b : Bool) : n <<< 1 ||| b.toNat = 2 * n + b.toNat := by
  have h := Nat.two_pow_add_eq_or_of_lt (i := 1) (b := b.toNat) (by cases b <;> decide) n
  rw [Nat.shiftLeft_eq, Nat.mul_comm n]
  simpa using h.symm

theorem read_from (bits : List Bool) (s : Nat) :
    bits.foldl (fun n b => n <<< 1 ||| b.toNat) s = s * 2 ^ bits.length + read bits := by
  induction bits generalizing s with
  | nil => simp [read]
  | cons b bs ih =>
    rw [read, List.foldl_cons, List.foldl_cons, ih, ih (0 <<< 1 ||| b.toNat), step_eq, step_eq,
      List.length_cons, Nat.pow_succ, Nat.add_mul, Nat.add_mul]
    simp only [Nat.mul_zero, Nat.zero_mul, Nat.zero_add]
    rw [Nat.mul_comm 2 s, Nat.mul_assoc, Nat.mul_comm 2, Nat.add_assoc]

/-- The first bit weighs two to the number of bits after it. -/
theorem read_cons (b : Bool) (bs : List Bool) :
    read (b :: bs) = b.toNat * 2 ^ bs.length + read bs := by
  rw [read, List.foldl_cons, read_from, step_eq]; simp

/-- The number is below two to the number of its bits, so 64 bits fit a `u64`. -/
theorem read_lt (bs : List Bool) : read bs < 2 ^ bs.length := by
  induction bs with
  | nil => simp [read]
  | cons b bs ih =>
    rw [read_cons, List.length_cons, Nat.pow_succ]
    cases b <;> simp only [Bool.toNat_false, Bool.toNat_true] <;> omega

theorem written_length (v n : Nat) : (written v n).length = n := by simp [written]

theorem written_succ (v n : Nat) : written v (n + 1) = v.testBit n :: written v n := by
  simp [written, List.range_succ]

/-- **What is written is read.** Reading the `n` written bits of `v` gives `v` modulo `2 ^ n`. -/
theorem read_written (v n : Nat) : read (written v n) = v % 2 ^ n := by
  induction n with
  | zero => simp [written, read, Nat.mod_one]
  | succ n ih =>
    rw [written_succ, read_cons, written_length, ih, Nat.pow_succ, Nat.mod_mul, Nat.toNat_testBit,
      Nat.mul_comm, Nat.add_comm]

/-- Two rows of one length that are the same number are the same bits. -/
theorem read_inj (xs ys : List Bool) (hl : xs.length = ys.length) (h : read xs = read ys) : xs = ys := by
  induction xs generalizing ys with
  | nil => cases ys with
    | nil => rfl
    | cons _ _ => simp at hl
  | cons x xs ih => cases ys with
    | nil => simp at hl
    | cons y ys =>
      have hl' : xs.length = ys.length := by simpa using hl
      have hx := read_lt xs
      have hy := read_lt ys
      rw [read_cons, read_cons, hl'] at h
      rw [hl'] at hx
      cases x <;> cases y <;> simp only [Bool.toNat_false, Bool.toNat_true] at h
      · rw [ih ys hl' (by omega)]
      · omega
      · omega
      · rw [ih ys hl' (by omega)]

/-- **What is read is written.** The bits of the number a row is are the row. -/
theorem written_read (bs : List Bool) : written (read bs) bs.length = bs := by
  apply read_inj _ _ (written_length _ _)
  rw [read_written, Nat.mod_eq_of_lt (read_lt bs)]

/-! ## The order the bits are sent in -/

/-- Pieces of `w` from the end, the last piece what is left: the Rust `rchunks`. A `w` of zero, where the
    Rust panics, gives nothing. -/
def rchunks (w : Nat) (xs : List α) : List (List α) :=
  if _h : w = 0 ∨ xs = [] then []
  else xs.drop (xs.length - w) :: rchunks w (xs.take (xs.length - w))
termination_by xs.length
decreasing_by
  have : 0 < xs.length := List.length_pos_iff.mpr (fun e => _h (Or.inr e))
  simp only [List.length_take]; omega

/-- Pieces laid end to end and cut from the end are the pieces, the last one first. -/
theorem rchunks_flatten (w : Nat) (hw : 0 < w) (ps : List (List α)) (hp : ∀ p ∈ ps, p.length = w) :
    rchunks w ps.reverse.flatten = ps := by
  induction ps with
  | nil => rw [rchunks]; simp
  | cons p ps ih =>
    have hlen : p.length = w := hp p (by simp)
    have hne : ¬ (w = 0 ∨ (p :: ps).reverse.flatten = []) := by
      intro h
      rcases h with h | h
      · omega
      · have := congrArg List.length h
        simp only [List.reverse_cons, List.flatten_append, List.flatten_singleton, List.length_append,
          List.length_nil] at this
        omega
    have hsub : (p :: ps).reverse.flatten.length - w = ps.reverse.flatten.length := by
      simp only [List.reverse_cons, List.flatten_append, List.flatten_singleton, List.length_append]
      omega
    rw [rchunks, dite_eq_right hne, hsub]
    simp only [List.reverse_cons, List.flatten_append, List.flatten_singleton, List.drop_left,
      List.take_left]
    rw [ih (fun q hq => hp q (by simp [hq]))]

/-- A list of `k` times `w` is `k` pieces of `w` laid end to end. -/
theorem pieces (w k : Nat) (xs : List α) (h : xs.length = w * k) :
    ∃ ps : List (List α), (∀ p ∈ ps, p.length = w) ∧ ps.flatten = xs := by
  induction k generalizing xs with
  | zero => exact ⟨[], by simp, by simpa using (List.length_eq_zero_iff.mp (by simpa using h)).symm⟩
  | succ k ih =>
    rw [Nat.mul_succ] at h
    obtain ⟨ps, hp, hf⟩ := ih (xs.drop w) (by rw [List.length_drop]; omega)
    refine ⟨xs.take w :: ps, ?_, by rw [List.flatten_cons, hf, List.take_append_drop]⟩
    intro p hm
    rcases List.mem_cons.mp hm with rfl | hm
    · rw [List.length_take]; omega
    · exact hp p hm

/-- The order a field states: as it stands, the lowest bit first (`lsb`), the lowest byte first (`little`). -/
inductive Order where
  | plain
  | lsb
  | little

/-- The bits of a field in the order its number is written in. -/
def ordered : Order → List Bool → List Bool
  | .plain, bits => bits
  | .lsb, bits => bits.reverse
  | .little, bits => (rchunks 8 bits).flatten

/-- What `little` asks of a width: whole bytes. The other orders ask nothing. -/
def Fits : Order → Nat → Prop
  | .little, n => 8 ∣ n
  | _, _ => True

/-- **An order taken twice changes nothing**, for `little` on whole bytes. So the encoder may take the same
    step as the decoder. -/
theorem ordered_twice (o : Order) (bits : List Bool) (h : Fits o bits.length) :
    ordered o (ordered o bits) = bits := by
  cases o with
  | plain => rfl
  | lsb => exact List.reverse_reverse bits
  | little =>
    obtain ⟨k, hk⟩ := h
    obtain ⟨ps, hp, hf⟩ := pieces 8 k bits hk
    have hr : ∀ p ∈ ps.reverse, p.length = 8 := fun p hm => hp p (List.mem_reverse.mp hm)
    have h1 := rchunks_flatten 8 (by decide) ps.reverse hr
    rw [List.reverse_reverse] at h1
    show (rchunks 8 (rchunks 8 bits).flatten).flatten = bits
    rw [← hf, h1, rchunks_flatten 8 (by decide) ps hp]

/-- Whole bytes are needed: twelve bits taken twice in `little` order are not the twelve bits. -/
theorem little_needs_whole_bytes :
    ordered .little (ordered .little (written 1 12)) ≠ written 1 12 := by
  intro h
  have := congrArg read h
  simp [ordered, rchunks, written, read, List.range_succ, Nat.testBit] at this

/-- A field's number goes out in its order and comes back, modulo two to its width. -/
theorem read_ordered (o : Order) (v n : Nat) (h : Fits o n) :
    read (ordered o (ordered o (written v n))) = v % 2 ^ n := by
  rw [ordered_twice o _ (by rw [written_length]; exact h), read_written]

/-! ## Signs -/

/-- `field.rs::bits` of a `signed` number: `raw as u64 & (2^n - 1)`, which is `raw` modulo `2 ^ n`. -/
def unsigned (n : Nat) (v : Int) : Nat := (v % (2 ^ n : Nat)).toNat

/-- `field.rs::value` of a `signed` field: with the highest bit set, `2 ^ n` less. -/
def signed (n raw : Nat) : Int :=
  if raw >>> (n - 1) = 1 then (raw : Int) - (2 ^ n : Nat) else raw

/-- `field.rs::bits` of a `magnitude` number: a sign bit, then how much. -/
def sized (n : Nat) (v : Int) : Nat :=
  if v < 0 then ((2 ^ (n - 1) : Nat) - v).toNat else v.toNat

/-- `field.rs::value` of a `magnitude` field. -/
def magnitude (n raw : Nat) : Int :=
  if raw >>> (n - 1) = 1 then -((raw : Int) - (2 ^ (n - 1) : Nat)) else raw

theorem unsigned_lt (n : Nat) (v : Int) : unsigned n v < 2 ^ n := by
  have hp : 0 < 2 ^ n := Nat.two_pow_pos n
  have h1 := Int.emod_lt_of_pos v (b := ((2 ^ n : Nat) : Int)) (by omega)
  have h2 := Int.emod_nonneg v (b := ((2 ^ n : Nat) : Int)) (by omega)
  unfold unsigned; omega

/-- The highest of `m + 1` bits is set exactly from half the range up. -/
theorem high_bit (m raw : Nat) (h : raw < 2 * 2 ^ m) : raw >>> m = 1 ↔ 2 ^ m ≤ raw := by
  rw [Nat.shiftRight_eq_div_pow]
  constructor
  · intro e
    apply Nat.le_of_not_lt
    intro hlt
    rw [Nat.div_eq_of_lt hlt] at e
    exact absurd e (by decide)
  · intro hle
    exact Nat.div_eq_of_lt_le (by omega) (by omega)

/-- **Two's complement comes back.** Every number `field.rs::bits` lets into a signed field of `n` bits,
    from `-2^(n-1)` up to but without `2^(n-1)`, is read as itself. -/
theorem signed_unsigned (n : Nat) (hn : 0 < n) (v : Int)
    (lo : -((2 ^ (n - 1) : Nat) : Int) ≤ v) (hi : v < (2 ^ (n - 1) : Nat)) :
    signed n (unsigned n v) = v := by
  obtain ⟨m, rfl⟩ : ∃ m, n = m + 1 := ⟨n - 1, by omega⟩
  have hlt := unsigned_lt (m + 1) v
  have hp : 2 ^ (m + 1) = 2 * 2 ^ m := by rw [Nat.pow_succ, Nat.mul_comm]
  simp only [Nat.add_sub_cancel] at lo hi
  have hu : (unsigned (m + 1) v : Int) = if v < 0 then v + (2 ^ (m + 1) : Nat) else v := by
    unfold unsigned
    split
    · rw [← Int.add_emod_right, Int.emod_eq_of_lt (by omega) (by omega)]; omega
    · rw [Int.emod_eq_of_lt (by omega) (by omega)]; omega
  have hb := high_bit m (unsigned (m + 1) v) (by omega)
  unfold signed
  simp only [Nat.add_sub_cancel, hb]
  split at hu <;> split <;> omega

/-- **A sign and a size come back**, for every number `field.rs::bits` lets into such a field: from
    `1 - 2^(n-1)` up to but without `2^(n-1)`. -/
theorem magnitude_sized (n : Nat) (v : Int)
    (lo : 1 - ((2 ^ (n - 1) : Nat) : Int) ≤ v) (hi : v < (2 ^ (n - 1) : Nat)) :
    magnitude n (sized n v) = v := by
  have hb := high_bit (n - 1) (sized n v) (by unfold sized; split <;> omega)
  unfold magnitude
  simp only [hb]
  unfold sized
  split <;> split <;> omega

/-- The whole way of a signed field: into bits, in the order its maker sends them, and back. -/
theorem signed_field (o : Order) (n : Nat) (hn : 0 < n) (hf : Fits o n) (v : Int)
    (lo : -((2 ^ (n - 1) : Nat) : Int) ≤ v) (hi : v < (2 ^ (n - 1) : Nat)) :
    signed n (read (ordered o (ordered o (written (unsigned n v) n)))) = v := by
  rw [read_ordered o _ n hf, Nat.mod_eq_of_lt (unsigned_lt n v), signed_unsigned n hn v lo hi]

end Waveglass.Fields
