/-! When a channel is open, and its share of the time: `read` and `duty` of src/activity.js. Levels are
whole dB over the noise, times ms. -/
namespace Waveglass.Activity

/-- An open channel, and since when it is under the closing level. -/
structure Gate where
  isOpen : Bool
  below : Option Nat
deriving DecidableEq

/-- One look at `t`: it opens at 10 dB, and closes once it stayed under 7 for 400 ms. -/
def look (g : Gate) (t : Nat) (snr : Int) : Gate :=
  let below := if 7 ≤ snr then none else some (g.below.getD t)
  if !g.isOpen && decide (10 ≤ snr) then ⟨true, below⟩
  else match below with
    | some b => ⟨g.isOpen && decide (t < b + 400), below⟩
    | none => ⟨g.isOpen, none⟩

/-- A level between the two leaves it as it was: noise at one of them does not chop a transmission up. -/
theorem between_nothing_changes (g : Gate) (t : Nat) (snr : Int) (h : 7 ≤ snr) (k : snr < 10) :
    (look g t snr).isOpen = g.isOpen := by
  have : ¬ 10 ≤ snr := by omega
  simp [look, h, this]

/-- It never opens under the opening level. -/
theorem opens_only_loud (g : Gate) (t : Nat) (snr : Int) (h : g.isOpen = false) (k : (look g t snr).isOpen = true) :
    10 ≤ snr := by
  apply Classical.byContradiction
  intro n
  simp only [look, h, n] at k
  split at k
  · simp_all
  · split at k <;> simp at k

/-- A pause of speech shorter than 400 ms closes nothing. -/
theorem pause_is_kept (g : Gate) (t b : Nat) (snr : Int) (o : g.isOpen = true) (h : g.below = some b) (k : t < b + 400) :
    (look g t snr).isOpen = true := by
  simp only [look, o, h]
  by_cases s : 7 ≤ snr <;> simp [s, k]

/-- One that stays silent is closed by then. -/
theorem silence_closes (g : Gate) (t b : Nat) (snr : Int) (o : g.isOpen = true) (h : g.below = some b) (k : b + 400 ≤ t)
    (q : snr < 7) : (look g t snr).isOpen = false := by
  have : ¬ 7 ≤ snr := by omega
  simp [look, o, h, this]; omega

/-- Whether it was open after each look, one every 100 ms. -/
def looks (g : Gate) (t : Nat) : List Int → List Bool
  | [] => []
  | s :: rest => let n := look g t s; n.isOpen :: looks n (t + 100) rest
def opened (levels : List Int) : List Bool := looks ⟨false, none⟩ 100 levels

/-- How long the transmissions of `log`, newest first, lasted since `since`. -/
def used (since : Nat) : List (Nat × Nat) → Nat
  | [] => 0
  | (a, b) :: rest => (b - max a since) + used since rest

/-- Each ends before the next one begins, and the newest by `t`. -/
def apart (t : Nat) : List (Nat × Nat) → Prop
  | [] => True
  | (a, b) :: rest => a ≤ b ∧ b ≤ t ∧ apart a rest

/-- A share of the time is never above the whole. -/
theorem never_above_the_whole (log : List (Nat × Nat)) (since t : Nat) (h : apart t log) : used since log ≤ t - since := by
  induction log generalizing t with
  | nil => simp [used]
  | cons e rest ih =>
    obtain ⟨a, b⟩ := e
    obtain ⟨h1, h2, h3⟩ := h
    have := ih a h3
    simp only [used]
    omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard opened [0, 9, 10, 8, 7, 6, 6, 6, 6, 6, 6, 0] = [false, false, true, true, true, true, true, true, true, false, false, false]
#guard opened [12, 0, 0, 0, 0, 9, 0, 0, 0, 0, 0, 9, 10] = [true, true, true, true, true, true, true, true, true, true, false, false, true]
#guard opened [7, 8, 9, 9, 9] = [false, false, false, false, false]
#guard opened [30, 6, 7, 6, 7, 6, 7, 6, 6, 6, 6, 6] = [true, true, true, true, true, true, true, true, true, true, true, false]
#guard used 100 [] = 0
#guard used 100 [(1000, 3000)] = 2000
#guard used 100 [(9000, 9500), (4000, 7000), (500, 3000)] = 6000
#guard used 2000 [(121000, 121500), (500, 3000)] = 1500

end Waveglass.Activity
