/-! The live band of the landing: `colour`, `sample` and `held` of src/landing.js, and the count under
the matrix. -/
namespace Waveglass.Landing

/-- The level that column `x` of `w` shows, of `n` levels. -/
def sample (w n x : Nat) : Nat := x * n / w

/-- Every column shows a level there is, -/
theorem sample_is_one (w n x : Nat) (h : x < w) (pos : 0 < n) : sample w n x < n :=
  (Nat.div_lt_iff_lt_mul (by omega)).2 (by rw [Nat.mul_comm n]; exact (Nat.mul_lt_mul_right pos).2 h)

/-- and they stand from left to right as they are. -/
theorem sample_in_order (w n : Nat) {x y : Nat} (h : x ≤ y) : sample w n x ≤ sample w n y :=
  Nat.div_le_div_right (Nat.mul_le_mul_right n h)

/-- A strength of `v` thousandths among `n` colours: the colour under it, and how far to the next. -/
def shade (n v : Nat) : Nat × Nat := (min v 999 * (n - 1) / 1000, min v 999 * (n - 1) % 1000)

/-- There always is a next one: the strongest stops just short of the last. -/
theorem shade_has_next (n v : Nat) (h : 1 < n) : (shade n v).1 + 1 < n := by
  have : min v 999 * (n - 1) / 1000 < n - 1 := (Nat.div_lt_iff_lt_mul (by omega)).2 (by
    rw [Nat.mul_comm (n - 1)]; exact (Nat.mul_lt_mul_right (by omega)).2 (by omega))
  unfold shade; dsimp only; omega

/-- A mix `t` thousandths of the way from `a` to `b`, to the nearest whole. -/
def mix (a b t : Int) : Int := (2 * (1000 * a + (b - a) * t) + 1000) / 2000

/-- It lies between the two, so it is a colour. -/
theorem mix_between (a b t : Int) (lo : 0 ≤ t) (hi : t ≤ 1000) : min a b ≤ mix a b t ∧ mix a b t ≤ max a b := by
  unfold mix
  rcases Int.le_total a b with h | h
  · have p := Int.mul_nonneg (show 0 ≤ b - a by omega) lo
    have q := Int.mul_le_mul_of_nonneg_left hi (show 0 ≤ b - a by omega)
    omega
  · have p := Int.mul_nonneg (show 0 ≤ a - b by omega) lo
    have q := Int.mul_le_mul_of_nonneg_left hi (show 0 ≤ a - b by omega)
    have e : (b - a) * t = -((a - b) * t) := by rw [← Int.neg_mul]; congr 1; omega
    omega

/-- What the peaks are looked for in: it falls by `d` a frame, and rises at once. -/
def held (d was now : Int) : Int := max (was - d) now

/-- It is never under the level of the frame, -/
theorem held_over (d was now : Int) : now ≤ held d was now := by unfold held; omega

/-- and `k` frames after a station went, `k` steps under what it was, or at what is there now. -/
theorem held_falls (d was now : Int) (hd : 0 ≤ d) (k : Nat) :
    (List.replicate (k + 1) now).foldl (held d) was = max (was - (k + 1) * d) now := by
  induction k generalizing was with
  | zero => simp [held]
  | succ k ih =>
    rw [List.replicate_succ, List.foldl_cons, ih]
    have e : ((k + 1 : Nat) + 1 : Int) * d = (k + 1) * d + d := by rw [Int.add_mul, Int.one_mul]; rfl
    have p : 0 ≤ ((k : Int) + 1) * d := Int.mul_nonneg (by omega) hd
    rw [e]; unfold held; omega

/-- A cell of the matrix holds, does not apply or is a gap: 0, 1 or 2. The three counts under the
matrix are all of it. -/
def counts (cells : List (Fin 3)) : Nat × Nat × Nat := (cells.countP (· == 0), cells.countP (· == 1), cells.countP (· == 2))

theorem counts_all (cells : List (Fin 3)) : (counts cells).1 + (counts cells).2.1 + (counts cells).2.2 = cells.length := by
  unfold counts
  induction cells with
  | nil => rfl
  | cons c rest ih =>
    dsimp only at *
    simp only [List.countP_cons, List.length_cons]
    match c with
    | 0 => simp; omega
    | 1 => simp; omega
    | 2 => simp; omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard sample 1024 1024 1023 = 1023
#guard sample 300 1024 299 = 1020
#guard sample 300 1024 0 = 0
#guard sample 640 256 639 = 255
#guard shade 6 0 = (0, 0)
#guard shade 6 100 = (0, 500)
#guard shade 6 500 = (2, 500)
#guard shade 6 999 = (4, 995)
#guard shade 6 1500 = (4, 995)
#guard mix 11 30 500 = 21
#guard mix 32 138 250 = 59
#guard mix 214 122 250 = 191
#guard mix 122 52 995 = 52
#guard held 6 (-300) (-900) = -306
#guard held 6 (-300) (-303) = -303
#guard held 6 (-300) (-100) = -100
#guard counts [0, 2, 1, 0, 0, 1] = (3, 2, 1)

end Waveglass.Landing
