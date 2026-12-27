/-!
# The knowledge base

What native/knowledge/lib.rs promises of `by_law` and of what a record has from its family: the laws
stop, nothing said is lost or changed, no law that could still speak is left unheard, and a record's
own word stands before its family's.
-/
namespace Waveglass.Knowledge

/-- A law by its keys: from what it needs it gives one more. -/
structure Law where
  needs : List Nat
  gives : Nat

/-- The law can speak and has something new to say. -/
def Law.speaks (l : Law) (known : List Nat) : Bool := l.needs.all known.contains && !known.contains l.gives

/-- One round: each law in turn adds what it gives. -/
def round : List Law → List Nat → List Nat
  | [], known => known
  | l :: rest, known => round rest (if l.speaks known then l.gives :: known else known)

/-- A round loses nothing. -/
theorem round_keeps (laws : List Law) : ∀ known k, k ∈ known → k ∈ round laws known := by
  induction laws with
  | nil => intro known k h; exact h
  | cons l rest ih =>
    intro known k h
    unfold round
    split
    · exact ih _ k (List.mem_cons_of_mem _ h)
    · exact ih _ k h

/-- A round never shortens what is known. -/
theorem round_grows (laws : List Law) : ∀ known, known.length ≤ (round laws known).length := by
  induction laws with
  | nil => intro known; exact Nat.le_refl _
  | cons l rest ih =>
    intro known
    unfold round
    split
    · exact Nat.le_trans (Nat.le_succ _) (ih (l.gives :: known))
    · exact ih known

/-- When a round adds nothing, no law has anything new to say: what is known is closed under the laws. -/
theorem a_quiet_round_is_the_end (laws : List Law) :
    ∀ known, (round laws known).length = known.length → ∀ l ∈ laws, l.speaks known = false := by
  induction laws with
  | nil => intro _ _ l hl; cases hl
  | cons l rest ih =>
    intro known h m hm
    unfold round at h
    by_cases hs : l.speaks known = true
    · simp only [hs] at h
      have := round_grows rest (l.gives :: known)
      simp only [List.length_cons] at this
      simp only [ite_true] at h
      omega
    · simp only [hs] at h
      rcases List.mem_cons.mp hm with rfl | hm
      · simpa using hs
      · exact ih known (by simpa using h) m hm

/-- The laws whose answer is not known yet. -/
def silent (laws : List Law) (known : List Nat) : Nat := laws.countP fun l => !known.contains l.gives

/-- Each fact a law adds leaves fewer laws to hear, so the rounds end after at most as many as there are laws. -/
theorem a_fact_leaves_fewer_laws (laws : List Law) (known : List Nat) (l : Law) (hl : l ∈ laws) (hs : l.speaks known = true) :
    silent laws (l.gives :: known) < silent laws known := by
  have new : l.gives ∉ known := by
    simp only [Law.speaks, Bool.and_eq_true, Bool.not_eq_true', List.contains_eq_mem, decide_eq_false_iff_not] at hs
    exact hs.2
  unfold silent
  induction laws with
  | nil => cases hl
  | cons m rest ih =>
    have le : ∀ (r : List Law), r.countP (fun x => !(l.gives :: known).contains x.gives) ≤ r.countP (fun x => !known.contains x.gives) := by
      intro r
      apply List.countP_mono_left
      intro x _ hx
      simp only [List.contains_eq_mem, List.mem_cons, Bool.not_eq_true', decide_eq_false_iff_not, not_or] at hx ⊢
      exact hx.2
    simp only [List.countP_cons]
    rcases List.mem_cons.mp hl with rfl | hr
    · have := le rest
      have a : (!(l.gives :: known).contains l.gives) = false := by simp
      have b : (!known.contains l.gives) = true := by simpa using new
      rw [a, b]
      simp only [Bool.false_eq_true, ite_false, ite_true]
      omega
    · have h := ih hr
      have one : (if (!(l.gives :: known).contains m.gives) = true then 1 else 0) ≤ (if (!known.contains m.gives) = true then 1 else 0) := by
        by_cases hk : m.gives ∈ known
        · simp [hk]
        · split <;> simp [hk]
      omega

/-- What a record says of a key: its own word, else its family's. -/
def says (own family : Nat → Option α) (key : Nat) : Option α := (own key).or (family key)

theorem its_own_word_stands (own family : Nat → Option α) (key : Nat) (v : α) (h : own key = some v) :
    says own family key = some v := by simp [says, h]

theorem else_its_familys (own family : Nat → Option α) (key : Nat) (h : own key = none) :
    says own family key = family key := by simp [says, h]

end Waveglass.Knowledge
