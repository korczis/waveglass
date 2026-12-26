/-! A setting's value: `snap` of src/gear/params.js, in the setting's own whole units; and which settings
work, `allowed` there, when one needs another. -/
namespace Waveglass.Params

/-- The nearest value at or under `max`, counted in steps from `min`; `v` is how far over `min`. -/
def steps (width step v : Nat) : Nat := min (width / step) ((min width v + step / 2) / step)
/-- What the control holds for `v`. -/
def snap (lo width step v : Int) : Int :=
  lo + (steps width.toNat step.toNat (v - lo).toNat * step.toNat : Nat)

/-- A value stays between the setting's ends. -/
theorem in_range (lo width step v : Int) (hw : 0 ≤ width) :
    lo ≤ snap lo width step v ∧ snap lo width step v ≤ lo + width := by
  have h : steps width.toNat step.toNat (v - lo).toNat * step.toNat ≤ width.toNat :=
    Nat.le_trans (Nat.mul_le_mul_right _ (Nat.min_le_left _ _)) (Nat.div_mul_le_self _ _)
  unfold snap
  omega

/-- It stands on a step. -/
theorem on_step (lo width step v : Int) :
    ∃ k : Nat, snap lo width step v = lo + (k * step.toNat : Nat) := ⟨_, rfl⟩

theorem steps_again (width step k : Nat) (hs : 0 < step) (hk : k ≤ width / step) :
    steps width step (k * step) = k := by
  have fits : k * step ≤ width := Nat.le_trans (Nat.mul_le_mul_right _ hk) (Nat.div_mul_le_self _ _)
  have near : (k * step + step / 2) / step = k := by
    rw [Nat.add_comm, Nat.add_mul_div_right _ _ hs, Nat.div_eq_of_lt (Nat.div_lt_self hs (by omega))]
    omega
  unfold steps
  rw [Nat.min_eq_right fits, near]
  exact Nat.min_eq_right hk

/-- A value the control holds already is left as it is. -/
theorem idempotent (lo width step v : Int) (hs : 0 < step) :
    snap lo width step (snap lo width step v) = snap lo width step v := by
  have hs' : 0 < step.toNat := by omega
  have again := steps_again width.toNat step.toNat (steps width.toNat step.toNat (v - lo).toNat) hs' (Nat.min_le_left _ _)
  have back : (snap lo width step v - lo).toNat = steps width.toNat step.toNat (v - lo).toNat * step.toNat := by
    unfold snap; omega
  show lo + (steps width.toNat step.toNat (snap lo width step v - lo).toNat * step.toNat : Nat) = _
  rw [back, again]
  rfl

/-- What a setting needs: the place of another in the list, and whether that one holds a value it needs. -/
abbrev Need := Option (Nat × Bool)
def answer (need : Need) (acc : List Bool) : Bool :=
  match need with
  | none => true
  | some (p, met) => met && acc.getD p false
def go : List Need → List Bool → List Bool
  | [], acc => acc
  | n :: rest, acc => go rest (acc ++ [answer n acc])
/-- Which settings work, in the order they are described. -/
def allowed (l : List Need) : List Bool := go l []

/-- Every setting gets an answer, whatever it needs: none waits for ever. -/
theorem answered (l : List Need) : (allowed l).length = l.length := by
  have h : ∀ (l : List Need) (acc : List Bool), (go l acc).length = acc.length + l.length := by
    intro l
    induction l with
    | nil => intro acc; simp [go]
    | cons n rest ih => intro acc; simp [go, ih]; omega
  simpa [allowed] using h l []

theorem kept (l : List Need) : ∀ (acc : List Bool) (i : Nat), i < acc.length → (go l acc)[i]? = acc[i]? := by
  induction l with
  | nil => intro acc i _; rfl
  | cons n rest ih =>
    intro acc i h
    show (go rest (acc ++ [answer n acc]))[i]? = _
    rw [ih _ _ (by simp; omega), List.getElem?_append_left h]

theorem placed (l : List Need) : ∀ (acc : List Bool) (i : Nat) (n : Need), l[i]? = some n →
    ∃ seen, (go l acc)[acc.length + i]? = some (answer n seen) ∧ ∀ p, p < seen.length → (go l acc)[p]? = seen[p]? := by
  induction l with
  | nil => intro acc i n h; simp at h
  | cons m rest ih =>
    intro acc i n h
    cases i with
    | zero =>
      have e : m = n := by simpa using h
      subst e
      refine ⟨acc, ?_, fun p hp => kept (m :: rest) acc p hp⟩
      show (go rest (acc ++ [answer m acc]))[acc.length + 0]? = _
      rw [kept rest _ _ (by simp)]
      simp
    | succ j =>
      have hj : rest[j]? = some n := by simpa using h
      obtain ⟨seen, a, b⟩ := ih (acc ++ [answer m acc]) j n hj
      refine ⟨seen, ?_, b⟩
      have e : (acc ++ [answer m acc]).length + j = acc.length + (j + 1) := by simp; omega
      rw [← e]
      exact a

/-- One that needs nothing works. -/
theorem free_works (l : List Need) (i : Nat) (h : l[i]? = some none) : (allowed l)[i]? = some true := by
  obtain ⟨_, a, _⟩ := placed l [] i none h
  simpa [allowed, answer] using a

/-- One that works has what it needs: the value is held, and the one it needs works too. -/
theorem works_met (l : List Need) (i p : Nat) (met : Bool) (h : l[i]? = some (some (p, met)))
    (on : (allowed l)[i]? = some true) : met = true ∧ (allowed l)[p]? = some true := by
  obtain ⟨seen, a, b⟩ := placed l [] i _ h
  have a' : (allowed l)[i]? = some (answer (some (p, met)) seen) := by simpa [allowed] using a
  rw [a'] at on
  have both : met = true ∧ seen.getD p false = true := by simpa [answer] using on
  refine ⟨both.1, ?_⟩
  by_cases hp : p < seen.length
  · rw [allowed, b p hp]
    have g := both.2
    simp [List.getD, List.getElem?_eq_getElem hp] at g
    simp [List.getElem?_eq_getElem hp, g]
  · have g := both.2
    simp [List.getD, List.getElem?_eq_none (Nat.le_of_not_lt hp)] at g

end Waveglass.Params
