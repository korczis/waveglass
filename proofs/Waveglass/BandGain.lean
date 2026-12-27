/-! The gain a band asks for, on the stage a radio has: `wanted` and what `change` gives back, of
src/band-gain.js, in whole dB. -/
namespace Waveglass.BandGain

def clamp (least most db : Int) : Int := max least (min most db)

/-- The setting of a stage from `least` to `most` in steps of `step` for a band that asks for `db`. -/
def stage (least most step db : Int) : Int := least + (clamp least most db - least) / step * step

/-- The stage is never set outside what the radio offers. -/
theorem stage_offered (least most step db : Int) (h : least ≤ most) (hs : 0 < step) :
    least ≤ stage least most step db ∧ stage least most step db ≤ most := by
  have hn : 0 ≤ clamp least most db - least := by unfold clamp; omega
  have hm : clamp least most db ≤ most := by unfold clamp; omega
  have low : 0 ≤ (clamp least most db - least) / step * step :=
    Int.mul_nonneg (Int.ediv_nonneg hn (Int.le_of_lt hs)) (Int.le_of_lt hs)
  have high := Int.ediv_mul_le (clamp least most db - least) (Int.ne_of_gt hs)
  unfold stage; omega

/-- It is never more than the band asks for, where the stage goes that low. -/
theorem stage_no_louder (least most step db : Int) (h : least ≤ db) (hs : 0 < step) :
    stage least most step db ≤ db := by
  have high := Int.ediv_mul_le (clamp least most db - least) (Int.ne_of_gt hs)
  have hc : clamp least most db ≤ max least db := by unfold clamp; omega
  unfold stage; omega

/-- It stands on a step of the stage. -/
theorem stage_on_a_step (least most step db : Int) : step ∣ stage least most step db - least :=
  ⟨(clamp least most db - least) / step, by unfold stage; rw [Int.mul_comm step]; omega⟩

/-- What a stage gets when the band is left: what stood before it, unless a hand moved it since. -/
def back (now set was : Int) : Int := if now = set then was else now

theorem a_hand_wins (now set was : Int) (h : now ≠ set) : back now set was = now := by
  unfold back; simp [h]

theorem left_as_found (set was : Int) : back set set was = was := by
  unfold back; simp

end Waveglass.BandGain
