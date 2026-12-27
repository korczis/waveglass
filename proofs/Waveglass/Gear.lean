/-! The devices of the page: the steps of src/gear/state.js, for any number of them. -/
namespace Waveglass.Gear

inductive Phase | idle | opening (left : Nat) | on | lost | failed
  deriving DecidableEq, Repr
/-- A device the page knows: whether it gives a spectrum, whether it is still found, how it fares. -/
structure Device where
  spectrum : Bool
  listed : Bool
  phase : Phase
  deriving DecidableEq, Repr
structure State where
  device : Nat → Option Device
  current : Option Nat

inductive Event
  | seen (id : Nat) (spectrum : Bool) | unseen (id : Nat)
  | «open» (id : Nat) | trying (id : Nat) | opened (id : Nat) | lost (id : Nat) | failed (id : Nat)
  | closed (id : Nat) | «show» (id : Nat) | tick
  deriving Repr

def limit : Nat := 75
def start : State := ⟨fun _ => none, none⟩

/-- Where an event leads from a phase; none where it is not allowed. -/
def move : Event → Phase → Option Phase
  | .open _, .idle | .open _, .failed | .trying _, .opening _ => some (.opening limit)
  | .opened _, .idle => none
  | .opened _, _ => some .on
  | .lost _, .on | .lost _, .opening _ | .lost _, .lost => some .lost
  | .failed _, .idle => none
  | .failed _, _ => some .failed
  | .closed _, .idle => none
  | .closed _, _ => some .idle
  | _, _ => none

/-- A second goes by: an attempt that used up its time has failed. -/
def Phase.tick : Phase → Phase
  | .opening n => if n > 1 then .opening (n - 1) else .failed
  | p => p

def put (s : State) (id : Nat) (d : Option Device) : State := { s with device := fun i => if i = id then d else s.device i }
/-- One neither found nor in use is known no longer. -/
def kept (d : Device) : Option Device := if d.listed = false ∧ d.phase = .idle then none else some d

def moved (s : State) (e : Event) (id : Nat) : State :=
  match s.device id with
  | none => s
  | some d => match move e d.phase with
    | none => s
    | some p =>
      let out := put s id (kept { d with phase := p })
      if p = .idle ∧ s.current = some id then { out with current := none } else out

def step (s : State) : Event → State
  | .seen id sp => match s.device id with
    | none => put s id (some ⟨sp, true, .idle⟩)
    | some d => put s id (some { d with listed := true })
  | .unseen id => match s.device id with
    | none => s
    | some d => put s id (kept { d with listed := false })
  | .show id => match s.device id with
    | some d => if d.phase ≠ .idle ∧ d.spectrum then { s with current := some id } else s
    | none => s
  | .tick => { s with device := fun i => (s.device i).map fun d => { d with phase := d.phase.tick } }
  | .open id => moved s (.open id) id
  | .trying id => moved s (.trying id) id
  | .opened id => moved s (.opened id) id
  | .lost id => moved s (.lost id) id
  | .failed id => moved s (.failed id) id
  | .closed id => moved s (.closed id) id

/-- What the page's spectrum comes from is known, gives a spectrum and is in use. -/
def Sound (s : State) : Prop := ∀ id, s.current = some id → ∃ d, s.device id = some d ∧ d.spectrum = true ∧ d.phase ≠ .idle

theorem tick_idle (p : Phase) (h : p ≠ .idle) : p.tick ≠ .idle := by
  cases p <;> simp_all [Phase.tick]
  split <;> simp

theorem moved_sound (s : State) (e : Event) (id : Nat) (h : Sound s) : Sound (moved s e id) := by
  intro c hc
  unfold moved at hc ⊢
  cases hd : s.device id with
  | none => simp only [hd] at hc ⊢; exact h c hc
  | some d =>
    simp only [hd] at hc ⊢
    cases hm : move e d.phase with
    | none => simp only [hm] at hc ⊢; exact h c hc
    | some p =>
      simp only [hm] at hc ⊢
      by_cases hp : p = .idle ∧ s.current = some id
      · simp [hp] at hc
      · simp only [hp, ite_false, put] at hc ⊢
        obtain ⟨x, hx, hs, hi⟩ := h c hc
        by_cases hci : c = id
        · subst hci
          have hpi : p ≠ .idle := fun w => hp ⟨w, hc⟩
          rw [hd] at hx
          cases hx
          exact ⟨{ d with phase := p }, by simp [kept, hpi], hs, hpi⟩
        · exact ⟨x, by simp [hci, hx], hs, hi⟩

theorem step_sound (s : State) (e : Event) (h : Sound s) : Sound (step s e) := by
  cases e with
  | seen id sp =>
    intro c hc
    cases hd : s.device id with
    | none =>
      simp only [step, hd, put] at hc ⊢
      obtain ⟨x, hx, r⟩ := h c hc
      have : c ≠ id := fun w => by subst w; rw [hd] at hx; cases hx
      exact ⟨x, by simp [this, hx], r⟩
    | some d =>
      simp only [step, hd, put] at hc ⊢
      obtain ⟨x, hx, r⟩ := h c hc
      by_cases w : c = id
      · subst w; rw [hd] at hx; cases hx; exact ⟨{ d with listed := true }, by simp, r⟩
      · exact ⟨x, by simp [w, hx], r⟩
  | unseen id =>
    intro c hc
    cases hd : s.device id with
    | none => simp only [step, hd] at hc ⊢; exact h c hc
    | some d =>
      simp only [step, hd, put] at hc ⊢
      obtain ⟨x, hx, r⟩ := h c hc
      by_cases w : c = id
      · subst w; rw [hd] at hx; cases hx; exact ⟨{ d with listed := false }, by simp [kept, r.2], r⟩
      · exact ⟨x, by simp [w, hx], r⟩
  | «show» id =>
    intro c hc
    cases hd : s.device id with
    | none => simp only [step, hd] at hc ⊢; exact h c hc
    | some d =>
      simp only [step, hd] at hc ⊢
      split at hc
      · rename_i ok; cases hc; simp only [ok]; exact ⟨d, by simp [ok.1, hd], ok.2, ok.1⟩
      · rename_i no; simp only [no]; exact h c hc
  | tick =>
    intro c hc
    obtain ⟨x, hx, hs, hi⟩ := h c hc
    exact ⟨{ x with phase := x.phase.tick }, by simp [step, hx], hs, tick_idle _ hi⟩
  | «open» id => exact moved_sound s _ id h
  | trying id => exact moved_sound s _ id h
  | opened id => exact moved_sound s _ id h
  | lost id => exact moved_sound s _ id h
  | failed id => exact moved_sound s _ id h
  | closed id => exact moved_sound s _ id h

def run (s : State) (es : List Event) : State := es.foldl step s

/-- Whatever happens, in whatever order: the page never shows a radio it does not know, one that gives
no spectrum, or one it is not connected to. -/
theorem always_sound (es : List Event) : Sound (run start es) := by
  have go : ∀ (es : List Event) (s : State), Sound s → Sound (run s es) := by
    intro es
    induction es with
    | nil => intro s h; exact h
    | cons e es ih => intro s h; exact ih _ (step_sound s e h)
  exact go es start (fun _ h => by cases h)

/-- One device at most is the page's: two that are, are the same. -/
theorem one_current (s : State) (a b : Nat) (ha : s.current = some a) (hb : s.current = some b) : a = b := by
  rw [ha] at hb; cases hb; rfl

/-- An event a device's phase does not allow changes nothing at all. -/
theorem refused (s : State) (e : Event) (id : Nat) (d : Device) (hd : s.device id = some d) (h : move e d.phase = none) :
    moved s e id = s := by simp [moved, hd, h]
/-- Nor does one about a device nobody knows. -/
theorem unknown (s : State) (e : Event) (id : Nat) (h : s.device id = none) : moved s e id = s := by simp [moved, h]

def ticks : Nat → Phase → Phase
  | 0, p => p
  | n + 1, p => ticks n p.tick

theorem ticks_failed (n : Nat) : ticks n .failed = .failed := by
  induction n with
  | zero => rfl
  | succ n ih => exact ih

/-- No attempt lasts for ever: left alone, it has failed when its ticks are used up. -/
theorem attempt_ends (n : Nat) : ∀ left, left ≤ n + 1 → ticks (n + 1) (.opening left) = .failed := by
  induction n with
  | zero => intro left h; have : ¬ left > 1 := by omega
            simp [ticks, Phase.tick, this]
  | succ n ih =>
    intro left h
    by_cases w : left > 1
    · have e : (Phase.opening left).tick = .opening (left - 1) := by simp [Phase.tick, w]
      show ticks (n + 1) (Phase.opening left).tick = .failed
      rw [e]; exact ih _ (by omega)
    · have e : (Phase.opening left).tick = .failed := by simp [Phase.tick, w]
      show ticks (n + 1) (Phase.opening left).tick = .failed
      rw [e]; exact ticks_failed _

theorem connecting_ends : ticks limit (.opening limit) = .failed := attempt_ends 74 75 (by omega)

end Waveglass.Gear
