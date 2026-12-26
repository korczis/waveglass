/-! What a radio takes: `Gain::takes` and `inside` of native/radio/tuning.rs, and the grid of its frames,
`due` of native/radio/engine.rs. -/
namespace Waveglass.Tuning

def takes (min max step db : Int) : Bool := decide (min ≤ db ∧ db ≤ max ∧ (db - min) % step = 0)

/-- A level is taken when it is a whole number of steps above the lowest, and no other is. -/
theorem takes_iff (min max step db : Int) :
    takes min max step db = true ↔ db ≤ max ∧ min ≤ db ∧ ∃ k : Int, db = min + step * k := by
  simp only [takes, decide_eq_true_eq]
  constructor
  · intro ⟨l, m, s⟩
    exact ⟨m, l, (db - min) / step, by have := Int.mul_ediv_add_emod (db - min) step; omega⟩
  · intro ⟨m, l, k, h⟩
    refine ⟨l, m, ?_⟩
    have : db - min = step * k := by omega
    rw [this, Int.mul_emod_right]

/-- Half of the widest channel, and how far beyond it its filter stops. -/
def pass : Int := 130000
def stop : Int := 60000
def reach (rate : Int) : Int := min (rate / 2 - pass - stop) (rate * 45 / 100)
def inside (listen freq rate : Int) : Prop := freq - reach rate ≤ listen ∧ listen ≤ freq + reach rate

/-- A channel that is let in lies in the band whole, its filter's edges too, on both sides. -/
theorem whole (listen freq rate : Int) (h : inside listen freq rate) :
    freq - rate / 2 ≤ listen - pass - stop ∧ listen + pass + stop ≤ freq + rate / 2 := by
  unfold inside reach at h; omega

/-- The centre is always taken in a band of the narrowest rate there is. -/
theorem centre (freq rate : Int) (h : 400000 ≤ rate) : inside freq freq rate := by
  unfold inside reach pass stop; omega

/-- The time of the next frame: on the grid, unless the radio is behind it. -/
def due (next every now : Nat) : Nat := max (next + every) now

/-- `n` frames later the next is due at least `n` intervals on: never more frames than were asked for. -/
theorem no_faster (every start : Nat) (at_ : List Nat) :
    start + at_.length * every ≤ at_.foldl (fun next now => due next every now) start := by
  induction at_ generalizing start with
  | nil => simp
  | cons now l ih =>
    have := ih (due start every now)
    have : start + every ≤ due start every now := by unfold due; omega
    simp only [List.foldl_cons, List.length_cons, Nat.add_mul, Nat.one_mul]
    omega

/-- A frame made in time leaves the grid where it was: a block's length is not added to each interval. -/
theorem on_grid (next every now : Nat) (h : now ≤ next + every) : due next every now = next + every := by
  unfold due; omega

end Waveglass.Tuning
