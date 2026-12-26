/-! Where a scan looks: the windows of a sweep (native/core/sweep.rs) and who has the radio
(native/core/plan.rs). -/
namespace Waveglass.Plan

/-- The centre of window `i`, of the plain pass or of the one moved by half a window. -/
def centre (low half : Int) (moved : Bool) (i : Int) : Int :=
  low + 2 * half * i + if moved then 0 else half

/-- Seen: inside what is used of the window, and outside the hole at its centre. -/
def Sees (half hole c hz : Int) : Prop := (c - half ≤ hz ∧ hz ≤ c + half) ∧ (hz < c - hole ∨ c + hole < hz)

/-- Every frequency of the range is seen in the clear by a window of one pass or of the other: the
plain one that holds it, or the moved one on that side of its centre. -/
theorem covered (low half hole hz : Int) (h : 0 < half) (hh : 2 * hole < half) (h0 : 0 ≤ hole)
    (hl : low ≤ hz) : ∃ moved i, 0 ≤ i ∧ Sees half hole (centre low half moved i) hz := by
  have w : 0 < 2 * half := by omega
  have e := Int.emod_add_mul_ediv (hz - low) (2 * half)
  have r0 := Int.emod_nonneg (hz - low) (Int.ne_of_gt w)
  have r1 := Int.emod_lt_of_pos (hz - low) w
  have q0 : 0 ≤ (hz - low) / (2 * half) := Int.ediv_nonneg (by omega) (by omega)
  generalize hq : (hz - low) / (2 * half) = q at *
  generalize (hz - low) % (2 * half) = r at *
  by_cases clear : r < half - hole ∨ half + hole < r
  · refine ⟨false, q, q0, ?_⟩
    simp only [Sees, centre, Bool.false_eq_true, ↓reduceIte]
    omega
  · by_cases left : r ≤ half
    · refine ⟨true, q, q0, ?_⟩
      simp only [Sees, centre, ↓reduceIte]
      omega
    · refine ⟨true, q + 1, by omega, ?_⟩
      simp only [Sees, centre, ↓reduceIte, Int.mul_add]
      omega

/-- A part of a band no wider than twice the reach less a kHz stays in reach of its centre, though
the centre is rounded to the nearest kHz: every channel of a scan's window can be received. -/
theorem heard (part reach middle centre hz : Int) (h : part ≤ 2 * reach - 1000)
    (round : -500 ≤ centre - middle ∧ centre - middle ≤ 500) (inside : 2 * middle - part ≤ 2 * hz ∧ 2 * hz ≤ 2 * middle + part) :
    centre - reach ≤ hz ∧ hz ≤ centre + reach := by
  omega

/-- What a plan wants of the radio. -/
inductive Want where
  | free
  | stay
  | go (hz : Int)

def first : Want → Want → Want
  | .free, b => b
  | a, _ => a

def person (listens : Bool) : Want := if listens then .stay else .free

/-- While somebody listens no scan moves the radio, whatever it wants. -/
theorem listener_keeps_the_radio (scan : Want) : first (person true) scan = .stay := rfl

/-- And when nobody does, the scan gets what it wants. -/
theorem scan_when_free (scan : Want) : first (person false) scan = scan := rfl

theorem first_assoc (a b c : Want) : first (first a b) c = first a (first b c) := by
  cases a <;> rfl

end Waveglass.Plan
