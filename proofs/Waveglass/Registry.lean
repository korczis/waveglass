/-! Who may change what: `Registry::change` of native/server/registry.rs. A radio is its id and the
revision of the file in which it last changed. -/
namespace Waveglass.Registry

structure File where
  revision : Nat
  radios : List (Nat × Nat)

def at_ : List (Nat × Nat) → Nat → Option Nat
  | [], _ => none
  | (i, r) :: rest, id => if i = id then some r else at_ rest id

def touch (new id : Nat) : List (Nat × Nat) → List (Nat × Nat)
  | [] => []
  | (i, r) :: rest => (i, if i = id then new else r) :: touch new id rest

/-- A change of one radio, made from the revision `named`; none is a refusal. -/
def change (f : File) (id named : Nat) : Option File :=
  if at_ f.radios id = some named then some ⟨f.revision + 1, touch (f.revision + 1) id f.radios⟩ else none

theorem at_touch_same (new id : Nat) (l : List (Nat × Nat)) (h : at_ l id ≠ none) :
    at_ (touch new id l) id = some new := by
  induction l with
  | nil => exact absurd rfl h
  | cons p rest ih =>
    obtain ⟨i, r⟩ := p
    by_cases e : i = id
    · simp [touch, at_, e]
    · simp only [at_, e, ite_false] at h
      simp [touch, at_, e, ih h]

theorem at_touch_other (new id other : Nat) (l : List (Nat × Nat)) (h : other ≠ id) :
    at_ (touch new id l) other = at_ l other := by
  induction l with
  | nil => rfl
  | cons p rest ih =>
    obtain ⟨i, r⟩ := p
    by_cases e : i = other
    · have : i ≠ id := fun x => h (e ▸ x)
      simp [touch, at_, e, h]
    · simp [touch, at_, e, ih]

/-- Two operators change one radio from the same revision: the second is refused, never the first
overwritten unseen. `h`: no radio is newer than its file. -/
theorem second_is_refused {f g : File} {id named : Nat} (h : named ≤ f.revision)
    (first : change f id named = some g) : change g id named = none := by
  unfold change at first
  split at first
  · rename_i e
    simp only [Option.some.injEq] at first
    subst first
    have : at_ (touch (f.revision + 1) id f.radios) id = some (f.revision + 1) :=
      at_touch_same _ _ _ (by simp [e])
    simp only [change, this, Option.some.injEq]
    rw [ite_eq_right (by omega)]
  · simp at first

/-- Two operators at two radios never meet: what the first did refuses nothing of the second. -/
theorem others_go_on {f g : File} {id named other n : Nat} (h : other ≠ id)
    (first : change f id named = some g) (stands : at_ f.radios other = some n) :
    (change g other n).isSome := by
  unfold change at first
  split at first
  · simp only [Option.some.injEq] at first
    subst first
    simp [change, at_touch_other _ _ _ _ h, stands]
  · simp at first

/-- The file's revision only grows. -/
theorem revision_grows {f g : File} {id named : Nat} (h : change f id named = some g) :
    g.revision = f.revision + 1 := by
  unfold change at h
  split at h
  · simp only [Option.some.injEq] at h; rw [← h]
  · simp at h

end Waveglass.Registry
