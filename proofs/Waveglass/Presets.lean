/-! The row of presets: what `frame` of src/tuner.js keeps: the first of each frequency. The stations you
kept stand before the plan's channels, so yours is the one that stays. -/
namespace Waveglass.Presets

/-- `had` are the frequencies that have a button already. -/
def onceFrom (had : List Nat) : List (Nat × Nat) → List (Nat × Nat)
  | [] => []
  | p :: rest => if p.1 ∈ had then onceFrom had rest else p :: onceFrom (p.1 :: had) rest

def once (all : List (Nat × Nat)) : List (Nat × Nat) := onceFrom [] all

theorem fresh (all : List (Nat × Nat)) (had : List Nat) : ∀ p ∈ onceFrom had all, p.1 ∉ had ∧ p ∈ all := by
  induction all generalizing had with
  | nil => simp [onceFrom]
  | cons q rest ih =>
    intro p m
    simp only [onceFrom] at m
    split at m
    · exact ⟨(ih had p m).1, List.mem_cons_of_mem _ (ih had p m).2⟩
    · next h =>
      rcases List.mem_cons.mp m with e | e
      · subst e; exact ⟨h, List.mem_cons_self ..⟩
      · have := ih (q.1 :: had) p e
        exact ⟨fun x => this.1 (List.mem_cons_of_mem _ x), List.mem_cons_of_mem _ this.2⟩

/-- No frequency has two buttons. -/
theorem one_each (all : List (Nat × Nat)) (had : List Nat) : ((onceFrom had all).map (·.1)).Nodup := by
  induction all generalizing had with
  | nil => simp [onceFrom]
  | cons q rest ih =>
    simp only [onceFrom]
    split
    · exact ih had
    · simp only [List.map_cons, List.nodup_cons]
      refine ⟨fun m => ?_, ih _⟩
      obtain ⟨p, hp, e⟩ := List.mem_map.mp m
      exact (fresh rest _ p hp).1 (e ▸ List.mem_cons_self ..)

/-- And none is lost. -/
theorem none_lost (all : List (Nat × Nat)) (had : List Nat) (p : Nat × Nat) (m : p ∈ all) :
    p.1 ∈ had ∨ p.1 ∈ (onceFrom had all).map (·.1) := by
  induction all generalizing had with
  | nil => simp at m
  | cons q rest ih =>
    simp only [onceFrom]
    split
    · next h =>
      rcases List.mem_cons.mp m with e | e
      · exact .inl (e ▸ h)
      · exact ih had e
    · rcases List.mem_cons.mp m with e | e
      · exact .inr (by simp [e])
      · rcases ih (q.1 :: had) e with h | h
        · rcases List.mem_cons.mp h with e | e
          · exact .inr (by simp [e])
          · exact .inl e
        · exact .inr (List.mem_cons_of_mem _ h)

/-- What you kept is never displaced by the plan. -/
theorem kept_stands (kept plan : List (Nat × Nat)) (had : List Nat) :
    ∃ rest, onceFrom had (kept ++ plan) = onceFrom had kept ++ rest := by
  induction kept generalizing had with
  | nil => exact ⟨onceFrom had plan, rfl⟩
  | cons q k ih =>
    simp only [List.cons_append, onceFrom]
    split
    · exact ih had
    · obtain ⟨r, e⟩ := ih (q.1 :: had)
      exact ⟨r, by rw [e]; rfl⟩

-- what the page's own code is held to as well (test/guards.mjs)
#guard once [] = []
#guard once [(97000000, 0), (99100000, 0), (99100000, 1), (101000000, 1)] = [(97000000, 0), (99100000, 0), (101000000, 1)]
#guard once [(101000000, 0), (99100000, 0), (99100000, 0), (97000000, 1), (101000000, 1), (97000000, 1)] = [(101000000, 0), (99100000, 0), (97000000, 1)]

end Waveglass.Presets
