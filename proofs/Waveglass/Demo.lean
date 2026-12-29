import Waveglass.Tuning
/-! What the radio in the page takes and shows: `tune` and `findPeaks` of src/demo.js. The width is taken by
the registry of native/profile, which the page's radio asks: it is held to `width` through it. What the band
has room for is `Waveglass.Tuning`, the server's own rule. -/
namespace Waveglass.Demo

/-- The width a mode keeps of the one asked for, in Hz, or none. -/
def width (min max step w : Nat) : Option Nat :=
  if min ≤ w ∧ w ≤ max then some ((2 * w + step) / (2 * step) * step) else none

/-- A width that is taken stands on the mode's step, inside its range, half a step away at most. -/
theorem width_taken (min max step w v : Nat) (pos : 0 < step) (lo : step ∣ min) (hi : step ∣ max) (h : width min max step w = some v) :
    min ≤ v ∧ v ≤ max ∧ step ∣ v ∧ 2 * v ≤ 2 * w + step ∧ 2 * w < 2 * v + step := by
  unfold width at h
  split at h
  next r =>
    obtain ⟨a, rfl⟩ := lo
    obtain ⟨b, rfl⟩ := hi
    injection h with h
    generalize hk : (2 * w + step) / (2 * step) = k at h
    have low : k * (2 * step) ≤ 2 * w + step := hk ▸ Nat.div_mul_le_self ..
    have high : 2 * w + step < (k + 1) * (2 * step) := by
      rw [← hk]; exact Nat.lt_mul_of_div_lt (Nat.lt_succ_self _) (by omega)
    have e : k * (2 * step) = 2 * (step * k) := by rw [Nat.mul_left_comm, Nat.mul_comm k]
    have f : (k + 1) * (2 * step) = 2 * (step * k) + 2 * step := by rw [Nat.add_mul, e, Nat.one_mul]
    rw [Nat.mul_comm k] at h
    subst h
    have ka : a ≤ k := by
      refine Nat.le_of_lt_succ (Nat.lt_of_mul_lt_mul_left (a := step) ?_)
      rw [Nat.mul_succ]; omega
    have kb : k ≤ b := by
      refine Nat.le_of_lt_succ (Nat.lt_of_mul_lt_mul_left (a := step) ?_)
      rw [Nat.mul_succ]; omega
    exact ⟨Nat.mul_le_mul_left _ ka, Nat.mul_le_mul_left _ kb, ⟨k, rfl⟩, by omega, by omega⟩
  next => simp at h

/-- Is a station kept when the radio is at `freq`? -/
def kept (listen freq rate : Int) : Bool :=
  decide (freq - Tuning.reach rate ≤ listen ∧ listen ≤ freq + Tuning.reach rate)

/-- A station that is kept is in the band with its whole channel. -/
theorem kept_whole (listen freq rate : Int) (h : kept listen freq rate = true) :
    freq - rate / 2 ≤ listen - Tuning.pass - Tuning.stop ∧ listen + Tuning.pass + Tuning.stop ≤ freq + rate / 2 := by
  have k := of_decide_eq_true h
  exact Tuning.whole listen freq rate k

/-! The peaks: bins in the order of their level, each taken unless it is too near to one taken before. -/

def far (sep : Nat) (bin : Nat) (taken : List Nat) : Bool := taken.all fun q => decide (sep ≤ bin - q ∨ sep ≤ q - bin)

def pick (sep most : Nat) (top : Nat → Bool) (taken : List Nat) : List Nat → List Nat
  | [] => taken
  | bin :: rest =>
    if most ≤ taken.length then taken
    else pick sep most top (if top bin && far sep bin taken then taken ++ [bin] else taken) rest

/-- No two peaks are nearer than `sep` bins, there are no more than `most`, and each is a top. -/
theorem picked (sep most : Nat) (top : Nat → Bool) (order taken : List Nat)
    (a : taken.Pairwise fun p q => sep ≤ q - p ∨ sep ≤ p - q) (b : taken.length ≤ most) (c : ∀ p ∈ taken, top p = true) :
    (pick sep most top taken order).Pairwise (fun p q => sep ≤ q - p ∨ sep ≤ p - q) ∧
      (pick sep most top taken order).length ≤ most ∧ ∀ p ∈ pick sep most top taken order, top p = true := by
  induction order generalizing taken with
  | nil => exact ⟨a, b, c⟩
  | cons bin rest ih =>
    unfold pick
    split
    · exact ⟨a, b, c⟩
    · next room =>
      split
      · next h =>
        rw [Bool.and_eq_true] at h
        apply ih
        · rw [List.pairwise_append]
          refine ⟨a, List.pairwise_singleton .., ?_⟩
          intro p m q n
          rw [List.mem_singleton.mp n]
          exact of_decide_eq_true (List.all_eq_true.mp h.2 p m)
        · simp only [List.length_append, List.length_singleton]; omega
        · intro p m
          rcases List.mem_append.mp m with m | m
          · exact c p m
          · rw [List.mem_singleton.mp m]; exact h.1
      · exact ih _ a b c

def level (db : List Int) (i : Nat) : Int := db.getD i (-1000000000)
def median (db : List Int) : Int := level (db.mergeSort (· ≤ ·)) (db.length / 2)
/-- A top: above the floor, no lower than its neighbours, and not the radio's own spike at the centre. -/
def top (margin : Int) (db : List Int) (i : Nat) : Bool :=
  decide (median db + margin ≤ level db i) && !decide (i ≤ db.length / 2 + 1 ∧ db.length / 2 ≤ i + 1)
    && decide (level db (i + 1) ≤ level db i) && (i == 0 || decide (level db (i - 1) ≤ level db i))
def peaks (sep most : Nat) (margin : Int) (db : List Int) : List Nat :=
  pick sep most (top margin db) [] ((List.range db.length).mergeSort fun i j => decide (level db j ≤ level db i))

/-- So it is for the peaks of any spectrum. -/
theorem peaks_apart (sep most : Nat) (margin : Int) (db : List Int) :
    (peaks sep most margin db).Pairwise (fun p q => sep ≤ q - p ∨ sep ≤ p - q) ∧
      (peaks sep most margin db).length ≤ most ∧ ∀ p ∈ peaks sep most margin db, top margin db p = true :=
  picked sep most _ _ [] .nil (Nat.zero_le _) (by simp)

-- what the page's own code is held to as well (test/guards.mjs)
#guard width 100000 260000 10000 220000 = some 220000
#guard width 100000 260000 10000 104999 = some 100000
#guard width 100000 260000 10000 105000 = some 110000
#guard width 100000 260000 10000 260000 = some 260000
#guard width 100000 260000 10000 99999 = none
#guard width 100000 260000 10000 260001 = none
#guard width 4000 16000 500 12249 = some 12000
#guard width 4000 16000 500 12250 = some 12500
#guard width 2000 16000 500 2001 = some 2000
#guard kept 98000000 98000000 2000000 = true
#guard kept 98810000 98000000 2000000 = true
#guard kept 98810001 98000000 2000000 = false
#guard kept 101600000 98000000 8000000 = true
#guard kept 101600001 98000000 8000000 = false
#guard kept 94400000 98000000 8000000 = true
#guard kept 94399999 98000000 8000000 = false
#guard peaks 2 16 6 [0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8] = [1, 11]
#guard peaks 3 16 6 [0, 9, 0, 8, 0, 0, 50, 0, 0, 7, 0, 0] = [1, 9]
#guard peaks 2 16 6 [0, 9, 0, 8, 0, 0, 50, 0, 0, 7, 0, 0] = [1, 3, 9]
#guard peaks 2 2 6 [0, 9, 0, 8, 0, 0, 50, 0, 0, 7, 0, 0] = [1, 3]
#guard peaks 2 16 6 [9, 9, 8, 0, 0, 0, 0, 0, 0, 0, 5, 6] = [0, 11]
#guard peaks 2 16 6 [0, 0, 0, 0, 0, 0, 0, 0] = []

end Waveglass.Demo
