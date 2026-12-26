/-! Which port an address means: `base` and `offer` of src/address.js. A name or a number without a
port means the radio's own, 8073; a browser leaves the usual port of a scheme (80, 443) unsaid. -/
namespace Waveglass.Address

/-- The port reached by an address, `port` being the one written in it, if any. -/
def reached (secure : Bool) (port : Option Nat) : Nat := port.getD (if secure then 443 else 8073)

/-- The port written in the address the page keeps. -/
def base (secure : Bool) (port : Option Nat) : Option Nat :=
  let p := reached secure port
  if secure && p == 443 then none else some p

/-- The port a browser writes in the origin of a page served at `port`. -/
def origin (secure : Bool) (port : Nat) : Option Nat :=
  if port = (if secure then 443 else 80) then none else some port

/-- The port written in the address a link brings, which is such an origin. -/
def offered (secure : Bool) (port : Option Nat) : Option Nat :=
  base secure (if secure then port else some (port.getD 80))

/-- What is kept reaches the radio that was typed. -/
theorem same_radio (s : Bool) (p : Option Nat) : reached s (base s p) = reached s p := by
  cases s <;> cases p <;> simp [base, reached]
  next p => by_cases h : p = 443 <;> simp [h]

/-- Read again, a kept address is itself: a link's is shown in the form and sent from there. -/
theorem again (s : Bool) (p : Option Nat) : base s (base s p) = base s p := by
  have h := same_radio s p
  unfold base at h ⊢
  simp only at h ⊢
  rw [h]

/-- A port somebody wrote is the one that is reached, the usual ones too. -/
theorem written_stands (s : Bool) (p : Nat) : reached s (base s (some p)) = p := by
  rw [same_radio]; rfl

/-- The link on a radio's own page leads back to that radio, whatever its port. -/
theorem link_leads_back (s : Bool) (p : Nat) : reached s (offered s (origin s p)) = p := by
  unfold offered
  rw [same_radio]
  cases s <;> simp only [origin, reached] <;> by_cases h : p = 80 <;> by_cases k : p = 443 <;> simp_all

-- what the page's own code is held to as well (test/guards.mjs)
#guard base false none = some 8073
#guard offered false none = some 80
#guard base false (some 80) = some 80
#guard offered false (some 80) = some 80
#guard base false (some 8073) = some 8073
#guard offered false (some 8073) = some 8073
#guard base false (some 9000) = some 9000
#guard offered false (some 9000) = some 9000
#guard base true none = none
#guard offered true none = none
#guard base true (some 443) = none
#guard offered true (some 443) = none
#guard base true (some 80) = some 80
#guard offered true (some 80) = some 80
#guard base true (some 8443) = some 8443
#guard offered true (some 8443) = some 8443

end Waveglass.Address
