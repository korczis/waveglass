/-! What src/flac.js folds away and a player unfolds: nothing is lost. Whole numbers throughout. -/
namespace Waveglass.Flac

/-- A signed residual as a count: 0, -1, 1, -2, 2 … -/
def zig (r : Int) : Int := if 0 ≤ r then 2 * r else -2 * r - 1
def unzig (u : Int) : Int := if u % 2 = 0 then u / 2 else -(u + 1) / 2

theorem unzig_zig (r : Int) : unzig (zig r) = r := by
  unfold unzig zig; split <;> split <;> omega

theorem zig_is_a_count (r : Int) : 0 ≤ zig r := by unfold zig; split <;> omega

/-- Rice: the high part in unary, `k` low bits after it. -/
theorem rice_restores (u k : Nat) : (u / 2 ^ k) * 2 ^ k + u % 2 ^ k = u := by
  rw [Nat.mul_comm]; exact Nat.div_add_mod u (2 ^ k)

theorem rice_low_fits (u k : Nat) : u % 2 ^ k < 2 ^ k := Nat.mod_lt _ (Nat.two_pow_pos k)

/-- Two channels as their middle (rounded down) and difference: the bit the middle drops is in the difference. -/
def middle (l r : Int) : Int := (l + r) / 2
def left (m s : Int) : Int := (2 * m + s % 2 + s) / 2
def right (m s : Int) : Int := (2 * m + s % 2 - s) / 2

theorem left_restores (l r : Int) : left (middle l r) (l - r) = l := by unfold left middle; omega
theorem right_restores (l r : Int) : right (middle l r) (l - r) = r := by unfold right middle; omega

/-- The difference of two 16-bit samples needs one bit more, which it has. -/
theorem difference_fits (l r : Int) (hl : -32768 ≤ l ∧ l ≤ 32767) (hr : -32768 ≤ r ∧ r ≤ 32767) :
    -65536 ≤ l - r ∧ l - r ≤ 65535 := by omega

/-- The predictor of order n takes differences n times; a sample is its residual and the samples before. -/
theorem fourth_restores (a b c d x : Int) :
    let r := (((x - d) - (d - c)) - ((d - c) - (c - b))) - (((d - c) - (c - b)) - ((c - b) - (b - a)))
    r + 4 * d - 6 * c + 4 * b - a = x := by
  intro r; omega

end Waveglass.Flac
