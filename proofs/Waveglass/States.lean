/-! Symbols of three states: `native/rhai/protocol/states.rs`.

An encoder chip sends each pin as two bits. `pair` and `state` follow the functions of the same names; the
Boolean `o` is the first bit of an open pin, so it stands for `line.open`: `false` for 01, `true` for 10.

- **Every pin comes back** (`state_pair`, `states_row`), and **nothing else is read**: what is read as pins is
  the bits of those pins (`pair_state`, `row_states`), so the fourth pair makes a row no word of the chip
  (`fourth`, `fourth_anywhere`) and so does half a pair.
- `value` and `places` are the number to the base `b` and its digits, as `number` and `written` make them. A
  `Digits` stands for a record's `digits` that the build lets through: each digit below the base is one state.
- **Every number comes back** (`number_written`), and **a row that is read is the row that number is written
  as** (`written_number`), whichever digit is first. So no two rows are one number.

Outside the model: the text of `tristate`, which is `states` itself with a letter a pin, and `u64`, which
holds three to the 16th, the most a field of 32 bits has. -/
namespace Waveglass.States

/-- What a pin is. -/
inductive State where
  | low
  | high
  | opened
deriving DecidableEq, Repr

/-- The two bits of a pin. -/
def pair (o : Bool) : State → Bool × Bool
  | .low => (false, false)
  | .high => (true, true)
  | .opened => (o, !o)

/-- The pin two bits are: the first of the three whose pair they are. -/
def state (o : Bool) (p : Bool × Bool) : Option State :=
  if pair o .low = p then some .low
  else if pair o .high = p then some .high
  else if pair o .opened = p then some .opened
  else none

theorem state_pair (o : Bool) (s : State) : state o (pair o s) = some s := by
  cases o <;> cases s <;> rfl

theorem pair_state (o : Bool) (p : Bool × Bool) (s : State) (h : state o p = some s) :
    pair o s = p := by
  obtain ⟨a, b⟩ := p
  cases o <;> cases a <;> cases b <;> cases s <;> revert h <;> decide

/-- The other mixed pair is no pin. -/
theorem fourth (o : Bool) : state o (!o, o) = none := by cases o <;> rfl

/-- It is the only one. -/
theorem fourth_only (o : Bool) (p : Bool × Bool) (h : state o p = none) : p = (!o, o) := by
  obtain ⟨a, b⟩ := p
  cases o <;> cases a <;> cases b <;> revert h <;> decide

/-- The bits of a row of pins. -/
def row (o : Bool) : List State → List Bool
  | [] => []
  | s :: ss => (pair o s).1 :: (pair o s).2 :: row o ss

/-- The pins of a row of bits, two at a time. -/
def states (o : Bool) : List Bool → Option (List State)
  | [] => some []
  | [_] => none
  | a :: b :: rest => (state o (a, b)).bind fun s => (states o rest).map (s :: ·)

theorem row_length (o : Bool) (ss : List State) : (row o ss).length = 2 * ss.length := by
  induction ss with
  | nil => rfl
  | cons s ss ih => simp only [row, List.length_cons, ih]; omega

/-- **Every row of pins comes back.** -/
theorem states_row (o : Bool) (ss : List State) : states o (row o ss) = some ss := by
  induction ss with
  | nil => rfl
  | cons s ss ih =>
    show (state o (pair o s)).bind _ = _
    rw [state_pair, ih]; rfl

/-- **Nothing else is read**: a row that is read is the row of its pins. -/
theorem row_states (o : Bool) (bits : List Bool) (ss : List State) (h : states o bits = some ss) :
    row o ss = bits := by
  induction bits using states.induct generalizing ss with
  | case1 => simp only [states, Option.some.injEq] at h; subst h; rfl
  | case2 => simp [states] at h
  | case3 a b rest ih =>
    simp only [states, Option.bind_eq_some_iff, Option.map_eq_some_iff] at h
    obtain ⟨s, hs, tail, ht, rfl⟩ := h
    have hp := pair_state o (a, b) s hs
    simp only [row, hp, ih tail ht]

/-- The fourth pair anywhere among the pins makes the whole row none of this chip. -/
theorem fourth_anywhere (o : Bool) (before : List State) (after : List Bool) :
    states o (row o before ++ (!o) :: o :: after) = none := by
  induction before with
  | nil => simp only [row, List.nil_append, states, fourth]; rfl
  | cons s ss ih => simp only [row, List.cons_append, states, ih, Option.map_none, Option.bind_fun_none]

/-! ## The number of a row of digits -/

/-- The number digits are, the highest first. -/
def value (b : Nat) (ds : List Nat) : Nat := ds.foldl (fun n d => n * b + d) 0

/-- The `n` lowest digits of a number, the highest first. -/
def places (b v n : Nat) : List Nat := (List.range n).reverse.map fun i => v / b ^ i % b

theorem value_from (b : Nat) (ds : List Nat) (s : Nat) :
    ds.foldl (fun n d => n * b + d) s = s * b ^ ds.length + value b ds := by
  induction ds generalizing s with
  | nil => simp [value]
  | cons d ds ih =>
    rw [value, List.foldl_cons, List.foldl_cons, ih, ih (0 * b + d), List.length_cons, Nat.pow_succ,
      Nat.add_mul, Nat.add_mul, Nat.zero_mul, Nat.zero_mul, Nat.zero_add, Nat.mul_assoc,
      Nat.mul_comm b, Nat.add_assoc]

theorem value_cons (b d : Nat) (ds : List Nat) :
    value b (d :: ds) = d * b ^ ds.length + value b ds := by
  rw [value, List.foldl_cons, value_from, Nat.zero_mul, Nat.zero_add]

theorem value_lt (b : Nat) (ds : List Nat) (h : ∀ d ∈ ds, d < b) : value b ds < b ^ ds.length := by
  induction ds with
  | nil => simp [value]
  | cons d ds ih =>
    have hd : d < b := h d (by simp)
    have hi := ih fun x hx => h x (by simp [hx])
    rw [value_cons, List.length_cons, Nat.pow_succ]
    calc d * b ^ ds.length + value b ds < d * b ^ ds.length + b ^ ds.length := by omega
      _ = (d + 1) * b ^ ds.length := by rw [Nat.add_mul, Nat.one_mul]
      _ ≤ b * b ^ ds.length := Nat.mul_le_mul_right _ hd
      _ = b ^ ds.length * b := Nat.mul_comm _ _

theorem places_length (b v n : Nat) : (places b v n).length = n := by simp [places]

theorem places_succ (b v n : Nat) : places b v (n + 1) = v / b ^ n % b :: places b v n := by
  simp [places, List.range_succ]

theorem places_lt (b v n : Nat) (hb : 0 < b) : ∀ d ∈ places b v n, d < b := by
  intro d hd
  simp only [places, List.mem_map] at hd
  obtain ⟨i, _, rfl⟩ := hd
  exact Nat.mod_lt _ hb

theorem value_places (b v n : Nat) : value b (places b v n) = v % b ^ n := by
  induction n with
  | zero => simp [places, value, Nat.mod_one]
  | succ n ih =>
    rw [places_succ, value_cons, places_length, ih, Nat.pow_succ, Nat.mod_mul, Nat.mul_comm,
      Nat.add_comm]

theorem value_inj (b : Nat) (xs ys : List Nat) (hl : xs.length = ys.length)
    (hx : ∀ d ∈ xs, d < b) (hy : ∀ d ∈ ys, d < b) (h : value b xs = value b ys) : xs = ys := by
  induction xs generalizing ys with
  | nil => cases ys with
    | nil => rfl
    | cons _ _ => simp at hl
  | cons x xs ih => cases ys with
    | nil => simp at hl
    | cons y ys =>
      have hl' : xs.length = ys.length := by simpa using hl
      have hx' : ∀ d ∈ xs, d < b := fun d hd => hx d (by simp [hd])
      have hy' : ∀ d ∈ ys, d < b := fun d hd => hy d (by simp [hd])
      have lx := value_lt b xs hx'
      have ly := value_lt b ys hy'
      rw [value_cons, value_cons, hl'] at h
      rw [hl'] at lx
      have hp : 0 < b ^ ys.length := by omega
      have e : x = y := by
        have := congrArg (· / b ^ ys.length) h
        simp only [Nat.mul_comm _ (b ^ ys.length), Nat.mul_add_div hp, Nat.div_eq_of_lt lx,
          Nat.div_eq_of_lt ly, Nat.add_zero] at this
        exact this
      subst e
      rw [ih ys hl' hx' hy' (by omega)]

theorem places_value (b : Nat) (ds : List Nat) (hb : 0 < b) (h : ∀ d ∈ ds, d < b) :
    places b (value b ds) ds.length = ds := by
  apply value_inj b _ _ (places_length _ _ _) (places_lt b _ _ hb) h
  rw [value_places, Nat.mod_eq_of_lt (value_lt b ds h)]

/-! ## What a record's `digits` make of the pins -/

/-- The `digits` of a field: what each state is, or nothing for one this device never sends there. The
    build lets through those where each digit below the base is one state and no other digit is any. -/
structure Digits where
  base : Nat
  of : State → Option Nat
  below : ∀ s d, of s = some d → d < base
  one : ∀ s t d, of s = some d → of t = some d → s = t
  every : ∀ d, d < base → ∃ s, of s = some d
  some_digit : 0 < base

/-- The state a digit is: the first of the three. -/
def Digits.back (m : Digits) (d : Nat) : Option State :=
  if m.of .low = some d then some .low
  else if m.of .high = some d then some .high
  else if m.of .opened = some d then some .opened
  else none

theorem back_of (m : Digits) (s : State) (d : Nat) (h : m.of s = some d) : m.back d = some s := by
  unfold Digits.back
  split
  · next g => rw [m.one _ _ _ g h]
  · split
    · next g => rw [m.one _ _ _ g h]
    · split
      · next g => rw [m.one _ _ _ g h]
      · cases s <;> contradiction

theorem of_back (m : Digits) (s : State) (d : Nat) (h : m.back d = some s) : m.of s = some d := by
  unfold Digits.back at h
  split at h
  · next g => rw [← Option.some.inj h]; exact g
  · split at h
    · next g => rw [← Option.some.inj h]; exact g
    · split at h
      · next g => rw [← Option.some.inj h]; exact g
      · exact absurd h (by simp)

/-- Each of a list, or nothing when one is nothing: the Rust `collect` into an `Option`. -/
def each (f : α → Option β) : List α → Option (List β)
  | [] => some []
  | a :: as => (f a).bind fun b => (each f as).map (b :: ·)

/-- What one step undoes, `each` undoes. -/
theorem each_back (f : α → Option β) (g : β → Option α) (h : ∀ a b, f a = some b → g b = some a)
    (as : List α) (bs : List β) (he : each f as = some bs) : each g bs = some as := by
  induction as generalizing bs with
  | nil => simp only [each, Option.some.injEq] at he; subst he; rfl
  | cons a as ih =>
    simp only [each, Option.bind_eq_some_iff, Option.map_eq_some_iff] at he
    obtain ⟨b, hb, tail, ht, rfl⟩ := he
    simp only [each, h a b hb, ih tail ht, Option.map_some, Option.bind_some]

theorem each_length (f : α → Option β) (as : List α) (bs : List β) (he : each f as = some bs) :
    bs.length = as.length := by
  induction as generalizing bs with
  | nil => simp only [each, Option.some.injEq] at he; subst he; rfl
  | cons a as ih =>
    simp only [each, Option.bind_eq_some_iff, Option.map_eq_some_iff] at he
    obtain ⟨b, _, tail, ht, rfl⟩ := he
    simp only [List.length_cons, ih tail ht]

theorem each_some (f : α → Option β) (as : List α) (h : ∀ a ∈ as, ∃ b, f a = some b) :
    ∃ bs, each f as = some bs := by
  induction as with
  | nil => exact ⟨[], rfl⟩
  | cons a as ih =>
    obtain ⟨b, hb⟩ := h a (by simp)
    obtain ⟨bs, hs⟩ := ih fun x hx => h x (by simp [hx])
    exact ⟨b :: bs, by simp only [each, hb, hs, Option.map_some, Option.bind_some]⟩

theorem each_all (f : α → Option β) (P : β → Prop) (h : ∀ a b, f a = some b → P b)
    (as : List α) (bs : List β) (he : each f as = some bs) : ∀ b ∈ bs, P b := by
  induction as generalizing bs with
  | nil => simp only [each, Option.some.injEq] at he; subst he; simp
  | cons a as ih =>
    simp only [each, Option.bind_eq_some_iff, Option.map_eq_some_iff] at he
    obtain ⟨b, hb, tail, ht, rfl⟩ := he
    intro x hx
    rcases List.mem_cons.mp hx with rfl | hx
    · exact h a x hb
    · exact ih tail ht x hx

/-- The digits in the order their number is written in: with `lsb` the first pin is the lowest. -/
def turned (lsb : Bool) (xs : List α) : List α := if lsb then xs.reverse else xs

theorem turned_twice (lsb : Bool) (xs : List α) : turned lsb (turned lsb xs) = xs := by
  cases lsb <;> simp [turned]

theorem turned_length (lsb : Bool) (xs : List α) : (turned lsb xs).length = xs.length := by
  cases lsb <;> simp [turned]

theorem turned_mem (lsb : Bool) (xs : List α) (x : α) : x ∈ turned lsb xs ↔ x ∈ xs := by
  cases lsb <;> simp [turned]

/-- `states.rs::number`. -/
def number (o : Bool) (m : Digits) (lsb : Bool) (bits : List Bool) : Option Nat :=
  (states o bits).bind fun ss => (each m.of ss).map fun ds => value m.base (turned lsb ds)

/-- `states.rs::written`, for a field of `n` pins. -/
def written (o : Bool) (m : Digits) (lsb : Bool) (v n : Nat) : Option (List Bool) :=
  (each m.back (turned lsb (places m.base v n))).map (row o)

/-- **Every number of a field comes back.** -/
theorem number_written (o : Bool) (m : Digits) (lsb : Bool) (v n : Nat) (h : v < m.base ^ n) :
    ∃ bits, written o m lsb v n = some bits ∧ number o m lsb bits = some v := by
  obtain ⟨ss, hs⟩ := each_some m.back (turned lsb (places m.base v n)) fun d hd => by
    obtain ⟨s, hs⟩ := m.every d (places_lt _ _ _ m.some_digit d ((turned_mem _ _ _).mp hd))
    exact ⟨s, back_of m s d hs⟩
  have hb := each_back m.back m.of (fun d s => of_back m s d) _ _ hs
  refine ⟨row o ss, by rw [written, hs]; rfl, ?_⟩
  rw [number, states_row, Option.bind_some, hb, Option.map_some, turned_twice, value_places,
    Nat.mod_eq_of_lt h]

/-- **Nothing else is read.** A row that is read as a number is the row that number is written as. -/
theorem written_number (o : Bool) (m : Digits) (lsb : Bool) (bits : List Bool) (v : Nat)
    (h : number o m lsb bits = some v) :
    ∃ n, bits.length = 2 * n ∧ v < m.base ^ n ∧ written o m lsb v n = some bits := by
  simp only [number, Option.bind_eq_some_iff, Option.map_eq_some_iff] at h
  obtain ⟨ss, hs, ds, hd, rfl⟩ := h
  have hr := row_states o bits ss hs
  have hl := each_length _ _ _ hd
  have hlt : ∀ d ∈ turned lsb ds, d < m.base := fun d hx =>
    each_all m.of (· < m.base) m.below ss ds hd d ((turned_mem _ _ _).mp hx)
  have hn : (turned lsb ds).length = ss.length := by rw [turned_length, hl]
  refine ⟨ss.length, by rw [← hr, row_length], ?_, ?_⟩
  · rw [← hn]; exact value_lt _ _ hlt
  · rw [written, ← hn, places_value _ _ m.some_digit hlt, turned_twice,
      each_back m.of m.back (back_of m) _ _ hd, Option.map_some, hr]

/-- So two rows of one length that are one number are one row. -/
theorem number_inj (o : Bool) (m : Digits) (lsb : Bool) (xs ys : List Bool) (v : Nat)
    (hl : xs.length = ys.length) (hx : number o m lsb xs = some v)
    (hy : number o m lsb ys = some v) : xs = ys := by
  obtain ⟨n, hn, _, wx⟩ := written_number o m lsb xs v hx
  obtain ⟨k, hk, _, wy⟩ := written_number o m lsb ys v hy
  have e : n = k := by omega
  subst e
  exact Option.some.inj (wx.symm.trans wy)

/-! ## The maps the records use -/

/-- `digits: [0, 1, 2]`: every pin as it is, to the base of three. -/
def three : Digits where
  base := 3
  of | .low => some 0 | .high => some 1 | .opened => some 2
  below := by intro s d h; cases s <;> simp at h <;> omega
  one := by intro s t d hs ht; cases s <;> cases t <;> simp at hs ht ⊢ <;> omega
  every := by
    intro d h
    match d, h with
    | 0, _ => exact ⟨.low, rfl⟩
    | 1, _ => exact ⟨.high, rfl⟩
    | 2, _ => exact ⟨.opened, rfl⟩
  some_digit := by decide

/-- `digits: [1, -1, 0]`, the switches of Brennenstuhl: low is 1, open is 0, high is never sent. -/
def switches : Digits where
  base := 2
  of | .low => some 1 | .high => none | .opened => some 0
  below := by intro s d h; cases s <;> simp at h <;> omega
  one := by intro s t d hs ht; cases s <;> cases t <;> simp at hs ht ⊢ <;> omega
  every := by
    intro d h
    match d, h with
    | 0, _ => exact ⟨.opened, rfl⟩
    | 1, _ => exact ⟨.low, rfl⟩
  some_digit := by decide

/-- The switches on, off, on, on, on are the house 23. -/
theorem house : number false switches false
    [false, false, false, true, false, false, false, false, false, false] = some 23 := by decide

end Waveglass.States
