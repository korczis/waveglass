/-! The sizes in the head of a WAV: `wavHead` of src/recorder.js. -/
namespace Waveglass.Recorder

def most : Nat := 2 ^ 32 - 1
def long (n : Nat) : Bool := decide (most < n + 36)

/-- A plain WAV never counts past its 32 bits: what does not fit is written as an RF64. -/
theorem plain_fits (n : Nat) (h : long n = false) : n + 36 < 2 ^ 32 ∧ n < 2 ^ 32 := by
  have h := of_decide_eq_false h
  unfold most at h; omega

/-- The two halves of a 64-bit size give it back, and each fits, up to 2^53, where the page still counts. -/
theorem halves (n : Nat) (h : n < 2 ^ 53) :
    n / 2 ^ 32 * 2 ^ 32 + n % 2 ^ 32 = n ∧ n % 2 ^ 32 < 2 ^ 32 ∧ n / 2 ^ 32 < 2 ^ 32 := by omega

/-- Four hours of 16-bit stereo at 48 kHz are still a plain WAV; seven are not. -/
example : long (4 * 3600 * 192000) = false ∧ long (7 * 3600 * 192000) = true := by decide

end Waveglass.Recorder
