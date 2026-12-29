/-! What a driver of one's own may not hide: `sound` and `honest` of native/rhai/driver.rs, and the
guard `powers` of front.rs. A setting is its key and what it writes for on and for off. Then who may send a
setting that a radio describes itself: `Gate::judge` of native/server/drivers.rs, and what the page makes of
it (`of` of src/gear/params.js, src/front-end.js). -/
namespace Waveglass.Drivers

structure Setting where
  key : Nat
  on : Nat
  off : Nat
deriving DecidableEq

structure Switch where
  id : Nat
  setting : Setting
  powers : Bool
  default : Bool

/-- No switch that powers the antenna is on by default. -/
def sound (own : List Switch) : Bool := own.all fun s => !(s.powers && s.default)

/-- What a record it stands on guards by its setting, the own record guards by one of the settings they guard it with. -/
def bySetting (known own : List Switch) : Bool :=
  own.all fun s => !(known.any fun k => k.powers && decide (k.setting.key = s.setting.key)) ||
    (s.powers && known.any fun k => k.powers && decide (s.setting = k.setting))

/-- And the id of a guarded switch is one of a guarded switch, whatever it sets: a server elsewhere is sent the id. -/
def byId (known own : List Switch) : Bool :=
  own.all fun s => !(known.any fun k => k.powers && decide (k.id = s.id)) || s.powers

def honest (known own : List Switch) : Bool := byId known own && bySetting known own

/-- The guard: whether turning the switch `id` on needs the admin key. -/
def asksKey (record : List Switch) (id : Nat) : Bool := record.any fun s => s.powers && s.id = id

/-- Whatever an accepted driver calls it, a switch that any record it stands on guards needs the key, writes
what a guarded one writes, and is off until somebody with the key turns it on. -/
theorem guarded_stays_guarded {known own : List Switch} (h : honest known own = true) (d : sound own = true)
    {s : Switch} (hs : s ∈ own) (hk : ∃ k ∈ known, k.powers = true ∧ k.setting.key = s.setting.key) :
    asksKey own s.id = true ∧ s.default = false ∧ ∃ k ∈ known, k.powers = true ∧ s.setting = k.setting := by
  have hh := List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).2 s hs
  have dd := List.all_eq_true.mp d s hs
  obtain ⟨k, km, kp, kk⟩ := hk
  have guarded : (known.any fun k => k.powers && decide (k.setting.key = s.setting.key)) = true :=
    List.any_eq_true.mpr ⟨k, km, by simp [kp, kk]⟩
  rw [guarded] at hh
  simp only [Bool.not_true, Bool.false_or, Bool.and_eq_true] at hh
  obtain ⟨k', km', e⟩ := List.any_eq_true.mp hh.2
  simp only [Bool.and_eq_true, decide_eq_true_eq] at e
  refine ⟨List.any_eq_true.mpr ⟨s, hs, by simp [hh.1]⟩, ?_, k', km', e.1, e.2⟩
  simpa [hh.1] using dd

/-- A switch by the id of a guarded one says that it powers the antenna, needs the key, and is off. -/
theorem guarded_id_stays_guarded {known own : List Switch} (h : honest known own = true) (d : sound own = true)
    {s : Switch} (hs : s ∈ own) (hk : ∃ k ∈ known, k.powers = true ∧ k.id = s.id) :
    s.powers = true ∧ asksKey own s.id = true ∧ s.default = false := by
  have hh := List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).1 s hs
  have dd := List.all_eq_true.mp d s hs
  obtain ⟨k, km, kp, kk⟩ := hk
  have guarded : (known.any fun k => k.powers && decide (k.id = s.id)) = true :=
    List.any_eq_true.mpr ⟨k, km, by simp [kp, kk]⟩
  rw [guarded] at hh
  simp only [Bool.not_true, Bool.false_or] at hh
  exact ⟨hh, List.any_eq_true.mpr ⟨s, hs, by simp [hh]⟩, by simpa [hh] using dd⟩

/-- A default the check accepts is one of the steps a slider can stand on. -/
def onStep (min max step default : Int) : Bool := !(default < min || default > max || (default - min) % step != 0)

theorem a_default_is_a_step {min max step default : Int} (h : onStep min max step default = true) :
    ∃ n : Int, default = min + step * n ∧ min ≤ default ∧ default ≤ max := by
  simp only [onStep, Bool.not_eq_true', Bool.or_eq_false_iff, decide_eq_false_iff_not, Int.not_lt, bne_eq_false_iff_eq, gt_iff_lt] at h
  obtain ⟨⟨lo, hi⟩, m⟩ := h
  exact ⟨(default - min) / step, by have := Int.mul_ediv_add_emod (default - min) step; omega, lo, hi⟩

/-! A setting that a radio describes itself, on its way to the radio. -/

/-- What is sent for a setting, and what it stands at. `null` is a word somebody may send, and where it is what the
setting stands at, nobody knows. -/
inductive Value where
  | off
  | on
  | at (n : Nat)
  | null
deriving DecidableEq

/-- Anything but a plain "off" is on. -/
def Value.isOn (v : Value) : Bool := v ≠ .off

/-- What stands before a radio: a server of many radios, whose admin key the sender has or not; the bridge of one,
started with `--antenna-power` or not; the way from the internet, which no key opens. -/
inductive Gate where
  | many (admin : Bool)
  | bridge (allowed : Bool)
  | relay

/-- Whether who sends may put a voltage on the antenna there. -/
def Gate.isOpen : Gate → Bool
  | .many admin => admin
  | .bridge allowed => allowed
  | .relay => false

/-- Whether a described setting counts as powering the antenna, by its own word: only a plain `powers: false` clears it. -/
def counts (word : Option Bool) : Bool := word ≠ some false

/-- What a radio says of a setting: nothing at all, or its word, which it may leave out. -/
abbrev Said := Option (Option Bool)

/-- A tuning says a setting by itself, among its `settings`, or both. -/
structure Sent where
  flat : Option Value
  among : Option Value

def Sent.all (s : Sent) : List Value := s.flat.toList ++ s.among.toList

/-- It goes on as it came, it goes on without this setting, or nothing of it does. -/
inductive Verdict where
  | passes
  | without
  | refused
deriving DecidableEq

/-- Whether `v` changes nothing where the setting stands at `stands`. -/
def same (stands v : Value) : Bool := stands ≠ .null && (stands = .on || v = stands)

/-- The guard of a setting. -/
def judge (gate : Gate) (said : Said) (stands : Value) (sent : Sent) : Verdict :=
  if gate.isOpen then .passes else
  match said with
  | none => if sent.among.any Value.isOn then .refused else .passes
  | some word =>
    if !(counts word && sent.all.any Value.isOn) then .passes else
    match gate with
    | .many _ => .refused
    | _ => if sent.all.all (same stands) then .without else .refused

/-- Whether something but "off" comes to the setting: past the guard, and to a radio that has it. A name of its own that
a radio does not know it refuses (`tune` of native/radio/tuning.rs). -/
def comes (gate : Gate) (said : Said) (stands : Value) (sent : Sent) : Bool :=
  judge gate said stands sent = .passes && said.isSome && sent.all.any Value.isOn

/-- Without the admin key, or the option at a bridge, nothing but "off" comes to a setting that the radio does not
describe, or of which it does not plainly say that it powers no antenna. -/
theorem never_without_leave {gate : Gate} (closed : gate.isOpen = false) {said : Said} (h : said ≠ some (some false))
    (stands : Value) (sent : Sent) : comes gate said stands sent = false := by
  match said with
  | none => simp [comes]
  | some word =>
    have c : counts word = true := by simp only [counts, ne_eq, decide_eq_true_eq]; intro e; exact h (by rw [e])
    cases o : sent.all.any Value.isOn with
    | false => simp [comes, o]
    | true => cases gate <;> simp [comes, judge, closed, c, o] <;> split <;> simp

/-- From the internet nobody does it, whatever their key: no way opens that gate. -/
theorem the_relay_is_never_open : Gate.relay.isOpen = false := rfl

/-- What is not said counts as said. -/
theorem silence_powers (gate : Gate) (stands : Value) (sent : Sent) :
    judge gate (some none) stands sent = judge gate (some (some true)) stands sent := by
  simp [judge, counts]

/-- Off is open to whoever may tune, at every gate and for every setting. -/
theorem off_is_open (gate : Gate) (said : Said) (stands : Value) {sent : Sent} (h : sent.all.any Value.isOn = false) :
    judge gate said stands sent = .passes := by
  have among : sent.among.any Value.isOn = false := by
    cases e : sent.among with
    | none => rfl
    | some v => simp only [Sent.all, e, List.any_append, Bool.or_eq_false_iff] at h; simpa using h.2
  cases said <;> simp [judge, h, among]

/-- What a known setting stands at may be sent along to a bridge and from the internet: it is not refused, -/
theorem what_stands_goes_along {gate : Gate} (one : ∀ admin, gate ≠ .many admin) (word : Option Bool) {stands : Value}
    (known : stands ≠ .null) {sent : Sent} (h : ∀ v ∈ sent.all, v = stands) :
    judge gate (some word) stands sent ≠ .refused := by
  have all : sent.all.all (same stands) = true := by
    simp only [List.all_eq_true]; intro v hv; simp [same, known, h v hv]
  cases gate with
  | many a => exact absurd rfl (one a)
  | bridge a => simp only [judge, all]; split <;> (try split) <;> simp
  | relay => simp only [judge, all]; split <;> (try split) <;> simp

/-- and what goes on without the setting asked for nothing new: it was on, or stood at just that. -/
theorem nothing_new_is_dropped {gate : Gate} {said : Said} {stands : Value} {sent : Sent}
    (h : judge gate said stands sent = .without) : ∀ v ∈ sent.all, stands = .on ∨ v = stands := by
  have all : sent.all.all (same stands) = true := by
    revert h; unfold judge
    split <;> try simp
    split <;> try simp
    all_goals (try split) <;> try simp
    all_goals (try split) <;> simp_all
  intro v hv
  have := List.all_eq_true.mp all v hv
  simp only [same, Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq] at this
  exact this.2

/-- One that plainly powers no antenna is held up nowhere, -/
theorem harmless_passes (gate : Gate) (stands : Value) (sent : Sent) : judge gate (some (some false)) stands sent = .passes := by
  simp [judge, counts]
/-- and who has the key, or the option, sends what they like. -/
theorem with_leave (gate : Gate) (h : gate.isOpen = true) (said : Said) (stands : Value) (sent : Sent) :
    judge gate said stands sent = .passes := by simp [judge, h]

/-- What the page draws of a described setting: whether it says that it powers the antenna, or nothing at all for one
that counts as such and is no switch. -/
def drawn (word : Option Bool) (isSwitch : Bool) : Option Bool :=
  if counts word && !isSwitch then none else some (counts word)

/-- Whether an address, or a tuning sent again after a question, may carry a setting. -/
def carried (word : Option Bool) : Bool := !counts word

/-- What the page draws without a warning is what a gate lets through, and so is what it lets an address carry. -/
theorem drawn_as_judged {word : Option Bool} {isSwitch : Bool} (h : drawn word isSwitch = some false ∨ carried word = true)
    (gate : Gate) (stands : Value) (sent : Sent) : judge gate (some word) stands sent = .passes := by
  have c : counts word = false := by
    rcases h with h | h
    · unfold drawn at h; split at h <;> simp_all
    · simpa [carried] using h
  simp [judge, c]

-- held to by the page's address and its second question (test/gains.test.mjs)
#guard carried none = false
#guard carried (some true) = false
#guard carried (some false) = true

end Waveglass.Drivers
