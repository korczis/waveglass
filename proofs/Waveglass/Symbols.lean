/-! A signal received as points: the window of the newest ones (`Window` of native/symbols.rs, `newest` of
src/dsp.js), the room its channel needs (`live_blocks` of native/receiver.rs), a setting told in whole numbers
(`Plan::told` of native/profile/lib.rs) and where a point is drawn (src/panels/constellation.js). -/
namespace Waveglass.Symbols

/-! ### The newest points -/

/-- The last `n` of what there is. -/
def keep (n : Nat) (l : List α) : List α := l.drop (l.length - n)

/-- A frame never carries more than that. -/
theorem keep_bounded (n : Nat) (l : List α) : (keep n l).length ≤ n := by
  simp only [keep, List.length_drop]; omega

/-- What there was before may be cut first: the window after a block is that of the whole stream. -/
theorem keep_before (n : Nat) (a b : List α) : keep n (keep n a ++ b) = keep n (a ++ b) := by
  simp only [keep, List.length_append, List.length_drop]
  rw [List.drop_append, List.drop_append, List.drop_drop, List.length_drop]
  congr 1 <;> congr 1 <;> omega

/-- So may the block itself. -/
theorem keep_within (n : Nat) (a b : List α) : keep n (a ++ keep n b) = keep n (a ++ b) := by
  simp only [keep, List.length_append, List.length_drop]
  rw [List.drop_append, List.drop_append, List.drop_drop]
  rcases Nat.le_total b.length n with h | h
  · rw [Nat.sub_eq_zero_of_le h]; simp
  · rw [List.drop_eq_nil_of_le (as := a) (by omega), List.drop_eq_nil_of_le (as := a) (by omega)]
    congr 2; omega

/-- However a stream was cut into blocks, the same points stand in the window. -/
theorem cut_does_not_matter (n : Nat) (blocks : List (List α)) (l : List α) :
    blocks.foldl (fun w b => keep n (w ++ keep n b)) (keep n l) = keep n (l ++ blocks.flatten) := by
  induction blocks generalizing l with
  | nil => simp
  | cons b rest ih =>
    simp only [List.foldl_cons, List.flatten_cons]
    rw [keep_before, keep_within, ih, List.append_assoc]

/-- [n, what was there, the block, the window after it] -/
def windowCases : List (Nat × List Nat × List Nat × List Nat) :=
  [(4, [], [], []), (4, [1, 2], [], [1, 2]), (4, [1, 2], [3, 4], [1, 2, 3, 4]),
   (4, [1, 2, 3, 4], [5, 6], [3, 4, 5, 6]), (4, [1, 2], [3, 4, 5, 6, 7, 8], [5, 6, 7, 8]),
   (2, [1, 2, 3, 4], [], [3, 4])]
theorem window_cases : ∀ c ∈ windowCases, keep c.1 (c.2.1 ++ c.2.2.1) = c.2.2.2 := by decide

/-! ### The room a channel needs -/

/-- Twice a hundred times the edge of the filter's stopband: half the signal, `rate` symbols a second with a
roll-off of `share` per cent, and one symbol rate of transition. -/
def edge (rate share : Nat) : Nat := rate * (100 + share) + 200 * rate

/-- The one guard of the block, 70 kHz, is enough for every rate and roll-off that can be told. -/
theorem guard_enough (rate share : Nat) (r : rate ≤ 40000) (s : share ≤ 50) : edge rate share ≤ 200 * 70000 := by
  have := Nat.mul_le_mul r (Nat.add_le_add_left s 100)
  unfold edge; omega
/-- And no smaller one would be. -/
theorem guard_least : edge 40000 50 = 200 * 70000 := by decide

/-! ### A setting in whole numbers -/

/-- A number of the page is `per` times the kernel's: what lies between the page's ends lies between the
kernel's, both told as `x / per`. -/
theorem told_between (per least most x : Nat) (least' most' : Nat) (lo : least = least' * per) (hi : most = most' * per)
    (pos : 0 < per) (a : least ≤ x) (b : x ≤ most) : least' ≤ x / per ∧ x / per ≤ most' := by
  subst lo hi
  exact ⟨(Nat.le_div_iff_mul_le pos).2 a, Nat.div_le_of_le_mul (by rw [Nat.mul_comm]; exact b)⟩

/-! ### Where a point is drawn -/

/-- The place of `x` thousandths in a drawing `w` wide that shows `reach` thousandths either side: held to it. -/
def place (w reach x : Int) : Int := max 0 (min w (w * (x + reach) / (2 * reach)))

/-- No point is drawn outside, however far it strays. -/
theorem place_inside (w reach x : Int) (h : 0 ≤ w) : 0 ≤ place w reach x ∧ place w reach x ≤ w := by
  unfold place; omega

/-- [w, reach, x, place] -/
def placeCases : List (Int × Int × Int × Int) :=
  [(300, 1500, 0, 150), (300, 1500, 1500, 300), (300, 1500, -1500, 0), (300, 1500, 9000, 300),
   (300, 1500, -9000, 0), (300, 1500, 700, 220)]
theorem place_cases : ∀ c ∈ placeCases, place c.1 c.2.1 c.2.2.1 = c.2.2.2 := by decide

end Waveglass.Symbols
