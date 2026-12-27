/-! The stations kept: `toggle` and `keep` of src/memories.js. A station is known by its frequency and its mode. -/
namespace Waveglass.Memories

abbrev Key := Nat × Nat
def without (k : Key) (kept : List Key) : List Key := kept.filter (· != k)
def put (k : Key) (kept : List Key) : List Key :=
  (kept.filter fun x => decide (x.1 ≤ k.1)) ++ k :: kept.filter fun x => decide (k.1 < x.1)
/-- The star: keeps the station, or forgets a kept one. The list stands by frequency. -/
def toggle (k : Key) (kept : List Key) : List Key := if k ∈ kept then without k kept else put k kept

theorem mem_put (k x : Key) (kept : List Key) : x ∈ put k kept ↔ x = k ∨ x ∈ kept := by
  simp only [put, List.mem_append, List.mem_filter, List.mem_cons, decide_eq_true_eq]
  constructor
  · rintro (h | h | h) <;> simp_all
  · rintro (h | h)
    · exact .inr (.inl h)
    · by_cases c : x.1 ≤ k.1
      · exact .inl ⟨h, c⟩
      · exact .inr (.inr ⟨h, by omega⟩)

/-- The star turns one station, and touches no other. -/
theorem turns_one (k x : Key) (kept : List Key) :
    x ∈ toggle k kept ↔ if x = k then k ∉ kept else x ∈ kept := by
  unfold toggle
  split
  · simp only [without, List.mem_filter, bne_iff_ne]; split <;> simp_all
  · rw [mem_put]; split <;> simp_all

/-- Pressed twice it changes nothing. -/
theorem twice (k x : Key) (kept : List Key) : x ∈ toggle k (toggle k kept) ↔ x ∈ kept := by
  rw [turns_one]
  split
  · next h => rw [turns_one]; simp [h]
  · next h => rw [turns_one]; simp [h]

/-- The list stays in order of frequency. -/
theorem stays_sorted (k : Key) (kept : List Key) (s : kept.Pairwise (·.1 ≤ ·.1)) :
    (toggle k kept).Pairwise (·.1 ≤ ·.1) := by
  unfold toggle
  split
  · exact s.filter _
  · unfold put
    rw [List.pairwise_append]
    refine ⟨s.filter _, List.pairwise_cons.mpr ⟨?_, s.filter _⟩, ?_⟩
    · intro x m; have := (List.mem_filter.mp m).2; simp at this; omega
    · intro x m y n
      have a := (List.mem_filter.mp m).2
      simp only [decide_eq_true_eq] at a
      rcases List.mem_cons.mp n with e | e
      · exact e ▸ a
      · have b := (List.mem_filter.mp e).2
        simp only [decide_eq_true_eq] at b
        omega

/-- And no station stands in it twice. -/
theorem stays_single (k : Key) (kept : List Key) (d : kept.Nodup) : (toggle k kept).Nodup := by
  unfold toggle
  split
  · exact d.filter _
  · next h =>
    unfold put
    rw [List.nodup_append]
    refine ⟨d.filter _, List.nodup_cons.mpr ⟨fun m => h (List.mem_filter.mp m).1, d.filter _⟩, ?_⟩
    intro x m y n e
    have a := List.mem_filter.mp m
    subst e
    rcases List.mem_cons.mp n with e | e
    · exact h (e ▸ a.1)
    · have b := (List.mem_filter.mp e).2
      have a := a.2
      simp only [decide_eq_true_eq] at a b
      omega

/-- The settings' button: the station as it is received now, in the place of what was kept of it. -/
def keep (k : Key) (kept : List Key) : List Key := put k (without k kept)

/-- Kept, it stands there whatever was kept before, and no other station is touched. -/
theorem keeps_one (k x : Key) (kept : List Key) : x ∈ keep k kept ↔ x = k ∨ x ∈ kept := by
  rw [keep, mem_put]
  simp only [without, List.mem_filter, bne_iff_ne]
  by_cases h : x = k <;> simp [h]

/-- It stands there once: its new settings replace the old ones, which are gone. -/
theorem keeps_it_once (k : Key) (kept : List Key) : (keep k kept).count k = 1 := by
  have none : ∀ p : Key → Bool, ((without k kept).filter p).count k = 0 := fun p =>
    List.count_eq_zero.mpr fun m => by simp [without] at m
  simp [keep, put, List.count_append, none]

-- what the page's own code is held to as well (test/guards.mjs)
#guard toggle (5, 0) [] = [(5, 0)]
#guard toggle (5, 0) [(5, 0)] = []
#guard toggle (5, 1) [(3, 0), (5, 0), (9, 2)] = [(3, 0), (5, 0), (5, 1), (9, 2)]
#guard toggle (5, 0) [(3, 0), (5, 0), (5, 1), (9, 2)] = [(3, 0), (5, 1), (9, 2)]
#guard toggle (1, 2) [(3, 0), (5, 0)] = [(1, 2), (3, 0), (5, 0)]
#guard toggle (9, 0) [(3, 0), (5, 0)] = [(3, 0), (5, 0), (9, 0)]
#guard keep (5, 0) [] = [(5, 0)]
#guard keep (5, 0) [(5, 0)] = [(5, 0)]
#guard keep (5, 0) [(3, 0), (5, 0), (5, 1), (9, 2)] = [(3, 0), (5, 1), (5, 0), (9, 2)]
#guard keep (1, 2) [(3, 0), (5, 0)] = [(1, 2), (3, 0), (5, 0)]

end Waveglass.Memories
