/-! What a receiver of speech is given beside its detector: `Aids::rules`, `Aids::follows` and the forced
squelch of native/receiver.rs, and `setAids` of src/dsp.js. The kernels' AFC follows only what a squelch
hears, so the AFC alone brings one: here is why that one never silences anybody. -/
namespace Waveglass.Aids

/-- The two settings asked for: the squelch in dB and the AFC's reach in hertz; 0 is off. -/
structure Asked where
  squelch : Nat
  afc : Nat

/-- A squelch the kernel runs: the level that opens it, in dB, and whether it is held open. -/
structure Squelch where
  opens : Nat
  forced : Bool
  deriving DecidableEq

/-- `usual` is the level of the kernel's own rule. -/
def given (usual : Nat) (a : Asked) : Option Squelch :=
  if a.squelch = 0 then if a.afc = 0 then none else some ⟨usual, true⟩ else some ⟨a.squelch, false⟩

/-- Whether sound passes, where the carrier quiets the noise by `quiets` dB. -/
def passes (s : Option Squelch) (quiets : Nat) : Bool :=
  match s with
  | none => true
  | some s => s.forced || decide (s.opens ≤ quiets)

/-- A receiver whose squelch nobody asked for is never silent, however weak the station, with the AFC or without. -/
theorem never_silent_unasked (usual quiets afc : Nat) : passes (given usual ⟨0, afc⟩) quiets = true := by
  unfold given; by_cases h : afc = 0 <;> simp [h, passes]

/-- The AFC always has the squelch it listens by. -/
theorem afc_has_ears (usual : Nat) (a : Asked) (h : a.afc ≠ 0) : (given usual a).isSome = true := by
  unfold given; by_cases s : a.squelch = 0 <;> simp [s, h]

/-- A squelch that was asked for opens at the level asked for and not below it, whatever the AFC. -/
theorem asked_is_kept (usual quiets : Nat) (a : Asked) (h : a.squelch ≠ 0) :
    passes (given usual a) quiets = decide (a.squelch ≤ quiets) := by
  simp [given, h, passes]

/-- With both off nothing is added: the receiver is the one it was. -/
theorem off_adds_nothing (usual : Nat) : given usual ⟨0, 0⟩ = none := rfl

end Waveglass.Aids
