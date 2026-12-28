/-! Where the centre may stand so that a protocol's receiver works: `reads` and `place` of
src/carrier.js, `reads` of native/profile/carrier.rs, in whole Hz.

`far rate need` is `Math.floor(rate / 2) - within`: how far from the carrier the centre may stand. -/
namespace Waveglass.Carrier

def far (rate need : Int) : Int := rate / 2 - need

def reads (most rate need carrier centre : Int) : Prop :=
  rate ≤ most ∧ carrier - centre ≤ far rate need ∧ centre - carrier ≤ far rate need

instance (most rate need carrier centre : Int) : Decidable (reads most rate need carrier centre) := by
  unfold reads; infer_instance

/-- The centre a band is opened at: its own, or the nearest from which the carrier is read. -/
def place (rate need carrier centre : Int) : Int :=
  max (carrier - far rate need) (min (carrier + far rate need) centre)

/-- At every rate that is wide enough and not too wide, a device is read from where the band opens. -/
theorem placed_reads (most rate need carrier centre : Int) (hm : rate ≤ most) (h : 2 * need ≤ rate) :
    reads most rate need carrier (place rate need carrier centre) := by
  unfold reads place far; omega

/-- A rate that is too narrow is read from nowhere, so `place` is not asked there. -/
theorem narrow_reads_nowhere (most rate need carrier centre : Int) (h : rate / 2 < need) :
    ¬ reads most rate need carrier centre := by
  unfold reads far; omega

/-- A centre from which the carrier is read already is the band's own choice and stays. -/
theorem read_stays (most rate need carrier centre : Int) (h : reads most rate need carrier centre) :
    place rate need carrier centre = centre := by
  unfold reads at h; unfold place; omega

/-- No other centre that reads the carrier is nearer to the one the band asks for. -/
theorem nearest (most rate need carrier centre other : Int)
    (h : reads most rate need carrier other) :
    (place rate need carrier centre - centre).natAbs ≤ (other - centre).natAbs := by
  unfold reads at h; unfold place; omega

/-- All that the receiver needs on each side of the carrier lies in the span. -/
theorem in_view (most rate need carrier centre : Int) (h : reads most rate need carrier centre) :
    centre - rate / 2 ≤ carrier - need ∧ carrier + need ≤ centre + rate / 2 := by
  unfold reads far at h; omega

end Waveglass.Carrier
