/-! The waterfall's pixels: src/waterfall.js. -/
namespace Waveglass.Waterfall

/-! A frame at another frequency slides the rows by whole columns; what the rounding left over is
carried to the next slide. Both are counted in parts of a column, `rate` of them to one. -/

/-- The columns of a slide by `parts` with `carry` left over, and what is left over then. -/
def slide (rate carry parts : Int) : Int × Int :=
  let by_ := (2 * (parts + carry) + rate) / (2 * rate)
  (by_, parts + carry - by_ * rate)

/-- Never is more than half a column left over. -/
theorem slide_near (rate carry parts : Int) (h : 0 < rate) :
    -rate ≤ 2 * (slide rate carry parts).2 ∧ 2 * (slide rate carry parts).2 ≤ rate := by
  have m := Int.mul_ediv_add_emod (2 * (parts + carry) + rate) (2 * rate)
  have a := Int.emod_nonneg (2 * (parts + carry) + rate) (show 2 * rate ≠ 0 by omega)
  have b := Int.emod_lt_of_pos (2 * (parts + carry) + rate) (show 0 < 2 * rate by omega)
  have e : 2 * rate * ((2 * (parts + carry) + rate) / (2 * rate)) = 2 * ((2 * (parts + carry) + rate) / (2 * rate) * rate) := by
    rw [Int.mul_assoc, Int.mul_comm rate]
  unfold slide; dsimp only; omega

/-- The columns of each slide, one after another, and what is left over at the end. -/
def slides (rate carry : Int) : List Int → List Int × Int
  | [] => ([], carry)
  | p :: rest => let s := slide rate carry p; let r := slides rate s.2 rest; (s.1 :: r.1, r.2)

/-- However often the radio is tuned, the rows have moved as far as it did, to half a column: the
rounding does not add up. -/
theorem slides_true (rate : Int) (h : 0 < rate) (moves : List Int) (carry : Int) (c : -rate ≤ 2 * carry ∧ 2 * carry ≤ rate) :
    (slides rate carry moves).1.sum * rate + (slides rate carry moves).2 = moves.sum + carry ∧
    -rate ≤ 2 * (slides rate carry moves).2 ∧ 2 * (slides rate carry moves).2 ≤ rate := by
  induction moves generalizing carry with
  | nil => simpa [slides] using c
  | cons p rest ih =>
    have := ih (slide rate carry p).2 (slide_near rate carry p h)
    have e : (slide rate carry p).2 = p + carry - (slide rate carry p).1 * rate := rfl
    simp only [slides, List.sum_cons, Int.add_mul]
    omega

/-- The colour of a level `t` tenths of a decibel over the black: 48 dB are the ramp's 255 steps. -/
def level (t : Int) : Int := max 0 (min 255 ((2 * 255 * t + 480) / 960))

/-- It is one of the 256, and stronger is never darker. -/
theorem level_is_one (t : Int) : 0 ≤ level t ∧ level t ≤ 255 := by unfold level; omega
theorem level_grows {t u : Int} (h : t ≤ u) : level t ≤ level u := by unfold level; omega

/-- The stop of a ramp of `n` that colour `i` starts from, and the one it goes to. -/
def stops (n i : Nat) : Nat × Nat := (i * (n - 1) / 255, min (n - 1) (i * (n - 1) / 255 + 1))

/-- Both are there for every colour, and the last colour is the last stop itself. -/
theorem stops_there (n i : Nat) (h : 0 < n) (hi : i ≤ 255) : (stops n i).1 < n ∧ (stops n i).2 < n ∧ (stops n 255).1 = n - 1 := by
  have : i * (n - 1) / 255 ≤ n - 1 := Nat.div_le_of_le_mul (Nat.mul_le_mul_right _ hi)
  unfold stops; dsimp only; omega

/-- The rows filled after a frame of `by_` more. -/
def filled (rows was by_ : Nat) : Nat := min rows (was + by_)
theorem filled_fits (rows was by_ : Nat) : filled rows was by_ ≤ rows ∧ (was ≤ rows → was ≤ filled rows was by_) := by
  unfold filled; omega

/-- The part of the rows that a view from `a` to `b` shows, of rows that lie from `low` over `all`:
where it starts, from their left end, and how wide it is. -/
def part (low all a b : Int) : Int × Int :=
  let hold x := max low (min (low + all) x)
  (hold a - low, hold b - hold a)

/-- Nothing is asked of the canvas that it does not hold, however far the view moved ahead of the radio, -/
theorem part_inside (low all a b : Int) (h : 0 ≤ all) (o : a ≤ b) :
    0 ≤ (part low all a b).1 ∧ 0 ≤ (part low all a b).2 ∧ (part low all a b).1 + (part low all a b).2 ≤ all := by
  unfold part; dsimp only; omega

/-- and a view inside the rows is shown as it is. -/
theorem part_whole (low all a b : Int) (ha : low ≤ a) (o : a ≤ b) (hb : b ≤ low + all) : part low all a b = (a - low, b - a) := by
  unfold part; dsimp only; congr 1 <;> omega

/-- The columns alone, from a fresh canvas. -/
def columns (rate : Int) (moves : List Int) : List Int := (slides rate 0 moves).1

/-! The frames kept for the comparisons. Times are quarters of a second: at most 24 s of them, at most
300, and none from before a pause of more than two seconds or a clock that went back. -/

/-- The oldest go while there are too many or they are too old. -/
def drop (t : Int) : List Int → List Int
  | [] => []
  | a :: rest => if rest.length + 1 > 300 ∨ t - a > 96 then drop t rest else a :: rest

/-- What is kept after a frame at `t`. -/
def keep (kept : List Int) (t : Int) : List Int :=
  let same := match kept.getLast? with
    | some p => if t < p ∨ t - p > 8 then [] else kept
    | none => kept
  drop t (same ++ [t])

theorem drop_few (t : Int) (l : List Int) : (drop t l).length ≤ 300 := by
  induction l with
  | nil => simp [drop]
  | cons a rest ih =>
    unfold drop; split
    · exact ih
    · simp only [List.length_cons]; omega

/-- The memory is bounded, however long the page is open, -/
theorem keep_few (kept : List Int) (t : Int) : (keep kept t).length ≤ 300 := drop_few ..

theorem drop_newest (t : Int) (l : List Int) : (drop t (l ++ [t])).getLast? = some t := by
  induction l with
  | nil => simp [drop]
  | cons a rest ih =>
    rw [List.cons_append]; unfold drop; split
    · exact ih
    · rw [← List.cons_append, List.getLast?_append]; rfl

/-- the frame just heard is always in it, -/
theorem keep_newest (kept : List Int) (t : Int) : (keep kept t).getLast? = some t := drop_newest ..

theorem drop_recent (t : Int) (l : List Int) (o : l.Pairwise (· ≤ ·)) : ∀ a ∈ drop t l, t - a ≤ 96 := by
  induction l with
  | nil => simp [drop]
  | cons b rest ih =>
    rw [List.pairwise_cons] at o
    unfold drop; split
    · exact ih o.2
    · intro a m
      rcases List.mem_cons.1 m with rfl | m
      · omega
      · have := o.1 a m; omega

theorem drop_sorted (t : Int) (l : List Int) (o : l.Pairwise (· ≤ ·)) : (drop t l).Pairwise (· ≤ ·) := by
  induction l with
  | nil => simp [drop]
  | cons a rest ih =>
    unfold drop; split
    · exact ih (List.pairwise_cons.1 o).2
    · exact o

/-- and they stand in the order they came, none of them older than 24 s, whatever the clock did. -/
theorem keep_24s (kept : List Int) (t : Int) (o : kept.Pairwise (· ≤ ·)) :
    (keep kept t).Pairwise (· ≤ ·) ∧ ∀ a ∈ keep kept t, t - a ≤ 96 := by
  suffices s : ((match kept.getLast? with
      | some p => if t < p ∨ t - p > 8 then [] else kept
      | none => kept) ++ [t]).Pairwise (· ≤ ·) from ⟨drop_sorted t _ s, drop_recent t _ s⟩
  split
  · next p e =>
    split
    · simp
    · obtain ⟨ys, rfl⟩ := List.getLast?_eq_some_iff.1 e
      have q := List.pairwise_append.1 o
      refine List.pairwise_append.2 ⟨o, by simp, fun a m b n => ?_⟩
      rw [List.mem_singleton.1 n]
      rcases List.mem_append.1 m with m | m
      · have := q.2.2 a m p (by simp); omega
      · rw [List.mem_singleton.1 m]; omega
  · next e => rw [List.getLast?_eq_none_iff.1 e]; simp

/-- The frames of these times, one after another. -/
def remember (times : List Int) : List Int := times.foldl keep []

theorem remember_sorted (times kept : List Int) (o : kept.Pairwise (· ≤ ·)) : (times.foldl keep kept).Pairwise (· ≤ ·) := by
  induction times generalizing kept with
  | nil => exact o
  | cons t rest ih => exact ih _ (keep_24s kept t o).1

/-- The row, of the 96 from `high` down to `low` dB, that counts a power. -/
def cell (low high db : Int) : Int := (high - db) * 96 / (high - low)

/-- It is one of them exactly for what is in view: nothing is counted at the edge that lies past it. -/
theorem cell_in_view (low high db : Int) (h : low < high) :
    (0 ≤ cell low high db ∧ cell low high db < 96) ↔ (low < db ∧ db ≤ high) := by
  unfold cell
  rw [Int.ediv_lt_iff_lt_mul (by omega), Int.le_ediv_iff_mul_le (by omega)]
  omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard columns 8 [4, 4, 4, 4] = [1, 0, 1, 0]
#guard columns 8 [3, 3, 3, -3, -3, -3] = [0, 1, 0, 0, -1, 0]
#guard columns 8 [16, -40] = [2, -5]
#guard columns 8 [-4, -4] = [0, -1]
#guard level (-50) = 0
#guard level 0 = 0
#guard level 240 = 128
#guard level 100 = 53
#guard level 480 = 255
#guard level 900 = 255
#guard stops 5 0 = (0, 1)
#guard stops 5 100 = (1, 2)
#guard stops 5 255 = (4, 4)
#guard filled 10 0 3 = 3
#guard filled 10 9 3 = 10
#guard filled 10 4 0 = 4
#guard remember [] = []
#guard remember [0, 1, 2] = [0, 1, 2]
#guard remember [0, 8, 16] = [0, 8, 16]
#guard remember [0, 8, 17] = [17]
#guard remember [5, 6, 4, 4] = [4, 4]
#guard remember [0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96] = [0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96]
#guard remember [0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 98] = [8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 98]
#guard cell (-100) (-4) (-4) = 0
#guard cell (-100) (-4) (-50) = 46
#guard cell (-100) (-4) (-99) = 95
#guard cell (-100) (-4) (-100) = 96
#guard cell (-100) (-4) (-3) = -1
#guard cell (-90) (-42) (-43) = 2
#guard part 94 8 94 102 = (0, 8)
#guard part 94 8 96 98 = (2, 2)
#guard part 94 8 92 96 = (0, 2)
#guard part 94 8 100 104 = (6, 2)
#guard part 94 8 110 112 = (8, 0)

end Waveglass.Waterfall
