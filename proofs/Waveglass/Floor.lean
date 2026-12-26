/-! The noise floor along a band: `along` of src/floor.js, over whole dB. A place is `num` of `den`
parts of the way between two given places; the answer is multiplied by `den`, so that it is whole. -/
namespace Waveglass.Floor

/-- The floor `num / den` of the way from one place to the next, times `den`. -/
def between (a b : Int) (num den : Nat) : Int := a * den + (b - a) * num

/-- The curve at `num / den` of the band, times `den`. -/
def along (floors : List Int) (num den : Nat) : Int :=
  let last := floors.length - 1
  let x := min num den * last
  let i := min (x / den) (last - 1)
  between (floors.getD i 0) (floors.getD (min (i + 1) last) 0) (x - i * den) den

theorem mul_le (a b : Int) (n : Nat) (h : a ≤ b) : a * n ≤ b * n := Int.mul_le_mul_of_nonneg_right h (Int.natCast_nonneg n)

/-- Between two places the floor is never under the lower of them nor over the higher. -/
theorem never_outside (a b lo hi : Int) (num den : Nat) (h : num ≤ den) (ha : lo ≤ a ∧ a ≤ hi) (hb : lo ≤ b ∧ b ≤ hi) :
    lo * den ≤ between a b num den ∧ between a b num den ≤ hi * den := by
  obtain ⟨k, rfl⟩ := Nat.exists_eq_add_of_le h
  have e : between a b num (num + k) = a * k + b * num := by
    unfold between; rw [Int.natCast_add, Int.mul_add, Int.sub_mul]; omega
  have l1 := mul_le lo a k ha.1
  have l2 := mul_le lo b num hb.1
  have h1 := mul_le a hi k ha.2
  have h2 := mul_le b hi num hb.2
  rw [e, Int.natCast_add, Int.mul_add, Int.mul_add]
  omega

/-- At a given place it is what is given there, -/
theorem at_the_first (a b : Int) (den : Nat) : between a b 0 den = a * den := by simp [between]
theorem at_the_next (a b : Int) (den : Nat) : between a b den den = b * den := by
  unfold between; rw [Int.sub_mul]; omega

/-- and noise that is level everywhere has a level floor. -/
theorem flat (a : Int) (num den : Nat) : between a a num den = a * den := by simp [between]

/-- Quiet at the ends, 30 dB louder in the middle. -/
def hill : List Int := [(-90), (-90), (-60), (-90), (-90)]

-- what the page's own code is held to as well (test/guards.mjs)
#guard along hill 0 4 = (-360)
#guard along hill 1 4 = (-360)
#guard along hill 2 4 = (-240)
#guard along hill 4 4 = (-360)
#guard along hill 3 8 = (-600)
#guard along hill 7 16 = (-1080)
#guard along hill 5 8 = (-600)
#guard along hill 9 4 = (-360)
#guard along [(-80), (-70)] 1 10 = (-790)
#guard along [(-80), (-70)] 10 10 = (-700)
#guard along [(-80)] 3 10 = (-800)

end Waveglass.Floor
