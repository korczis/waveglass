/-! A frequency plan (native/allocations, src/allocations.js), in whole Hz. A piece of the spectrum
is half open: it holds its lower end and not its upper one. -/
namespace Waveglass.Allocations

structure Span where
  lo : Nat
  hi : Nat
  deriving DecidableEq, Repr

def Span.holds (s : Span) (x : Nat) : Prop := s.lo ≤ x ∧ x < s.hi

/-- Blocks end to end from `a` to `b`, none of them empty: what the converter lets through. -/
def EndToEnd : Nat → List Span → Nat → Prop
  | a, [], b => a = b
  | a, s :: rest, b => s.lo = a ∧ s.lo < s.hi ∧ EndToEnd s.hi rest b

theorem starts_below {a b : Nat} {l : List Span} (h : EndToEnd a l b) : ∀ s ∈ l, a ≤ s.lo := by
  induction l generalizing a with
  | nil => intro s hs; cases hs
  | cons t rest ih =>
    obtain ⟨h1, h2, h3⟩ := h
    intro s hs
    rcases List.mem_cons.mp hs with rfl | hs
    · omega
    · have := ih h3 s hs
      omega

/-- The plan says something of every frequency it runs over. -/
theorem every_frequency_has_a_block {a b x : Nat} {l : List Span} (h : EndToEnd a l b)
    (ha : a ≤ x) (hb : x < b) : ∃ s ∈ l, s.holds x := by
  induction l generalizing a with
  | nil => simp only [EndToEnd] at h; omega
  | cons t rest ih =>
    obtain ⟨h1, h2, h3⟩ := h
    by_cases hx : x < t.hi
    · exact ⟨t, List.mem_cons_self, by unfold Span.holds; omega⟩
    · obtain ⟨s, hs, hh⟩ := ih h3 (by omega)
      exact ⟨s, List.mem_cons_of_mem _ hs, hh⟩

/-- And never two things: a frequency lies in one block only. -/
theorem no_frequency_has_two {a b x : Nat} {l : List Span} (h : EndToEnd a l b) :
    ∀ s ∈ l, ∀ t ∈ l, s.holds x → t.holds x → s = t := by
  induction l generalizing a with
  | nil => intro s hs; cases hs
  | cons u rest ih =>
    obtain ⟨h1, h2, h3⟩ := h
    have above := starts_below h3
    intro s hs t ht hxs hxt
    unfold Span.holds at hxs hxt
    rcases List.mem_cons.mp hs with rfl | hs' <;> rcases List.mem_cons.mp ht with rfl | ht'
    · rfl
    · have := above t ht'; omega
    · have := above s hs'; omega
    · exact ih h3 s hs' t ht' hxs hxt

/-- The block of a frequency (`ask` of src/allocations.js), by its place in the plan. -/
def find (x : Nat) : List Span → Option Nat
  | [] => none
  | s :: rest => if s.lo ≤ x ∧ x < s.hi then some 0 else (find x rest).map (· + 1)

/-- What is answered holds the frequency. -/
theorem find_holds (x : Nat) (l : List Span) : ∀ i, find x l = some i → ∃ s, l[i]? = some s ∧ s.holds x := by
  induction l with
  | nil => intro i h; simp [find] at h
  | cons t rest ih =>
    intro i h
    unfold find at h
    by_cases ht : t.lo ≤ x ∧ x < t.hi
    · simp only [ht, and_self, ite_true, Option.some.injEq] at h
      subst h
      exact ⟨t, rfl, ht⟩
    · simp only [ht, ite_false, Option.map_eq_some_iff] at h
      obtain ⟨k, hk, rfl⟩ := h
      obtain ⟨s, h1, h2⟩ := ih k hk
      exact ⟨s, by simpa using h1, h2⟩

/-- An answer is missing only where no block holds the frequency. -/
theorem find_misses_nothing (x : Nat) (l : List Span) (h : find x l = none) : ∀ s ∈ l, ¬ s.holds x := by
  induction l with
  | nil => intro s hs; cases hs
  | cons t rest ih =>
    unfold find at h
    by_cases ht : t.lo ≤ x ∧ x < t.hi
    · simp [ht] at h
    · simp only [ht, ite_false, Option.map_eq_none_iff] at h
      intro s hs
      rcases List.mem_cons.mp hs with rfl | hs
      · exact ht
      · exact ih h s hs

/-- When the next piece is taken into the last one (`merged` of native/allocations/lib.rs). -/
def joins (l s : Span) : Prop :=
  s.lo < l.hi ∨ s = l ∨ (s.lo = l.hi ∧ s.lo < s.hi ∧ l.lo < l.hi)

instance (l s : Span) : Decidable (joins l s) := by unfold joins; infer_instance

def merge (cur : Span) : List Span → List Span
  | [] => [cur]
  | s :: rest => if joins cur s then merge ⟨cur.lo, max cur.hi s.hi⟩ rest else cur :: merge s rest

/-- Joining pieces neither gains nor loses a frequency. -/
theorem merge_holds_the_same (l : List Span) : ∀ (cur : Span) (x : Nat),
    (cur :: l).Pairwise (fun a b => a.lo ≤ b.lo) →
    ((∃ s ∈ merge cur l, s.holds x) ↔ ∃ s ∈ cur :: l, s.holds x) := by
  induction l with
  | nil => intro cur x _; simp [merge]
  | cons t rest ih =>
    intro cur x h
    rw [List.pairwise_cons] at h
    obtain ⟨h1, h2⟩ := h
    have ht := h1 t List.mem_cons_self
    rw [List.pairwise_cons] at h2
    unfold merge
    split
    · next hj =>
      rw [ih ⟨cur.lo, max cur.hi t.hi⟩ x (List.pairwise_cons.mpr
        ⟨fun s hs => h1 s (List.mem_cons_of_mem _ hs), h2.2⟩)]
      have key : (Span.holds ⟨cur.lo, max cur.hi t.hi⟩ x) ↔ (cur.holds x ∨ t.holds x) := by
        unfold Span.holds
        rcases hj with hj | hj | hj
        · constructor
          · intro hx; simp only at hx; omega
          · intro hx; simp only; omega
        · subst hj; simp
        · constructor
          · intro hx; simp only at hx; omega
          · intro hx; simp only; omega
      simp only [List.mem_cons, exists_eq_or_imp, key, or_assoc]
    · have := ih t x (List.pairwise_cons.mpr h2)
      simp only [List.mem_cons, exists_eq_or_imp] at this ⊢
      rw [this]

/-- The channels of a use in the order they end (`beside` of native/allocations): one that begins below
`edge`, where the one before it ends, begins there. -/
def beside : Nat → List Span → List Span
  | _, [] => []
  | edge, s :: rest => ⟨max s.lo edge, s.hi⟩ :: beside s.hi rest

theorem beside_begins_at_the_edge (l : List Span) : ∀ edge : Nat, (∀ s ∈ l, edge ≤ s.hi) →
    l.Pairwise (fun a b => a.hi ≤ b.hi) → ∀ s ∈ beside edge l, edge ≤ s.lo := by
  induction l with
  | nil => intro _ _ _ s hs; cases hs
  | cons t rest ih =>
    intro edge he hp s hs
    rw [List.pairwise_cons] at hp
    rcases List.mem_cons.mp hs with rfl | hs
    · exact Nat.le_max_right _ _
    · exact Nat.le_trans (he t List.mem_cons_self) (ih t.hi hp.1 hp.2 s hs)

/-- No frequency lies in two channels of one use, whatever edges the source has. -/
theorem channels_do_not_overlap (l : List Span) : ∀ edge : Nat, l.Pairwise (fun a b => a.hi ≤ b.hi) →
    (beside edge l).Pairwise (fun a b => a.hi ≤ b.lo) := by
  induction l with
  | nil => intro _ _; exact List.Pairwise.nil
  | cons t rest ih =>
    intro edge hp
    rw [List.pairwise_cons] at hp
    exact List.pairwise_cons.mpr ⟨beside_begins_at_the_edge rest t.hi hp.1 hp.2, ih t.hi hp.2⟩

/-- Television channel 33 as the archive has it, from 556 MHz, beside channel 32. -/
theorem channel_33 : beside 0 [⟨550, 558⟩, ⟨558, 566⟩, ⟨556, 574⟩] = [⟨550, 558⟩, ⟨558, 566⟩, ⟨566, 574⟩] := by decide

/-- The tree of bands (`groups` of src/allocations.js): a branch for each kind, in it what is of that kind. -/
def tree {α κ : Type} [DecidableEq κ] (kind : α → κ) (kinds : List κ) (bands : List α) : List (κ × List α) :=
  kinds.map fun k => (k, bands.filter fun b => kind b = k)

/-- No band is lost: each stands in the tree when its kind has a branch. -/
theorem every_band_has_a_branch {α κ : Type} [DecidableEq κ] (kind : α → κ) (kinds : List κ) (bands : List α) (b : α)
    (hb : b ∈ bands) (hk : kind b ∈ kinds) : ∃ t ∈ tree kind kinds bands, b ∈ t.2 :=
  ⟨(kind b, bands.filter fun x => kind x = kind b), List.mem_map.mpr ⟨kind b, hk, rfl⟩, by simp [hb]⟩

/-- And none stands in two, nor in one that is not its own. -/
theorem a_band_has_one_branch {α κ : Type} [DecidableEq κ] (kind : α → κ) (kinds : List κ) (bands : List α) (b : α) :
    ∀ t ∈ tree kind kinds bands, b ∈ t.2 → t.1 = kind b := by
  intro t ht hb
  obtain ⟨k, _, rfl⟩ := List.mem_map.mp ht
  simp only [List.mem_filter, decide_eq_true_eq] at hb
  exact hb.2.symm

end Waveglass.Allocations
