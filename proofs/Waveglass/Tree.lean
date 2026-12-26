/-! The tree of `src/tree.js`. An item hangs on a path of branches; a level takes one step of the path
and gives a branch to each of its keys. `leaves` are the items of the whole tree. -/
namespace Waveglass.Tree

variable {κ α : Type} [DecidableEq κ]

/-- The items of a level whose next step is `k`, one step further. -/
def under (k : κ) (l : List (List κ × α)) : List (List κ × α) :=
  l.filterMap fun x => match x.1 with
    | [] => none
    | h :: rest => if h = k then some (rest, x.2) else none

/-- The leaves of the tree over `l`, `n` levels deep, when every level gives a branch to each of `keys`. -/
def leaves (keys : List κ) : Nat → List (List κ × α) → List α
  | 0, l => l.map (·.2)
  | n + 1, l => (l.filter fun x => x.1.isEmpty).map (·.2) ++ keys.flatMap fun k => leaves keys n (under k l)

theorem mem_under {k : κ} {l : List (List κ × α)} {p : List κ} {a : α} : (p, a) ∈ under k l ↔ (k :: p, a) ∈ l := by
  unfold under
  rw [List.mem_filterMap]
  constructor
  · rintro ⟨⟨q, b⟩, hx, h⟩
    cases q with
    | nil => simp at h
    | cons h' rest =>
      simp only at h
      split at h
      · next e => simp only [Option.some.injEq, Prod.mk.injEq] at h; rw [← e, ← h.1, ← h.2]; exact hx
      · simp at h
  · intro h
    exact ⟨(k :: p, a), h, by simp⟩

/-- No item is lost: one whose steps all have a branch stands in the tree. -/
theorem none_is_lost (keys : List κ) : ∀ (n : Nat) (l : List (List κ × α)) (p : List κ) (a : α),
    (p, a) ∈ l → (∀ k ∈ p, k ∈ keys) → a ∈ leaves keys n l := by
  intro n
  induction n with
  | zero => intro l p a h _; exact List.mem_map.mpr ⟨(p, a), h, rfl⟩
  | succ n ih =>
    intro l p a h hk
    unfold leaves
    rw [List.mem_append]
    cases p with
    | nil => exact Or.inl (List.mem_map.mpr ⟨([], a), List.mem_filter.mpr ⟨h, rfl⟩, rfl⟩)
    | cons k rest =>
      refine Or.inr (List.mem_flatMap.mpr ⟨k, hk k List.mem_cons_self, ?_⟩)
      exact ih (under k l) rest a (mem_under.mpr h) fun x hx => hk x (List.mem_cons_of_mem _ hx)

/-- And none is invented: what stands in the tree was given to it. -/
theorem none_is_invented (keys : List κ) : ∀ (n : Nat) (l : List (List κ × α)) (a : α),
    a ∈ leaves keys n l → ∃ p, (p, a) ∈ l := by
  intro n
  induction n with
  | zero => intro l a h; obtain ⟨⟨p, b⟩, hx, rfl⟩ := List.mem_map.mp h; exact ⟨p, hx⟩
  | succ n ih =>
    intro l a h
    unfold leaves at h
    rcases List.mem_append.mp h with h | h
    · obtain ⟨⟨p, b⟩, hx, rfl⟩ := List.mem_map.mp h
      exact ⟨p, (List.mem_filter.mp hx).1⟩
    · obtain ⟨k, _, hk⟩ := List.mem_flatMap.mp h
      obtain ⟨p, hp⟩ := ih (under k l) a hk
      exact ⟨k :: p, mem_under.mp hp⟩

/-- A search keeps the items that hold every word: the tree over them has exactly those. -/
theorem a_search_is_exact (keys : List κ) (n : Nat) (l : List (List κ × α)) (holds : α → Bool) (a : α)
    (hk : ∀ x ∈ l, ∀ k ∈ x.1, k ∈ keys) :
    a ∈ leaves keys n (l.filter fun x => holds x.2) ↔ holds a = true ∧ ∃ p, (p, a) ∈ l := by
  constructor
  · intro h
    obtain ⟨p, hp⟩ := none_is_invented keys n _ a h
    exact ⟨(List.mem_filter.mp hp).2, p, (List.mem_filter.mp hp).1⟩
  · rintro ⟨h, p, hp⟩
    exact none_is_lost keys n _ p a (List.mem_filter.mpr ⟨hp, h⟩) (hk _ hp)

/-- One more word never finds more. -/
theorem another_word_finds_no_more (l : List α) (one two : α → Bool) (a : α)
    (h : a ∈ l.filter fun x => one x && two x) : a ∈ l.filter one := by
  simp only [List.mem_filter, Bool.and_eq_true] at h ⊢
  exact ⟨h.1, h.2.1⟩

/-- Whether a band lies in a span searched for (`holds` of src/band-tree.js): they share a frequency. -/
theorem holds_is_a_shared_frequency (lo hi a b : Nat) (h1 : lo ≤ hi) (h2 : a ≤ b) :
    (lo ≤ b ∧ a ≤ hi) ↔ ∃ x, lo ≤ x ∧ x ≤ hi ∧ a ≤ x ∧ x ≤ b :=
  ⟨fun h => ⟨max lo a, by omega, by omega, by omega, by omega⟩, fun ⟨_, h⟩ => by omega⟩

end Waveglass.Tree
