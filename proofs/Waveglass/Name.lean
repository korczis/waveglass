/-! How long a name has stood: the sum `Stations::hear` keeps (native/stations.rs), in
milliseconds. Each reading adds the time since the last one, at most `most`, and nothing when the
clock went back or another name stood in between. -/
namespace Waveglass.Name

/-- What one reading adds, `gap` after the last. -/
def adds (most gap : Int) (same : Bool) : Int := if same then min most (max 0 gap) else 0

def stood (most : Int) (readings : List (Int × Bool)) : Int :=
  (readings.map fun r => adds most r.1 r.2).sum

theorem adds_bounded (most gap : Int) (same : Bool) (h : 0 ≤ most) :
    0 ≤ adds most gap same ∧ adds most gap same ≤ most := by
  unfold adds; split <;> omega

/-- `n` readings let a name stand no longer than `n` times the most: silence proves nothing. -/
theorem stood_bounded (most : Int) (h : 0 ≤ most) (l : List (Int × Bool)) :
    0 ≤ stood most l ∧ stood most l ≤ most * l.length := by
  induction l with
  | nil => simp [stood]
  | cons r l ih =>
    have a := adds_bounded most r.1 r.2 h
    simp only [stood, List.map_cons, List.sum_cons, List.length_cons] at *
    rw [Int.natCast_add, Int.mul_add]
    omega

/-- With the receiver's numbers (750 ms to count, 500 ms at most each) no name counts on fewer
than two readings after its first. -/
theorem two_more_at_least (l : List (Int × Bool)) (h : 750 ≤ stood 500 l) : 2 ≤ l.length := by
  have := (stood_bounded 500 (by omega) l).2
  omega

end Waveglass.Name
