/-! Who decides (native/rhai/rules.rs, native/voice.rs, src/rules.js): a profile's rule in the place of the
usual decision, and the usual decision of the squelch, over whole tenths of a decibel. That a rule ends is
the interpreter's limit on its operations, which a test holds it to; nothing here proves the interpreter. -/
namespace Waveglass.Rules

/-- What a rule comes to: an answer, or why there is none. -/
inductive Said (α : Type) where
  | answer (a : α)
  | wrong

/-- The decision: the rule's where there is one, it answers and may answer so; else the usual one. -/
def decide {α : Type} (may : α → Bool) (usual : α) : Option (Said α) → α
  | some (.answer a) => if may a then a else usual
  | _ => usual

/-- Without a rule nothing changes, -/
theorem without (α : Type) (may : α → Bool) (usual : α) : decide may usual none = usual := rfl
/-- a rule that fails leaves the usual decision, -/
theorem failed (α : Type) (may : α → Bool) (usual : α) : decide may usual (some .wrong) = usual := rfl
/-- and whatever a rule says, what is done is something that may be done, as the usual decision is. -/
theorem always_allowed (α : Type) (may : α → Bool) (usual : α) (h : may usual = true)
    (r : Option (Said α)) : may (decide may usual r) = true := by
  unfold decide; split
  · split <;> simp_all
  · exact h

/-- The correction of a carrier that a rule may ask for: at most `far` either way. -/
theorem never_farther (far usual : Int) (h : -far ≤ usual ∧ usual ≤ far) (r : Option (Said Int)) :
    (-far) ≤ decide (fun x => Decidable.decide (-far ≤ x ∧ x ≤ far)) usual r ∧
      decide (fun x => Decidable.decide (-far ≤ x ∧ x ≤ far)) usual r ≤ far := by
  have := always_allowed Int (fun x => Decidable.decide (-far ≤ x ∧ x ≤ far)) usual (by simpa using h) r
  simpa using this

/-- Where the channel goes by a carrier read `off` Hz from it (native/voice.rs, src/dsp.js): after it where it may be this
channel's own, and back to where it was tuned for a neighbour's, past `near`. -/
def follow (near off to : Int) : Int := if -near ≤ off ∧ off ≤ near then to else 0

/-- A neighbour never moves the channel, whatever the following would have made of it, -/
theorem neighbour_stays (near off to : Int) (h : near < off ∨ off < -near) : follow near off to = 0 := by
  unfold follow; split <;> omega
/-- one that may be this channel's own is followed as before, -/
theorem own_followed (near off to : Int) (h : -near ≤ off ∧ off ≤ near) : follow near off to = to := by
  unfold follow; split <;> simp_all
/-- and the reach that was set holds either way. -/
theorem follow_in_reach (near off to reach : Int) (h : -reach ≤ to ∧ to ≤ reach) :
    -reach ≤ follow near off to ∧ follow near off to ≤ reach := by
  unfold follow; split <;> omega

/-- The squelch's usual decision: `noise` is what an empty channel's noise is quieted to, below 0. -/
def quieted (isOpen : Bool) (noise opens closes : Int) : Bool := -noise ≥ if isOpen then closes else opens

/-- Between the level that closes and the one that opens it stays as it is, so a voice at the edge does not flutter. -/
theorem no_flutter (isOpen : Bool) (noise opens closes : Int) (h : closes ≤ -noise ∧ -noise < opens) :
    quieted isOpen noise opens closes = isOpen := by
  cases isOpen <;> simp [quieted] <;> omega

/-- More quiet never closes it. -/
theorem quieter_stays (isOpen : Bool) (n m opens closes : Int) (h : m ≤ n)
    (o : quieted isOpen n opens closes = true) : quieted isOpen m opens closes = true := by
  simp only [quieted, ge_iff_le, decide_eq_true_eq] at *; omega

-- tenths of a decibel; the interpreter's own answer is held to them (test/rules.test.mjs)
#guard quieted false (-140) 60 42 = true
#guard quieted false (-59) 60 42 = false
#guard quieted false (-60) 60 42 = true
#guard quieted true (-59) 60 42 = true
#guard quieted true (-42) 60 42 = true
#guard quieted true (-41) 60 42 = false
#guard quieted false 10 60 42 = false
#guard follow 4500 1200 1200 = 1200
#guard follow 4500 (-3900) (-2500) = -2500
#guard follow 4500 5700 2500 = 0
#guard follow 4500 (-4501) (-2500) = 0

end Waveglass.Rules
