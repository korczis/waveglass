/-!
The waves of the knowledge base (native/waves/lib.rs). A wave whose message is in its frequency is made
by turning a point: each sample is the last one times a rotation. A chirp runs up through its band and
comes in again at the bottom.
-/
namespace Waveglass.Waves

/-- A sample: its in-phase and its quadrature part. -/
structure Sample where
  i : Int
  q : Int

/-- One sample turned by another, as complex numbers multiply. -/
def turn (z w : Sample) : Sample := ⟨z.i * w.i - z.q * w.q, z.i * w.q + z.q * w.i⟩

/-- The power of a sample: the square of its envelope. -/
def power (z : Sample) : Int := z.i * z.i + z.q * z.q

/-- Turning multiplies powers. -/
theorem power_turn (z w : Sample) : power (turn z w) = power z * power w := by
  simp only [power, turn]; grind

/-- However often and however far a sample is turned, by rotations its envelope stays: that is why FSK, FM
and a chirp may be amplified by a stage that is not linear, and why `crest` is 0 for them. -/
theorem turning_keeps_the_envelope (z : Sample) (turns : List Sample) (h : ∀ w ∈ turns, power w = 1) :
    power (turns.foldl turn z) = power z := by
  induction turns generalizing z with
  | nil => rfl
  | cons w rest ih =>
    rw [List.foldl_cons, ih _ (fun x hx => h x (List.mem_cons_of_mem _ hx)), power_turn, h w List.mem_cons_self]
    omega

/-- Where a chirp stands after `t` steps of a symbol begun at `start`, in a band of `width` steps. -/
def chirp (width start t : Int) : Int := (start + t) % width

/-- It never leaves its band. -/
theorem a_chirp_stays_in_its_band (width start t : Int) (h : 0 < width) :
    0 ≤ chirp width start t ∧ chirp width start t < width :=
  ⟨Int.emod_nonneg _ (by omega), Int.emod_lt_of_pos _ h⟩

/-- Two symbols are never the same chirp: where they began tells them apart at every moment. -/
theorem chirps_differ (width a b t : Int) (ha : 0 ≤ a ∧ a < width) (hb : 0 ≤ b ∧ b < width)
    (h : chirp width a t = chirp width b t) : a = b := by
  have hd : (a - b) % width = 0 := by
    have : (a - b) = (a + t) - (b + t) := by omega
    rw [this]; exact Int.emod_eq_emod_iff_emod_sub_eq_zero.mp h
  obtain ⟨k, hk⟩ := Int.dvd_of_emod_eq_zero hd
  have : k = 0 := by
    rcases Int.lt_trichotomy k 0 with hn | h0 | hp
    · have := Int.mul_le_mul_of_nonneg_left (show k ≤ -1 by omega) (show 0 ≤ width by omega); omega
    · exact h0
    · have := Int.mul_le_mul_of_nonneg_left (show 1 ≤ k by omega) (show 0 ≤ width by omega); omega
  subst this; omega

end Waveglass.Waves
