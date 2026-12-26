/-! Where a pixel stands in a frame of src/gear/face.js: columns of eight, the least bit on top. -/
namespace Waveglass.Face

/-- The byte and the bit of the pixel at `x`, `y` on a screen `w` wide. -/
def place (w x y : Nat) : Nat × Nat := (x + y / 8 * w, y % 8)

/-- A pixel of the screen is read inside its frame of `w` bytes for every eight lines. -/
theorem place_inside (w h x y : Nat) (hx : x < w) (hy : y < 8 * h) :
    (place w x y).1 < w * h ∧ (place w x y).2 < 8 := by
  have hq : y / 8 + 1 ≤ h := by omega
  have hm : (y / 8 + 1) * w ≤ h * w := Nat.mul_le_mul_right w hq
  have hs : (y / 8 + 1) * w = y / 8 * w + w := Nat.succ_mul _ _
  have hc : h * w = w * h := Nat.mul_comm _ _
  refine ⟨?_, Nat.mod_lt _ (by omega)⟩
  show x + y / 8 * w < w * h
  omega

/-- No two pixels of a screen share a bit. -/
theorem place_injective (w x y u v : Nat) (hx : x < w) (hu : u < w)
    (h : place w x y = place w u v) : x = u ∧ y = v := by
  have h1 : x + y / 8 * w = u + v / 8 * w := congrArg Prod.fst h
  have h2 : y % 8 = v % 8 := congrArg Prod.snd h
  have hw : 0 < w := by omega
  have m : (x + y / 8 * w) % w = (u + v / 8 * w) % w := by rw [h1]
  rw [Nat.add_mul_mod_self_right, Nat.add_mul_mod_self_right, Nat.mod_eq_of_lt hx,
    Nat.mod_eq_of_lt hu] at m
  have hq : y / 8 * w = v / 8 * w := by omega
  have q : y / 8 = v / 8 := Nat.eq_of_mul_eq_mul_right hw hq
  exact ⟨m, by omega⟩

end Waveglass.Face
