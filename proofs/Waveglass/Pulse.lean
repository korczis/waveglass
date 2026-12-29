/-! The bars of a band's pulse: `paint` of src/pulse.js. Shares are whole thousandths and lengths
thousandths of a pixel, so that every bar is a whole number. -/
namespace Waveglass.Pulse

/-- What fills the height: the fullest second, or 5 % in a quiet band. -/
def full (pulse : List Nat) : Nat := pulse.foldl max 50

/-- The height of a bar over a canvas `h` high: a pixel at least when anything was used. -/
def tall (h full v : Nat) : Nat := if v = 0 then 0 else max 1000 (v * h / full)

/-- Where bar `i` of `n` begins, 120 of them being the width: the newest at the right end. -/
def left (w n i : Nat) : Int := (w : Int) - (n - i) * (w / 120 : Nat)

def heights (h : Nat) (pulse : List Nat) : List Nat := pulse.map (tall h (full pulse))
def places (w n : Nat) : List Int := (List.range n).map (left w n)

theorem fold_ge (l : List Nat) (z : Nat) : z ≤ l.foldl max z ∧ ∀ x ∈ l, x ≤ l.foldl max z := by
  induction l generalizing z with
  | nil => simp
  | cons y rest ih =>
    have := ih (max z y)
    simp only [List.foldl_cons, List.mem_cons, forall_eq_or_imp]
    exact ⟨by omega, by omega, this.2⟩

/-- No bar is higher than the canvas. -/
theorem fits (h : Nat) (pulse : List Nat) (v : Nat) (m : v ∈ pulse) (p : 1000 ≤ h) : tall h (full pulse) v ≤ h := by
  unfold tall
  split
  · omega
  · have a := (fold_ge pulse 50).2 v m
    have : v * h / full pulse ≤ h := by
      apply Nat.div_le_of_le_mul
      exact Nat.mul_le_mul_right h a
    omega

/-- The fullest second fills it, unless the band is quiet. -/
theorem fullest_fills (h : Nat) (pulse : List Nat) (v : Nat) (e : v = full pulse) (p : 1000 ≤ h) : tall h (full pulse) v = h := by
  have a := (fold_ge pulse 50).1
  have q : 0 < full pulse := by unfold full; omega
  rw [e, tall, ite_eq_right (by omega), Nat.mul_div_cancel_left _ q]; omega

/-- More use is never a lower bar. -/
theorem in_order (h f a b : Nat) (l : a ≤ b) : tall h f a ≤ tall h f b := by
  unfold tall
  have : a * h / f ≤ b * h / f := Nat.div_le_div_right (Nat.mul_le_mul_right h l)
  split <;> split <;> omega

/-- Two minutes of bars stand inside the canvas, each to the right of the one before. -/
theorem in_the_canvas (w n i : Nat) (h : i < n) (k : n ≤ 120) : 0 ≤ left w n i ∧ left w n i + (w / 120 : Nat) ≤ w := by
  unfold left
  generalize hs : w / 120 = s
  have : s * 120 ≤ w := hs ▸ Nat.div_mul_le_self w 120
  have a : ((n : Int) - i) * s ≤ 120 * s := Int.mul_le_mul_of_nonneg_right (by omega) (by omega)
  have b : (1 : Int) * s ≤ ((n : Int) - i) * s := Int.mul_le_mul_of_nonneg_right (by omega) (by omega)
  omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard heights 40000 [0, 10, 25, 50] = [0, 8000, 20000, 40000]
#guard heights 40000 [0, 1, 100, 200, 400] = [0, 1000, 10000, 20000, 40000]
#guard heights 40000 [] = []
#guard heights 20000 [1000, 500, 1] = [20000, 10000, 1000]
#guard places 240 3 = [234, 236, 238]
#guard places 360000 5 = [345000, 348000, 351000, 354000, 357000]

end Waveglass.Pulse
