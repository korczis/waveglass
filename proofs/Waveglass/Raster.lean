import Waveglass.Pan
/-! The tuning grid: `next` and `snap` of src/stations.js and `along` of src/pan.js, in whole Hz.

A grid is a step `s` and the place `o` where it starts. CB's channels stand at 26.965, 26.975 MHz and so on:
10 kHz apart, and none of them a multiple of 10 kHz. -/
namespace Waveglass.Raster

def OnGrid (o s x : Int) : Prop := (x - o) % s = 0

def up (o s x : Int) : Int := ((x - o) / s + 1) * s + o
def down (o s x : Int) : Int := (-(-(x - o) / s) - 1) * s + o
/-- `Math.round` takes the half upwards. -/
def snap (o s x : Int) : Int := (2 * (x - o) + s) / (2 * s) * s + o
/-- The station taken along by `Pan.station`, on a grid that starts at `o`. -/
def station (o lo hi reach s listen freq : Int) : Int :=
  Pan.station (lo - o) (hi - o) reach s (listen - o) (freq - o) + o

theorem mul_on_grid (o s k : Int) : OnGrid o s (k * s + o) := by
  unfold OnGrid
  rw [Int.add_sub_cancel]
  exact Int.mul_emod_left k s

theorem up_on_grid (o s x : Int) : OnGrid o s (up o s x) := mul_on_grid o s _
theorem down_on_grid (o s x : Int) : OnGrid o s (down o s x) := mul_on_grid o s _
theorem snap_on_grid (o s x : Int) : OnGrid o s (snap o s x) := mul_on_grid o s _

/-- A step up lands strictly above, and never past the nearest place of the grid. -/
theorem up_is_next (o s x : Int) (hs : 0 < s) : x < up o s x ∧ up o s x ≤ x + s := by
  have h1 := Int.mul_ediv_add_emod (x - o) s
  have h2 := Int.emod_nonneg (x - o) (by omega : s ≠ 0)
  have h3 := Int.emod_lt_of_pos (x - o) hs
  unfold up
  rw [Int.add_mul, Int.one_mul, Int.mul_comm]
  omega

theorem down_is_next (o s x : Int) (hs : 0 < s) : down o s x < x ∧ x - s ≤ down o s x := by
  have h1 := Int.mul_ediv_add_emod (-(x - o)) s
  have h2 := Int.emod_nonneg (-(x - o)) (by omega : s ≠ 0)
  have h3 := Int.emod_lt_of_pos (-(x - o)) hs
  unfold down
  rw [Int.sub_mul, Int.one_mul, Int.neg_mul, Int.mul_comm]
  omega

/-- From a channel, a step up is the channel one step above it, exactly. -/
theorem up_from_channel (o s x : Int) (h : OnGrid o s x) : up o s x = x + s := by
  have h1 := Int.mul_ediv_add_emod (x - o) s
  unfold OnGrid at h
  unfold up
  rw [Int.add_mul, Int.one_mul, Int.mul_comm]
  omega

/-- The station taken along stays within the receiver's reach on every grid. -/
theorem station_in_reach (o lo hi reach s listen freq : Int)
    (hs : 0 < s) (hr : s ≤ 2 * reach) (h : lo ≤ freq ∧ freq ≤ hi) :
    station o lo hi reach s listen freq - freq ≤ reach ∧
    freq - station o lo hi reach s listen freq ≤ reach := by
  have := Pan.station_in_reach (lo - o) (hi - o) reach s (listen - o) (freq - o) hs hr (by omega)
  unfold station
  omega

end Waveglass.Raster
