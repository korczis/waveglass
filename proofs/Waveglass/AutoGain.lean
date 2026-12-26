/-! The search for a gain: `levels` and `search` of src/auto-gain.js, in whole decibels. -/
namespace Waveglass.AutoGain

/-- A stage's setting at level `i` of `n`: that share of its range, on its nearest step, a half up. -/
def level (min step steps n i : Nat) : Nat := min + (2 * steps * i + n) / (2 * n) * step

/-- The first level is the least gain, the last one the most. -/
theorem level_ends (min step steps n : Nat) (h : 0 < n) :
    level min step steps n 0 = min ∧ level min step steps n n = min + steps * step := by
  constructor
  · have : n / (2 * n) = 0 := Nat.div_eq_of_lt (by omega)
    simp [level, this]
  · have : (2 * steps * n + n) / (2 * n) = steps := by
      rw [show 2 * steps * n + n = n + 2 * n * steps by rw [Nat.mul_right_comm, Nat.add_comm],
        Nat.add_mul_div_left _ _ (by omega), Nat.div_eq_of_lt (by omega), Nat.zero_add]
    simp [level, this]

/-- No level asks a stage for more than it has. -/
theorem level_within (min step steps n i : Nat) (h : 0 < n) (hi : i ≤ n) :
    level min step steps n i ≤ min + steps * step := by
  rw [← (level_ends min step steps n h).2]
  unfold level
  apply Nat.add_le_add_left
  apply Nat.mul_le_mul_right
  apply Nat.div_le_div_right
  exact Nat.add_le_add_right (Nat.mul_le_mul_left _ hi) _

inductive Why | strong | most | noise
  deriving DecidableEq

def Why.said : Why → String
  | .strong => "strong" | .most => "most" | .noise => "noise"

def median (xs : List Int) : Int := (xs.mergeSort (· ≤ ·)).getD (xs.length / 2) 0

/-- Above it a station has no room to fade up. -/
def top : Int := -10
def rise : Int := 6

/-- The level taken, and why, of the levels' (floor, highest signal) in turn. -/
def climb (passed : List Int) (best : Option Nat) (i : Nat) : List (Int × Int) → Option (Nat × Why)
  | [] => best.map (·, .most)
  | (floor, high) :: rest =>
    if best.isSome ∧ high > top then best.map (·, .strong)
    else if passed.length ≥ 3 ∧ floor - median passed ≥ rise then some (i, .noise)
    else climb (passed ++ [floor]) (some i) (i + 1) rest

/-- Past the least gain, no level is taken at which a signal stands near full scale. -/
theorem never_near_full_scale (seen rest : List (Int × Int)) (passed : List Int) (best : Option Nat)
    (hb : ∀ k, best = some k → k = 0 ∨ ∃ f h, (seen ++ rest)[k]? = some (f, h) ∧ h ≤ top)
    (h0 : best = none → seen.length = 0) (k : Nat) (w : Why)
    (h : climb passed best seen.length rest = some (k, w)) :
    k = 0 ∨ ∃ f t, (seen ++ rest)[k]? = some (f, t) ∧ t ≤ top := by
  induction rest generalizing seen passed best with
  | nil =>
    cases best with
    | none => simp [climb] at h
    | some b => simp only [climb, Option.map_some, Option.some.injEq, Prod.mk.injEq] at h; exact h.1 ▸ hb b rfl
  | cons r rs ih =>
    obtain ⟨floor, high⟩ := r
    have here : seen.length = 0 ∨ ∃ f t, (seen ++ (floor, high) :: rs)[seen.length]? = some (f, t) ∧ t ≤ top ∨
        (best.isSome ∧ high > top) := by
      cases best with
      | none => exact Or.inl (h0 rfl)
      | some b =>
        by_cases ht : high > top
        · exact Or.inr ⟨0, 0, Or.inr ⟨rfl, ht⟩⟩
        · exact Or.inr ⟨floor, high, Or.inl ⟨by simp, by omega⟩⟩
    unfold climb at h
    split at h
    · cases best with
      | none => simp at h
      | some b => simp only [Option.map_some, Option.some.injEq, Prod.mk.injEq] at h; exact h.1 ▸ hb b rfl
    · rename_i hn
      have now : seen.length = 0 ∨ ∃ f t, (seen ++ (floor, high) :: rs)[seen.length]? = some (f, t) ∧ t ≤ top := by
        rcases here with h | ⟨f, t, h | h⟩
        · exact Or.inl h
        · exact Or.inr ⟨f, t, h⟩
        · exact absurd h hn
      split at h
      · simp only [Option.some.injEq, Prod.mk.injEq] at h; exact h.1 ▸ now
      · have e : seen ++ (floor, high) :: rs = (seen ++ [(floor, high)]) ++ rs := by simp
        rw [e] at now ⊢
        apply ih (seen ++ [(floor, high)]) (passed ++ [floor]) (some seen.length)
        · intro k hk; simp only [Option.some.injEq] at hk; exact hk ▸ now
        · simp
        · simpa using h

/-- A radio with a level to try is given one. -/
theorem always_answers (rest : List (Int × Int)) (passed : List Int) (b i : Nat) :
    (climb passed (some b) i rest).isSome := by
  induction rest generalizing passed b i with
  | nil => rfl
  | cons r rs ih =>
    unfold climb
    split
    · rfl
    · split
      · rfl
      · exact ih _ _ _

end Waveglass.AutoGain
