/-! The numbers a person types and a link carries: `frequency`, `shown` and `step` of src/typed.js.
A frequency is read exactly here, in whole numbers; the page's code reads it in floating point, which
holds every hertz a radio here reaches (test/typed.test.mjs goes through them). -/
namespace Waveglass.Typed

def digit (c : Char) : Option Nat := if 48 ≤ c.toNat ∧ c.toNat ≤ 57 then some (c.toNat - 48) else none

/-- A text as one number: its digits as a whole number, and how many of them stand after the point,
if it has one. `n` and `k` are what was read so far. -/
def scan : List Char → Nat → Option Nat → Option (Nat × Option Nat)
  | [], n, k => some (n, k)
  | c :: rest, n, k =>
    if c = '.' then (if k.isNone then scan rest n (some 0) else none)
    else (digit c).bind fun d => scan rest (10 * n + d) (k.map (· + 1))

/-- `n` with `k` decimals in whole hertz, half of one rounded up; `unit` is 3, 6 or 9 for kHz, MHz and
GHz, and 0 for none: MHz below 100 000. -/
def hertz (n k unit : Nat) : Nat :=
  let e := if unit = 0 then (if n < 100000 * 10 ^ k then 6 else 0) else unit
  (2 * (n * 10 ^ e) + 10 ^ k) / (2 * 10 ^ k)

def read (text : List Char) (unit : Nat) : Nat :=
  match scan text 0 none with
  | some (n, k) => hertz n (k.getD 0) unit
  | none => 0
def frequency (text : String) (unit : Nat) : Nat := read text.toList unit

theorem point_after_point (b c : List Char) (n k : Nat) : scan (b ++ '.' :: c) n (some k) = none := by
  induction b generalizing n k with
  | nil => simp [scan]
  | cons x rest ih =>
    simp only [List.cons_append, scan]
    split
    · simp
    · cases digit x with
      | none => rfl
      | some d => simpa using ih _ _

/-- A text with two points is no number, whatever stands around them: 0 refuses it. -/
theorem two_points (a b c : List Char) (unit : Nat) : read (a ++ '.' :: (b ++ '.' :: c)) unit = 0 := by
  have h : ∀ n k, scan (a ++ '.' :: (b ++ '.' :: c)) n k = none := by
    induction a with
    | nil =>
      intro n k
      cases k <;> simp [scan, point_after_point]
    | cons x rest ih =>
      intro n k
      simp only [List.cons_append, scan]
      split
      · split
        · exact ih _ _
        · rfl
      · cases digit x with
        | none => rfl
        | some d => simpa using ih _ _
  simp [read, h]

def char (d : Nat) : Char := Char.ofNat (48 + d % 10)
/-- The last `p` digits of `n`. -/
def last : Nat → Nat → List Char
  | 0, _ => []
  | p + 1, n => last p (n / 10) ++ [char n]
def whole (n : Nat) : List Char := if _h : n < 10 then [char n] else whole (n / 10) ++ [char n]
termination_by n

/-- How many decimals of a MHz a frequency is shown with. -/
def places (hz : Nat) : Nat := if hz % 1000 = 0 then 3 else if hz % 100 = 0 then 4 else if hz % 10 = 0 then 5 else 6
def text (hz : Nat) : List Char := whole (hz / 1000000) ++ '.' :: last (places hz) (hz / 10 ^ (6 - places hz))
def shown (hz : Nat) : String := String.ofList (text hz)

theorem char_reads (n : Nat) : digit (char n) = some (n % 10) ∧ char n ≠ '.' := by
  have h : ∀ d, d < 10 → digit (Char.ofNat (48 + d)) = some d ∧ Char.ofNat (48 + d) ≠ '.' := by decide
  exact h (n % 10) (Nat.mod_lt _ (by omega))

theorem scan_char (n m : Nat) (k : Option Nat) (rest : List Char) :
    scan (char n :: rest) m k = scan rest (10 * m + n % 10) (k.map (· + 1)) := by
  have ⟨a, b⟩ := char_reads n
  simp [scan, a, b]

theorem scan_last (p n m j : Nat) (rest : List Char) :
    scan (last p n ++ rest) m (some j) = scan rest (m * 10 ^ p + n % 10 ^ p) (some (j + p)) := by
  induction p generalizing n rest with
  | zero => simp [last, Nat.mod_one]
  | succ p ih =>
    rw [last, List.append_assoc, ih, List.singleton_append, scan_char]
    congr 1
    rw [Nat.pow_succ, Nat.mul_comm (10 ^ p) 10, Nat.mod_mul]
    have : m * (10 * 10 ^ p) = 10 * (m * 10 ^ p) := by rw [Nat.mul_left_comm]
    omega

theorem scan_whole (n : Nat) (rest : List Char) : scan (whole n ++ rest) 0 none = scan rest n none := by
  induction n using Nat.strongRecOn generalizing rest with
  | ind n ih =>
    rw [whole]
    split
    · rw [List.singleton_append, scan_char]
      congr 1
      omega
    · rw [List.append_assoc, ih (n / 10) (by omega), List.singleton_append, scan_char]
      congr 1
      omega

/-- A frequency shown and read again is itself, to the hertz: a form sent unchanged moves nothing. -/
theorem comes_back (hz : Nat) : read (text hz) 6 = hz := by
  have point (rest : List Char) (n : Nat) : scan ('.' :: rest) n none = scan rest n (some 0) := by simp [scan]
  have := scan_last (places hz) (hz / 10 ^ (6 - places hz)) (hz / 1000000) 0 []
  rw [List.append_nil] at this
  unfold read text
  rw [scan_whole, point, this]
  simp only [scan, hertz, places, Option.getD_some]
  split
  · simp only [Nat.reducePow, Nat.reduceSub]; simp; omega
  · split
    · simp only [Nat.reducePow, Nat.reduceSub]; simp; omega
    · split
      · simp only [Nat.reducePow, Nat.reduceSub]; simp; omega
      · simp only [Nat.reducePow, Nat.reduceSub]; simp; omega

/-- The step a link asks for, or the receiver's own. -/
def step (text : String) (own : Nat) : Nat :=
  match scan text.toList 0 none with
  | some (n, none) => if 1 ≤ n ∧ n ≤ 10000000 then n else own
  | _ => own

/-- Whatever a link says, tuning up goes up. -/
theorem up_is_up (text : String) (own dial : Nat) (h : 0 < own) : dial < dial + step text own := by
  unfold step
  split
  · split <;> omega
  · omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard frequency "99.2" 0 = 99200000
#guard frequency "446.00625" 0 = 446006250
#guard frequency "1090" 0 = 1090000000
#guard frequency "145500" 3 = 145500000
#guard frequency "2.437" 9 = 2437000000
#guard frequency "98" 6 = 98000000
#guard frequency "98." 6 = 98000000
#guard frequency ".5" 6 = 500000
#guard frequency "99999" 0 = 99999000000
#guard frequency "100000" 0 = 100000
#guard frequency "98000000" 0 = 98000000
#guard frequency "1.2.3" 0 = 0
#guard frequency "1..2" 6 = 0
#guard frequency "." 0 = 0
#guard frequency "" 6 = 0
#guard frequency "-98" 0 = 0
#guard frequency "fm" 0 = 0
#guard shown 446006250 = "446.00625"
#guard shown 98000000 = "98.000"
#guard shown 98100000 = "98.100"
#guard shown 1090000001 = "1090.000001"
#guard shown 433920500 = "433.9205"
#guard shown 500000 = "0.500"
#guard step "12500" 100000 = 12500
#guard step "8333" 100000 = 8333
#guard step "-12500" 100000 = 100000
#guard step "0" 100000 = 100000
#guard step "12.5" 100000 = 100000
#guard step "" 6250 = 6250
#guard step "10000000" 6250 = 10000000
#guard step "10000001" 6250 = 6250

end Waveglass.Typed
