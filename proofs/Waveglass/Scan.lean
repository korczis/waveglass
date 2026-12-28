import Waveglass.Plan
/-! The job `scan` (native/server/jobs/scan.rs): a window whose middle lies past an end of the range is held at that
end, because the radio may reach no farther. -/
namespace Waveglass.Scan
open Waveglass.Plan

def held (centre low high : Int) : Int := if centre < low then low else if high < centre then high else centre

/-- The radio is never sent outside the range. -/
theorem held_inside (centre low high : Int) (h : low ≤ high) : low ≤ held centre low high ∧ held centre low high ≤ high := by
  unfold held; split <;> (try split) <;> omega

/-- One that lies in the range is not moved. -/
theorem held_same (centre low high : Int) (hl : low ≤ centre) (hh : centre ≤ high) : held centre low high = centre := by
  unfold held; split <;> (try split) <;> omega

/-- Held at the end, a window still sees all it would have seen of the range, but for the hole's width at the end. -/
theorem held_sees (half hole centre low high hz : Int) (h0 : 0 ≤ hole) (past : high < centre) (range : low ≤ high)
    (h : Sees half hole centre hz) (inside : hz < high - hole) :
    Sees half hole (held centre low high) hz := by
  unfold held Sees at *
  split
  · omega
  · exact ⟨⟨by omega, by omega⟩, Or.inl inside⟩

end Waveglass.Scan
