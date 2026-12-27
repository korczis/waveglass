/-! Which band a frequency belongs to: `rank` and the choice of `resolve` in src/modules.js. A
candidate is a band that holds the frequency; its rank is less when it fits better. -/
namespace Waveglass.Modules

structure Candidate where
  planned : Bool
  grade : Nat
  silent : Bool
  deriving DecidableEq, Repr

def rank (c : Candidate) : Nat :=
  (if c.planned then 6 else 0) + 2 * c.grade + (if c.silent then 1 else 0)

/-- The walk through the list: a later one takes the place only when it is strictly better. -/
def best : List Candidate → Option Candidate
  | [] => none
  | c :: cs => some (cs.foldl (fun b x => if rank x < rank b then x else b) c)

/-- A band written by hand comes before every band of the plan; a grade is 0, 1 or 2. -/
theorem hand_first (a b : Candidate) (ha : a.planned = false) (hb : b.planned = true)
    (h : a.grade ≤ 2) : rank a < rank b := by
  unfold rank
  simp only [ha, hb]
  split <;> split <;> simp_all <;> omega

/-- Of two of the same origin the closer hold wins, whether they are heard or only looked at. -/
theorem closer_first (a b : Candidate) (ho : a.planned = b.planned) (h : a.grade < b.grade) :
    rank a < rank b := by
  unfold rank
  rw [ho]
  split <;> split <;> split <;> omega

theorem walk (l : List Candidate) : ∀ c,
    let r := l.foldl (fun b x => if rank x < rank b then x else b) c
    r ∈ c :: l ∧ rank r ≤ rank c ∧ ∀ x ∈ l, rank r ≤ rank x := by
  induction l with
  | nil => intro c; simp
  | cons y l ih =>
    intro c
    simp only [List.foldl_cons]
    by_cases h : rank y < rank c
    · simp only [h, ite_true]
      obtain ⟨hm, hc, hl⟩ := ih y
      refine ⟨List.mem_cons_of_mem _ hm, by omega, ?_⟩
      intro x hx
      rcases List.mem_cons.mp hx with rfl | hx
      · exact hc
      · exact hl x hx
    · simp only [h, ite_false]
      obtain ⟨hm, hc, hl⟩ := ih c
      refine ⟨?_, hc, ?_⟩
      · rcases List.mem_cons.mp hm with hm | hm
        · exact List.mem_cons.mpr (Or.inl hm)
        · exact List.mem_cons_of_mem _ (List.mem_cons_of_mem _ hm)
      · intro x hx
        rcases List.mem_cons.mp hx with rfl | hx
        · omega
        · exact hl x hx

/-- What is chosen is one of the candidates, and none fits better. -/
theorem best_is_best (l : List Candidate) (r : Candidate) (h : best l = some r) :
    r ∈ l ∧ ∀ x ∈ l, rank r ≤ rank x := by
  cases l with
  | nil => cases h
  | cons c cs =>
    cases h
    obtain ⟨hm, hc, hl⟩ := walk cs c
    refine ⟨hm, ?_⟩
    intro x hx
    rcases List.mem_cons.mp hx with rfl | hx
    · exact hc
    · exact hl x hx

/-- A frequency some band holds always has a module. -/
theorem held_is_found (l : List Candidate) (h : l ≠ []) : (best l).isSome := by
  cases l with
  | nil => exact absurd rfl h
  | cons _ _ => rfl

end Waveglass.Modules
