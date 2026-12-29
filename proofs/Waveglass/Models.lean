/-! The models a guide's figure draws, src/entity.js: where the fields of a frame lie on the air, which
gap is damaged in a row, the bins of a spectrum and the filter for a rate. -/
namespace Waveglass.Models

/-- The first bit of each field and the one after its last, from the bit `start` on, by how many each is wide. -/
def fields (start : Nat) : List Nat → List (Nat × Nat)
  | [] => []
  | w :: rest => (start, start + w) :: fields (start + w) rest

/-- Each field lies between the first bit and the last, whatever stands before it, -/
theorem fields_inside (ws : List Nat) (start : Nat) : ∀ f ∈ fields start ws, start ≤ f.1 ∧ f.1 ≤ f.2 ∧ f.2 ≤ start + ws.sum := by
  induction ws generalizing start with
  | nil => simp [fields]
  | cons w rest ih =>
    intro f h
    rcases List.mem_cons.1 h with rfl | h
    · simp only [List.sum_cons]; omega
    · have := ih _ f h; simp only [List.sum_cons]; omega

/-- and no two share a bit: each ends before the next begins. -/
theorem fields_apart (ws : List Nat) (start : Nat) : (fields start ws).Pairwise (fun a b => a.2 ≤ b.1) := by
  induction ws generalizing start with
  | nil => simp [fields]
  | cons w rest ih => exact List.pairwise_cons.2 ⟨fun f h => (fields_inside rest (start + w) f h).1, ih _⟩

/-- The run made too long in the `i`th row: a gap of it, another bit's in each row. A row is `row` runs from
`start` on, and its bits stand from its run `first` on. -/
def gap (row first start i : Nat) : Nat := start + (first + (1 - first % 2)) + 2 * (i % ((row - first) / 2))

/-- It lies in its own row, behind what opens it, so `n` of them damage `n` rows, -/
theorem gap_in_row (row first start i : Nat) (h : first + 2 ≤ row) :
    start + first ≤ gap row first start i ∧ gap row first start i < start + row := by
  have := Nat.mod_lt i (show 0 < (row - first) / 2 by omega)
  unfold gap; omega

/-- and it is a gap: a row begins with a pulse, so every other run is one. -/
theorem gap_is_gap (row first start i : Nat) (pulse : start % 2 = 0) : gap row first start i % 2 = 1 := by
  unfold gap; omega

/-- The frequency of bin `k` of `n`, in bins from the middle: the upper half is below it. -/
def bin (n k : Int) : Int := (k + n / 2) % n - n / 2

/-- It is within half the rate on either side, -/
theorem bin_inside (n k : Int) (h : 0 < n) : -(n / 2) ≤ bin n k ∧ bin n k < n - n / 2 := by
  have := Int.emod_nonneg (k + n / 2) (show n ≠ 0 by omega)
  have := Int.emod_lt_of_pos (k + n / 2) h
  unfold bin; omega

/-- the same frequency a transform means by it, whole turns aside, -/
theorem bin_same (n k : Int) : (bin n k - k) % n = 0 := by
  have := Int.mul_ediv_add_emod (k + n / 2) n
  have e : bin n k - k = n * -((k + n / 2) / n) := by unfold bin; rw [Int.mul_neg]; omega
  rw [e]; exact Int.mul_emod_right ..

/-- and no two bins share one. -/
theorem bin_once (n j k : Int) (hj : 0 ≤ j ∧ j < n) (hk : 0 ≤ k ∧ k < n) (h : bin n j = bin n k) : j = k := by
  have a := bin_same n j
  have b := bin_same n k
  rw [h] at a
  have c := Int.emod_emod_of_dvd (bin n k - j - (bin n k - k)) (Int.dvd_refl n)
  have d : (k - j) % n = 0 := by
    have := Int.sub_emod (bin n k - j) (bin n k - k) n
    rw [a, b] at this
    rw [show k - j = bin n k - j - (bin n k - k) by omega, this]; simp
  obtain ⟨q, hq⟩ := Int.dvd_of_emod_eq_zero d
  have : q = 0 := by
    rcases Int.lt_trichotomy q 0 with n0 | z | p
    · have := Int.mul_le_mul_of_nonneg_left (show q ≤ -1 by omega) (show 0 ≤ n by omega); omega
    · exact z
    · have := Int.mul_le_mul_of_nonneg_left (show 1 ≤ q by omega) (show 0 ≤ n by omega); omega
  rw [this] at hq; omega

/-- The filter for a rate: the last of the radio's that is no wider than `most`, else its first. -/
def filter (most : Nat) (all : List Nat) : Option Nat := (all.filter (· ≤ most)).getLast?.or all.head?

/-- It is one the radio has. -/
theorem filter_is_one (most : Nat) (all : List Nat) (f : Nat) (h : filter most all = some f) : f ∈ all := by
  unfold filter at h
  rcases e : (all.filter (· ≤ most)).getLast? with _ | g
  · rw [e] at h; exact List.mem_of_head? h
  · rw [e] at h; cases h; exact (List.mem_filter.1 (List.mem_of_getLast? e)).1

/-- Where one fits, the widest that fits is taken: the radio's filters stand from narrow to wide. -/
theorem filter_widest (most : Nat) (all : List Nat) (up : all.Pairwise (· ≤ ·)) (g : Nat) (hg : g ∈ all) (fits : g ≤ most) :
    ∃ f, filter most all = some f ∧ f ≤ most ∧ g ≤ f := by
  have m : g ∈ all.filter (· ≤ most) := List.mem_filter.2 ⟨hg, by simpa⟩
  have ne : all.filter (· ≤ most) ≠ [] := List.ne_nil_of_mem m
  refine ⟨(all.filter (· ≤ most)).getLast ne, by unfold filter; rw [List.getLast?_eq_some_getLast ne]; rfl, ?_, ?_⟩
  · simpa using (List.mem_filter.1 (List.getLast_mem ne)).2
  · have p := up.filter (· ≤ most)
    rw [← List.dropLast_concat_getLast ne] at p m
    rcases List.mem_append.1 m with m | m
    · exact (List.pairwise_append.1 p).2.2 g m _ (by simp)
    · exact Nat.le_of_eq (by simpa using m)

-- what the page's own code is held to as well (test/guards.mjs)
#guard fields 0 [20, 4] = [(0, 20), (20, 24)]
#guard fields 0 [8, 2, 2, 12, 4, 8] = [(0, 8), (8, 10), (10, 12), (12, 24), (24, 28), (28, 36)]
#guard gap 50 2 0 0 = 3
#guard gap 50 2 150 3 = 159
#guard gap 26 2 286 11 = 311
#guard gap 6 2 18 3 = 23
#guard gap 18 1 18 1 = 21
#guard gap 81 15 0 0 = 15
#guard bin 8 0 = 0
#guard bin 8 3 = 3
#guard bin 8 4 = -4
#guard bin 8 7 = -1
#guard filter 6000 [1750, 2500, 5000, 7000] = some 5000
#guard filter 7000 [1750, 2500, 5000, 7000] = some 7000
#guard filter 100 [1750, 2500, 5000, 7000] = some 1750

end Waveglass.Models
