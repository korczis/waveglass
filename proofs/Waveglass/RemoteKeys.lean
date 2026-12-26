/-! Committing a credential is a local state transition. The caller supplies the result of
verification by the radio. An empty string represents the absence of a stored value. -/
namespace Waveglass.RemoteKeys

def after (previous : String) (latest ticket : Nat) (candidate : String)
    (verified forget : Bool) : String :=
  if ticket ≠ latest then previous
  else if forget then ""
  else if verified ∧ candidate ≠ "" then candidate
  else previous

abbrev Store := String → String

def commit (s : Store) (id : String) (latest ticket : Nat) (candidate : String)
    (verified forget : Bool) : Store :=
  fun atId => if atId = id then after (s id) latest ticket candidate verified forget else s atId

/-- Neither a write nor a deletion ever changes another radio. -/
theorem other_radio (s : Store) (id other : String) (latest ticket : Nat)
    (candidate : String) (verified forget : Bool) (different : other ≠ id) :
    commit s id latest ticket candidate verified forget other = s other := by
  simp [commit, different]

/-- A reply from a displaced attempt cannot undo a write or an explicit removal. -/
theorem stale_ignored (s : Store) (id : String) (latest ticket : Nat)
    (candidate : String) (verified forget : Bool) (stale : ticket ≠ latest) :
    commit s id latest ticket candidate verified forget = s := by
  funext k
  by_cases same : k = id <;> simp [commit, after, same, stale]

/-- An unsuccessful verification leaves the entire committed store intact. -/
theorem rejected_ignored (s : Store) (id : String) (latest ticket : Nat)
    (candidate : String) :
    commit s id latest ticket candidate false false = s := by
  funext k
  by_cases same : k = id <;> simp [commit, after, same]

theorem empty_ignored (s : Store) (id : String) (latest ticket : Nat) (verified : Bool) :
    commit s id latest ticket "" verified false = s := by
  funext k
  by_cases same : k = id <;> simp [commit, after, same]

theorem verified_committed (s : Store) (id : String) (latest : Nat)
    (candidate : String) (present : candidate ≠ "") :
    commit s id latest latest candidate true false id = candidate := by
  simp [commit, after, present]

theorem forget_target (s : Store) (id : String) (latest : Nat)
    (candidate : String) (verified : Bool) :
    commit s id latest latest candidate verified true id = "" := by
  simp [commit, after]

/-- For an existing credential, deletion requires an explicit current forget action. -/
theorem removal_requires_forget (s : Store) (id : String) (latest ticket : Nat)
    (candidate : String) (verified forget : Bool) (present : s id ≠ "")
    (removed : commit s id latest ticket candidate verified forget id = "") :
    ticket = latest ∧ forget = true := by
  simp only [commit, ite_true, after] at removed
  split at removed
  · contradiction
  · split at removed
    · simp_all
    · split at removed <;> simp_all

end Waveglass.RemoteKeys
