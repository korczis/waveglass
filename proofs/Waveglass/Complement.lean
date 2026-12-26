/-! A bit and its complement: `native/rhai/protocol/coding/complement.rs`.

Every bit is two symbols of the pairs decoder, the bit and then its complement. That the symbols themselves are
read back is `Decoder.lean` and `Framing.lean`; here it is the step between symbols and bits:

- what is doubled is read back (`halve_double`), and nothing else is read (`double_halve`);
- one wrong symbol, wherever it stands, leaves no row (`one_wrong`).

`double` and `halve` follow `doubled` and `halved`; the `none` of a lone last symbol is the last piece of the
Rust `chunks(2)`. Two wrong symbols of one bit make the other bit, and that is not found: only equal rows
speak against it. -/
namespace Waveglass.Complement

/-- `doubled`: each bit, then its complement. -/
def double : List Bool → List Bool
  | [] => []
  | b :: bs => b :: (!b) :: double bs

/-- `halved`: the bits, or none where two symbols of one bit are equal or one stands alone. -/
def halve : List Bool → Option (List Bool)
  | [] => some []
  | [_] => none
  | a :: b :: rest => if a ≠ b then (halve rest).map (a :: ·) else none

/-- **What is sent is what is read.** -/
theorem halve_double (bs : List Bool) : halve (double bs) = some bs := by
  induction bs with
  | nil => rfl
  | cons b bs ih => cases b <;> simp [double, halve, ih]

/-- **Nothing else is read**: symbols that give bits are the symbols of those bits. -/
theorem double_halve (symbols bits : List Bool) (h : halve symbols = some bits) : double bits = symbols := by
  induction symbols using halve.induct generalizing bits with
  | case1 => cases h; rfl
  | case2 => cases h
  | case3 a b rest hne ih =>
    rw [halve, ite_eq_left hne] at h
    cases hr : halve rest with
    | none => rw [hr] at h; cases h
    | some bs =>
      rw [hr] at h; cases h
      show a :: (!a) :: double bs = _
      rw [ih bs hr]
      revert hne; cases a <;> cases b <;> simp
  | case4 a b rest he => rw [halve, ite_eq_right he] at h; cases h

/-- **One wrong symbol, wherever it stands, leaves no row.** -/
theorem one_wrong (bs a c : List Bool) (s : Bool) (h : double bs = a ++ s :: c) :
    halve (a ++ (!s) :: c) = none := by
  induction bs generalizing a with
  | nil => cases a <;> cases h
  | cons b bs ih =>
    match a with
    | [] =>
      injection h with h1 h2
      subst h1; subst h2
      simp [halve]
    | [x] =>
      injection h with h1 h2
      injection h2 with h2 h3
      subst h1; subst h2; subst h3
      simp [halve]
    | x :: y :: a =>
      injection h with h1 h2
      injection h2 with h2 h3
      have := ih a h3
      show halve (x :: y :: (a ++ (!s) :: c)) = none
      rw [halve, this]
      split <;> rfl

end Waveglass.Complement
