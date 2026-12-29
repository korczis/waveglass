import Waveglass.Order
/-! What the panels of a band's view compute before they draw: src/panels/occupancy.js,
src/panels/density.js, src/panels/channels.js and src/panels/activity.js. Each list of cases is
answered alike by the page's code in test/panels.test.mjs. -/
namespace Waveglass.Panels

/-! Occupancy: a channel was on the air for `n` of `d` parts of the time. -/

/-- The share in whole percent. -/
def percent (n d : Nat) : Nat := (200 * n + d) / (2 * d)
/-- More than half the time. -/
def busy (n d : Nat) : Bool := decide (d < 2 * n)

/-- No bar leaves its axis. -/
theorem percent_bounded (n d : Nat) (h : n ≤ d) : percent n d ≤ 100 := by
  unfold percent
  rcases Nat.eq_zero_or_pos d with rfl | pos
  · simp
  · exact Nat.le_of_lt_succ ((Nat.div_lt_iff_lt_mul (by omega)).2 (by omega))

/-- The sentence under the bars agrees with them: one it counts stands at half or above, and one it
does not count at half or below. -/
theorem busy_seen (n d : Nat) (pos : 0 < d) :
    (busy n d = true → 50 ≤ percent n d) ∧ (busy n d = false → percent n d ≤ 50) := by
  unfold busy percent
  constructor
  · intro h
    have := of_decide_eq_true h
    exact (Nat.le_div_iff_mul_le (by omega)).2 (by omega)
  · intro h
    have := of_decide_eq_false h
    exact Nat.le_of_lt_succ ((Nat.div_lt_iff_lt_mul (by omega)).2 (by omega))

/-- [n, d, percent, busy] -/
def shareCases : List (Nat × Nat × Nat × Bool) :=
  [(0, 8, 0, false), (1, 8, 13, false), (4, 8, 50, false), (5, 8, 63, true), (8, 8, 100, true),
   (127, 256, 50, false), (128, 256, 50, false), (129, 256, 50, true), (255, 256, 100, true)]
theorem share_cases : ∀ c ∈ shareCases, (percent c.1 c.2.1, busy c.1 c.2.1) = c.2.2 := by decide

/-! Density: how opaque a cell is that holds `n` of `d` parts of the most it can. The page draws
330 times the root of the share, rounded, 255 at most: that is the number of the k from 1 to 255
with k - 1/2 at most that root, and squared there is no root left. -/

def shade (n d : Nat) : Nat := (List.range 255).countP fun k => decide ((2 * k + 1) ^ 2 * d ≤ 660 ^ 2 * n)

/-- It fits the byte it is written to. -/
theorem shade_bounded (n d : Nat) : shade n d ≤ 255 := by
  have := List.countP_le_length (p := fun k => decide ((2 * k + 1) ^ 2 * d ≤ 660 ^ 2 * n)) (l := List.range 255)
  simpa [shade] using this

/-- Darker is more often, as the panel says: what was seen more is never drawn fainter. -/
theorem shade_grows (d : Nat) {n m : Nat} (h : n ≤ m) : shade n d ≤ shade m d :=
  List.countP_mono_left fun _ _ hk =>
    decide_eq_true (Nat.le_trans (of_decide_eq_true hk) (Nat.mul_le_mul_left _ h))

/-- The frequency `x` pixels into a drawing `w` wide, times `2 * w` so that it is whole. -/
def at_ (freq rate x w : Int) : Int := (2 * freq - rate) * w + 2 * (x * rate)

/-- A click inside the drawing never leaves the span. -/
theorem at_inside (freq rate x w : Int) (r : 0 ≤ rate) (lo : 0 ≤ x) (hi : x ≤ w) :
    (2 * freq - rate) * w ≤ at_ freq rate x w ∧ at_ freq rate x w ≤ (2 * freq + rate) * w := by
  have a := Int.mul_nonneg lo r
  have b := Int.mul_le_mul_of_nonneg_right hi r
  have e : (2 * freq + rate) * w = (2 * freq - rate) * w + 2 * (w * rate) := by
    rw [Int.add_mul, Int.sub_mul, Int.mul_comm w rate]; omega
  unfold at_; omega

/-- [n, d, shade] -/
def shadeCases : List (Nat × Nat × Nat) :=
  [(0, 1024, 0), (1, 1024, 10), (2, 1024, 15), (10, 1024, 33), (100, 1024, 103), (256, 1024, 165),
   (600, 1024, 253), (612, 1024, 255), (1024, 1024, 255)]
set_option maxRecDepth 4000 in
theorem shade_cases : ∀ c ∈ shadeCases, shade c.1 c.2.1 = c.2.2 := by decide

/-- [freq, rate, x, w, 2 w times the frequency there] -/
def atCases : List (Int × Int × Int × Int × Int) :=
  [(98000000, 8000000, 0, 320, 60160000000), (98000000, 8000000, 80, 320, 61440000000),
   (98000000, 8000000, 160, 320, 62720000000), (98000000, 8000000, 320, 320, 65280000000)]
theorem at_cases : ∀ c ∈ atCases, at_ c.1 c.2.1 c.2.2.1 c.2.2.2.1 = c.2.2.2.2 := by decide

/-! Channels: a tile stands by whether it is planned, then by its frequency. -/

/-- What a tile stands by, for `Order.first`, which decides between any two and runs in no circle. -/
def tile (planned : Bool) (hz : Nat) : Int × Nat := (if planned then 0 else 1, hz)

/-- Whatever nobody planned comes after all of the plan. -/
theorem plan_first (a b : Nat) : Order.first (tile true a) (tile false b) := by simp [tile, Order.first]

/-- Within each half the lower frequency comes first. -/
theorem by_frequency (p : Bool) (a b : Nat) : Order.first (tile p a) (tile p b) ↔ a < b := by
  simp [tile, Order.first]

/-- The bar of a level of `t` tenths of a decibel: percent of 50 dB, in steps of five. -/
def bar (t : Nat) : Nat := (2 * min t 500 + 25) / 50 * 5

/-- It fits its frame, stands on a step, grows with the level and is off by half a step at most. -/
theorem bar_bounded (t : Nat) : bar t ≤ 100 := by unfold bar; omega
theorem bar_on_step (t : Nat) : 5 ∣ bar t := ⟨_, Nat.mul_comm ..⟩
theorem bar_grows {t u : Nat} (h : t ≤ u) : bar t ≤ bar u := by unfold bar; omega
theorem bar_near (t : Nat) (h : t ≤ 500) : 10 * bar t ≤ 2 * t + 25 ∧ 2 * t ≤ 10 * bar t + 25 := by unfold bar; omega

/-- Twice the way to scroll for a tile from `top` to `bottom` in a box from `boxTop` to `boxBottom`. -/
def scroll (top bottom boxTop boxBottom : Int) : Int :=
  if top < boxTop ∨ bottom > boxBottom then 2 * (top - boxTop) - ((boxBottom - boxTop) - (bottom - top)) else 0

/-- A tile that is not all in view is scrolled to the middle: as much of the box is above it as below. -/
theorem scrolled_to_middle (top bottom boxTop boxBottom : Int) (h : top < boxTop ∨ bottom > boxBottom) :
    2 * (top - boxTop) - scroll top bottom boxTop boxBottom = 2 * (boxBottom - bottom) + scroll top bottom boxTop boxBottom := by
  unfold scroll; rw [ite_eq_left h]; omega

/-- One in view moves nothing. -/
theorem seen_stays (top bottom boxTop boxBottom : Int) (a : boxTop ≤ top) (b : bottom ≤ boxBottom) :
    scroll top bottom boxTop boxBottom = 0 := by unfold scroll; rw [ite_eq_right (by omega)]

/-- [tenths of a decibel, percent] -/
def barCases : List (Nat × Nat) :=
  [(0, 0), (12, 0), (13, 5), (37, 5), (38, 10), (250, 50), (487, 95), (488, 100), (500, 100), (900, 100)]
theorem bar_cases : ∀ c ∈ barCases, bar c.1 = c.2 := by decide

/-- [top, bottom, the box's top and bottom, twice the way] -/
def scrollCases : List (Int × Int × Int × Int × Int) :=
  [(100, 156, 100, 400, 0), (344, 400, 100, 400, 0), (99, 155, 100, 400, -246), (345, 401, 100, 400, 246),
   (900, 956, 100, 400, 1356)]
theorem scroll_cases : ∀ c ∈ scrollCases, scroll c.1 c.2.1 c.2.2.1 c.2.2.2.1 = c.2.2.2.2 := by decide

/-! Activity: a line `w` pixels wide is the last `window` ms, `now` at its right end. Places are in
parts of a pixel, `window` of them to one, so that they are whole. -/

/-- Where a moment `ago` ms before now stands. -/
def place (window w ago : Int) : Int := (window - ago) * w

/-- A transmission from `began` to `ended` ms ago: its left end and its width. -/
def span (window w began ended : Int) : Int × Int :=
  let left := max 0 (min ((w - 2) * window) (place window w began))
  (left, max (2 * window) (place window w ended - left))

/-- Every transmission of the window stands on its line, whole and at least two pixels wide: also one
that begins now, and one that began before the line does. -/
theorem span_seen (window w began ended : Int) (hw : 2 ≤ w) (pos : 0 < window)
    (e0 : 0 ≤ ended) :
    0 ≤ (span window w began ended).1 ∧ 2 * window ≤ (span window w began ended).2 ∧
      (span window w began ended).1 + (span window w began ended).2 ≤ w * window := by
  have a : place window w ended ≤ w * window := by
    unfold place; rw [Int.mul_comm w]; exact Int.mul_le_mul_of_nonneg_right (by omega) (by omega)
  have b : (w - 2) * window = w * window - 2 * window := Int.sub_mul ..
  have c : 0 ≤ (w - 2) * window := Int.mul_nonneg (by omega) (by omega)
  unfold span; dsimp only; omega

/-- One long enough to be seen as it is stands exactly where it was. -/
theorem span_true (window w began ended : Int) (from_ : 0 ≤ place window w began)
    (long : place window w began + 2 * window ≤ place window w ended)
    (inside : place window w ended ≤ w * window) :
    span window w began ended = (place window w began, place window w ended - place window w began) := by
  have b : (w - 2) * window = w * window - 2 * window := Int.sub_mul ..
  unfold span; dsimp only
  have l : max 0 (min ((w - 2) * window) (place window w began)) = place window w began := by omega
  rw [l]; congr 1; omega

/-- [began and ended ms ago, left, width] on a line of 480 pixels for 120000 ms -/
def spanCases : List (Int × Int × Int × Int) :=
  [(0, 0, 57360000, 240000), (100, 0, 57360000, 240000), (60000, 30000, 28800000, 14400000),
   (130000, 119900, 0, 240000), (150000, 0, 0, 57600000), (1000, 900, 57120000, 240000)]
theorem span_cases : ∀ c ∈ spanCases, span 120000 480 c.1 c.2.1 = c.2.2 := by decide

/-! The board of stations: src/panels/stations.js. The station tuned in is brought into view once, under
the search and the headings that stand over the list. -/

/-- Where a row `y` from the top of a box `high` tall stands after it, `over` of the box covered. -/
def shown (high over_ y row : Int) : Int := if y < over_ ∨ y + row > high then (high + over_) / 2 else y

/-- It is in view, whole, wherever it was, where there is room for two; -/
theorem shown_whole (high over_ y row : Int) (tall : 0 ≤ row) (room : 2 * row ≤ high - over_) :
    over_ ≤ shown high over_ y row ∧ shown high over_ y row + row ≤ high := by unfold shown; split <;> omega

/-- and one that was in view does not move. -/
theorem shown_stays (high over_ y row : Int) (a : over_ ≤ y) (b : y + row ≤ high) : shown high over_ y row = y := by
  unfold shown; split <;> omega

/-- [height of the box, of what covers it, top of the row, its height, its top then] -/
def shownCases : List (Int × Int × Int × Int × Int) :=
  [(300, 100, 100, 40, 100), (300, 100, 99, 40, 200), (300, 100, 260, 40, 260), (300, 100, 261, 40, 200), (300, 100, -900, 40, 200), (300, 100, 4000, 40, 200)]
theorem shown_cases : ∀ c ∈ shownCases, shown c.1 c.2.1 c.2.2.1 c.2.2.2.1 = c.2.2.2.2 := by decide

end Waveglass.Panels
