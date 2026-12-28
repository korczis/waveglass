/-! When a channel is open, its share of the time, which of two neighbours transmits and where a wide
sender stands: `read`, `time`, `lit` and `middle` of src/activity.js. Levels are whole dB over the noise,
times ms. How deep a skirt is (`spill`) is measured, not proven: test/activity.test.mjs, on samples. -/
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

/-- On the air in each look, and never longer than the radio looked: a share of the time looked at is
a share, wherever the centre went between two looks. -/
theorem on_air_within_looks (since : Nat) (looks : List ((Nat × Nat) × List (Nat × Nat)))
    (h : ∀ l ∈ looks, apart l.1.2 l.2) :
    (looks.map fun l => used (max l.1.1 since) l.2).sum ≤ used since (looks.map (·.1)) := by
  induction looks with
  | nil => simp [used]
  | cons l rest ih =>
    have more := ih fun x m => h x (by simp [m])
    have one := never_above_the_whole l.2 (max l.1.1 since) l.1.2 (h l (by simp))
    obtain ⟨⟨a, b⟩, log⟩ := l
    simp only [List.map_cons, List.sum_cons, used] at one more ⊢
    omega

/-- A channel by its number in the raster, the strongest level in it and the one at its middle. -/
abbrev Row := Nat × Int × Int

/-- How far the skirt of one is down at the middle of the other, by the channels between them. -/
def skirt (spill : List Int) (o r : Row) : Int := spill.getD (max o.1 r.1 - min o.1 r.1) 60

/-- What a louder one that was judged holds against the next: the strongest of its levels where it is on,
the one at its middle where it is not. -/
def against (o : Row × Bool) : Int := if o.2 then o.1.2.1 else o.1.2.2

/-- Whether none of the louder ones explains the level of `r`. -/
def clear (spill : List Int) (louder : List (Row × Bool)) (r : Row) : Bool :=
  decide (7 ≤ r.2.1) && louder.all fun o => decide (against o - skirt spill o.1 r + 3 ≤ r.2.2)

/-- Each of `rows`, the loudest first, and whether it is in use. -/
def judged (spill : List Int) : List (Row × Bool) → List Row → List (Row × Bool)
  | louder, [] => louder
  | louder, r :: rest => judged spill (louder ++ [(r, clear spill louder r)]) rest
def found (spill : List Int) (rows : List Row) : List Nat :=
  ((judged spill [] rows).filter (·.2)).map (·.1.1)

/-- What was judged stays: a later one never puts out an earlier. -/
theorem judged_stays (spill : List Int) (rows : List Row) (louder : List (Row × Bool)) (x : Row × Bool)
    (h : x ∈ louder) : x ∈ judged spill louder rows := by
  induction rows generalizing louder with
  | nil => exact h
  | cons r rest ih => exact ih _ (by simp [h])

/-- The loudest is always counted. -/
theorem loudest_counts (spill : List Int) (r : Row) (rest : List Row) (h : 7 ≤ r.2.1) :
    (r, true) ∈ judged spill [] (r :: rest) := by
  have c : clear spill [] r = true := by simp [clear, h]
  simp only [judged, c]
  exact judged_stays _ _ _ _ (by simp)

/-- A level that the skirt of a louder one in use explains lights nothing. -/
theorem skirt_lights_nothing (spill : List Int) (louder : List (Row × Bool)) (o r : Row)
    (m : (o, true) ∈ louder) (h : r.2.2 ≤ o.2.1 - skirt spill o r) : clear spill louder r = false := by
  simp only [clear, Bool.and_eq_false_iff, List.all_eq_false]
  exact .inr ⟨(o, true), m, by simp [against]; omega⟩

/-- And one that stands clear of every louder one counts, however many there are. -/
theorem clear_counts (spill : List Int) (louder : List (Row × Bool)) (rest : List Row) (r : Row) (q : 7 ≤ r.2.1)
    (h : ∀ o ∈ louder, against o - skirt spill o.1 r + 3 ≤ r.2.2) :
    (r, true) ∈ judged spill louder (r :: rest) := by
  have c : clear spill louder r = true := by
    simp only [clear, Bool.and_eq_true, List.all_eq_true, decide_eq_true_eq]
    exact ⟨q, h⟩
  simp only [judged, c]
  exact judged_stays _ _ _ _ (by simp)

/-- The middle of a sender that fills `full`, seen from `lo` to `hi`; an end outside the span is none. -/
def middle : Option Int → Option Int → Int → Option Int
  | none, none, _ => none
  | none, some hi, full => some (hi - full / 2)
  | some lo, none, full => some (lo + full / 2)
  | some lo, some hi, _ => some ((lo + hi) / 2)

/-- One that the end of the span cuts is placed where the whole of it would be. -/
theorem cut_is_placed_as_whole (lo half : Int) :
    middle (some lo) none (2 * half) = middle (some lo) (some (lo + 2 * half)) (2 * half) ∧
    middle none (some (lo + 2 * half)) (2 * half) = middle (some lo) (some (lo + 2 * half)) (2 * half) := by
  constructor <;> simp only [middle, Option.some.injEq] <;> omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard opened [0, 9, 10, 8, 7, 6, 6, 6, 6, 6, 6, 0] = [false, false, true, true, true, true, true, true, true, false, false, false]
#guard opened [12, 0, 0, 0, 0, 9, 0, 0, 0, 0, 0, 9, 10] = [true, true, true, true, true, true, true, true, true, true, false, false, true]
#guard opened [7, 8, 9, 9, 9] = [false, false, false, false, false]
#guard opened [30, 6, 7, 6, 7, 6, 7, 6, 6, 6, 6, 6] = [true, true, true, true, true, true, true, true, true, true, true, false]
#guard used 100 [] = 0
#guard used 100 [(1000, 3000)] = 2000
#guard used 100 [(9000, 9500), (4000, 7000), (500, 3000)] = 6000
#guard used 2000 [(121000, 121500), (500, 3000)] = 1500
-- skirts 25 dB down at the next channel and 50 at the one after
#guard found [0, 25, 50] [(4, 40, 40)] = [4]
#guard found [0, 25, 50] [(4, 40, 40), (3, 15, 15), (5, 15, 14), (6, 0, 0)] = [4]
#guard found [0, 25, 50] [(4, 34, 34), (3, 30, 30), (5, 28, 28), (9, 20, 20)] = [4, 3, 5, 9]
#guard found [0, 25, 50] [(4, 40, 40), (5, 30, 17), (6, 12, 12)] = [4, 6]
#guard found [0, 25, 50] [(4, 40, 40), (5, 30, 18)] = [4, 5]
-- neighbours the transform cannot tell apart: the louder one
#guard found [0, 0, 25] [(4, 40, 40), (5, 40, 40), (6, 39, 39)] = [4]
#guard found [0, 0, 25] [(4, 40, 40), (6, 39, 39)] = [4, 6]
#guard found [0, 25] [(4, 6, 6)] = []
#guard middle (some 2428) (some 2446) 18 = some 2437
#guard middle none (some 2441) 18 = some 2432
#guard middle (some 2433) none 18 = some 2442
#guard middle none none 18 = none

end Waveglass.Activity
