/-! The pauses between two attempts to reach a radio: `pause` of src/patience.js, in whole ms. -/
namespace Waveglass.Patience

/-- The pause after attempt `n`, before chance: it doubles, 15 s at most. -/
def whole (n : Nat) : Nat := if n < 4 then min 15000 (1250 * 2 ^ n) else 15000
/-- What is waited: chance `u` of 1000 takes up to a fifth off. -/
def pause (n u : Nat) : Nat := whole n - whole n * u / 5000

/-- However many attempts failed, a pause is between a second and a quarter of a minute: the page is
never idle for good, and never calls without a pause. -/
theorem pause_bounded (n u : Nat) (hu : u < 1000) : 1000 ≤ pause n u ∧ pause n u ≤ 15000 := by
  have h : 1250 ≤ whole n ∧ whole n ≤ 15000 := by
    unfold whole
    split
    · have : 1 ≤ 2 ^ n := Nat.one_le_two_pow
      omega
    · omega
  have cut : whole n * u ≤ whole n * 1000 := Nat.mul_le_mul_left _ (Nat.le_of_lt hu)
  unfold pause
  omega

/-- From the fifth attempt on, a pause is twelve seconds at least. -/
theorem settled (n u : Nat) (hn : 4 ≤ n) (hu : u < 1000) : 12000 ≤ pause n u := by
  have h : whole n = 15000 := by unfold whole; split <;> omega
  unfold pause
  rw [h]
  omega

/-- So a page that waits calls the radio five times a minute at most, whatever chance says: any six
pauses in a row take longer than a minute. The rendezvous lets one radio be called 30 times. -/
theorem calls_a_minute (n : Nat) (hn : 4 ≤ n) (u : Nat → Nat) (hu : ∀ k, u k < 1000) :
    60000 < pause n (u 0) + pause (n + 1) (u 1) + pause (n + 2) (u 2) + pause (n + 3) (u 3)
      + pause (n + 4) (u 4) + pause (n + 5) (u 5) := by
  have a := settled n (u 0) hn (hu 0)
  have b := settled (n + 1) (u 1) (by omega) (hu 1)
  have c := settled (n + 2) (u 2) (by omega) (hu 2)
  have d := settled (n + 3) (u 3) (by omega) (hu 3)
  have e := settled (n + 4) (u 4) (by omega) (hu 4)
  have f := settled (n + 5) (u 5) (by omega) (hu 5)
  omega

end Waveglass.Patience
