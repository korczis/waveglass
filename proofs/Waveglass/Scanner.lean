/-! The scan's windows and its order: `windows` and `step` of src/scanner.js, in whole Hz. `Math.round`
is the floor of a half more. -/
namespace Waveglass.Scanner

/-- Of `n` windows over a band that begins at `lo` and is `w` wide, the centre of window `i`, on a whole kHz. -/
def centre (lo w n i : Int) : Int := (2 * n * lo + w * (2 * i + 1) + 1000 * n) / (2000 * n) * 1000
/-- Where its part of the band begins; the part of the next one begins where it ends. -/
def part (lo w n i : Int) : Int := (2 * n * lo + 2 * (w * i) + n) / (2 * n)

/-- As many as the band needs, each centre up to 500 Hz off; none when one is enough. -/
def count (w reach : Int) : Int := -(-w / (2 * reach - 1000))
def windows (lo w reach : Int) : List (Int × Int) :=
  let n := count w reach
  if n < 2 then [] else (List.range n.toNat).map fun (i : Nat) => (centre lo w n i, part lo w n i)

theorem enough (w reach : Int) (h : 500 < reach) : w ≤ count w reach * (2 * reach - 1000) := by
  unfold count
  have := Int.ediv_mul_le (-w) (show 2 * reach - 1000 ≠ 0 by omega)
  rw [Int.neg_mul]; omega

/-- Every window's part lies within reach of its centre at both ends, so the receiver can be put on
any channel of it, the very edges too. -/
theorem in_reach (lo w n i reach : Int) (hn : 0 < n) (h : w ≤ n * (2 * reach - 1000)) (hw : 0 ≤ w) :
    centre lo w n i - part lo w n i ≤ reach ∧ part lo w n (i + 1) - centre lo w n i ≤ reach
      ∧ part lo w n i - 500 ≤ centre lo w n i ∧ centre lo w n i ≤ part lo w n (i + 1) + 500 := by
  unfold centre part
  generalize hq : (2 * n * lo + w * (2 * i + 1) + 1000 * n) / (2000 * n) = q
  generalize ha : (2 * n * lo + 2 * (w * i) + n) / (2 * n) = a
  generalize hb : (2 * n * lo + 2 * (w * (i + 1)) + n) / (2 * n) = b
  have q1 := Int.ediv_mul_le (2 * n * lo + w * (2 * i + 1) + 1000 * n) (show 2000 * n ≠ 0 by omega)
  have q2 := Int.lt_ediv_add_one_mul_self (2 * n * lo + w * (2 * i + 1) + 1000 * n) (show 0 < 2000 * n by omega)
  have a1 := Int.ediv_mul_le (2 * n * lo + 2 * (w * i) + n) (show 2 * n ≠ 0 by omega)
  have a2 := Int.lt_ediv_add_one_mul_self (2 * n * lo + 2 * (w * i) + n) (show 0 < 2 * n by omega)
  have b1 := Int.ediv_mul_le (2 * n * lo + 2 * (w * (i + 1)) + n) (show 2 * n ≠ 0 by omega)
  have b2 := Int.lt_ediv_add_one_mul_self (2 * n * lo + 2 * (w * (i + 1)) + n) (show 0 < 2 * n by omega)
  rw [hq] at q1 q2; rw [ha] at a1 a2; rw [hb] at b1 b2
  -- all of it over n, which is positive: a multiple of n under n times something is under it
  have key : ∀ x y : Int, n * x < n * (y + 1) → x ≤ y := fun x y l =>
    Int.lt_add_one_iff.mp (Int.lt_of_mul_lt_mul_left l (Int.le_of_lt hn))
  have e1 : w * (2 * i + 1) = 2 * (w * i) + w := by rw [Int.mul_add, Int.mul_left_comm, Int.mul_one]
  have e2 : w * (i + 1) = w * i + w := by rw [Int.mul_add, Int.mul_one]
  have m1 : ∀ x : Int, x * (2000 * n) = 2000 * (n * x) := fun x => by rw [Int.mul_left_comm, Int.mul_comm x n]
  have m2 : ∀ x : Int, x * (2 * n) = 2 * (n * x) := fun x => by rw [Int.mul_left_comm, Int.mul_comm x n]
  have m4 : n * (q * 1000) = 1000 * (n * q) := by rw [← Int.mul_assoc, Int.mul_comm]
  have m3 : 2 * n * lo = 2 * (n * lo) := Int.mul_assoc ..
  rw [m1] at q1 q2; rw [m2] at a1 a2 b1 b2
  rw [Int.mul_add n, Int.mul_one] at q2 a2 b2
  rw [e1, m3] at q1 q2; rw [m3] at a1 a2; rw [e2, m3] at b1 b2
  rw [Int.mul_sub, Int.mul_left_comm] at h
  refine ⟨key _ _ ?_, key _ _ ?_, ?_, ?_⟩
  · rw [Int.mul_sub, Int.mul_add, m4, Int.mul_one]; omega
  · rw [Int.mul_sub, Int.mul_add, m4, Int.mul_one]; omega
  · have := key (a - 500) (q * 1000) (by rw [Int.mul_sub, Int.mul_add, m4]; omega)
    omega
  · have := key (q * 1000) (b + 500) (by rw [m4, Int.mul_add, Int.mul_add]; omega)
    omega

/-- The first window begins where the band does and the last ends where it ends: nothing is left out. -/
theorem from_edge_to_edge (lo w n : Int) (hn : 0 < n) : part lo w n 0 = lo ∧ part lo w n n = lo + w := by
  unfold part
  constructor
  · rw [show 2 * n * lo + 2 * (w * 0) + n = n + (2 * n) * lo by omega, Int.add_mul_ediv_left _ _ (by omega),
      Int.ediv_eq_zero_of_lt (by omega) (by omega), Int.zero_add]
  · rw [show 2 * n * lo + 2 * (w * n) + n = n + (2 * n) * (lo + w) by
        rw [Int.mul_add, Int.mul_comm w n, Int.mul_assoc 2 n w]; omega,
      Int.add_mul_ediv_left _ _ (by omega), Int.ediv_eq_zero_of_lt (by omega) (by omega), Int.zero_add]

/-- Who is listened to next: the first one above, else the first of all. `open_` is in order. -/
def next (open_ : List Int) (pos : Int) : Option Int := (open_.find? (pos < ·)).or open_.head?

/-- Nobody between here and the next one is passed over. -/
theorem none_passed (open_ : List Int) (pos hz : Int) (s : open_.Pairwise (· ≤ ·)) (h : next open_ pos = some hz)
    (x : Int) (m : x ∈ open_) (above : pos < x) : pos < hz ∧ hz ≤ x := by
  unfold next at h
  induction open_ with
  | nil => simp at m
  | cons y rest ih =>
    rw [List.pairwise_cons] at s
    by_cases hy : pos < y
    · simp [hy] at h
      subst h
      rcases List.mem_cons.mp m with e | e
      · omega
      · exact ⟨hy, s.1 x e⟩
    · have m' : x ∈ rest := by
        rcases List.mem_cons.mp m with e | e
        · omega
        · exact e
      apply ih s.2 _ m'
      have f : (rest.find? (pos < ·)).isSome := List.find?_isSome.mpr ⟨x, m', by simpa using above⟩
      obtain ⟨z, hz⟩ := Option.isSome_iff_exists.mp f
      simpa [hy, hz] using h

/-- While anybody transmits there is a next one, above or from the beginning again. -/
theorem goes_on (open_ : List Int) (pos : Int) (h : open_ ≠ []) : (next open_ pos).isSome := by
  unfold next
  cases open_ with
  | nil => exact absurd rfl h
  | cons y rest => cases List.find? (pos < ·) (y :: rest) <;> simp

-- what the page's own code is held to as well (test/guards.mjs)
#guard windows 87500000 20500000 3600000 = [(90917000, 87500000), (97750000, 94333333), (104583000, 101166667)]
#guard windows 87500000 20500000 1010000 = [(88432000, 87500000), (90295000, 89363636), (92159000, 91227273), (94023000, 93090909), (95886000, 94954545), (97750000, 96818182), (99614000, 98681818), (101477000, 100545455), (103341000, 102409091), (105205000, 104272727), (107068000, 106136364)]
#guard windows 87500000 20500000 9000000 = [(92625000, 87500000), (102875000, 97750000)]
#guard windows 108000000 29000000 3600000 = [(110900000, 108000000), (116700000, 113800000), (122500000, 119600000), (128300000, 125400000), (134100000, 131200000)]
#guard windows 446006250 187500 1010000 = []
#guard windows 433050000 1740000 540000 = [(433485000, 433050000), (434355000, 433920000)]
#guard windows 87500000 0 3600000 = []
#guard next [446006250, 446056250] 446031250 = some 446056250
#guard next [446006250, 446056250] 446093750 = some 446006250
#guard next [446056250, 446093750, 446106250] 446006250 = some 446056250
#guard next [446006250] 446193750 = some 446006250

end Waveglass.Scanner
