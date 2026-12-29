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

/-! A switch, and the way of a tuning from who judged it to the radio that takes it. -/

/-- Whether a switch powers the antenna: the `word` of the program that runs, and what the shipped record knows of that
switch; either may be silent. -/
def powers (word known : Option Bool) : Bool := known == some true || word.getD known.isNone

/-- A shipped "yes" stands, whatever the program says. -/
theorem a_shipped_yes_stands (word : Option Bool) : powers word (some true) = true := by simp [powers]
/-- What nobody says anything of counts as powering the antenna. -/
theorem nobody_knows_powers : powers none none = true := rfl
/-- Only a plain "no" clears a switch: the program's, or the shipped record's where the program is silent. -/
theorem cleared_by_a_no {word known : Option Bool} (h : powers word known = false) :
    word = some false ∨ (word = none ∧ known = some false) := by
  match word, known with
  | some false, _ => exact .inl rfl
  | none, some false => exact .inr ⟨rfl, rfl⟩
  | some true, k => simp [powers] at h
  | none, none => simp [powers] at h
  | none, some true => simp [powers] at h

-- held to by powering in native/server/drivers.rs
#guard [none, some false, some true].map (fun word => [none, some false, some true].map (powers word))
  = [[true, false, true], [false, false, true], [true, true, true]]

/-- What answers at the radio's address when the tuning comes: a program older than the word `judged`, or one that holds
that word against what its own switches do. -/
inductive Program where
  | older
  | knows (own : List Switch)

/-- Whether it takes a tuning that was judged on `said` and turns something on. The older one refuses the word itself. -/
def Program.takes (said : List Switch) : Program → Prop
  | .older => False
  | .knows own => said = own

/-- Whatever program answers by then: a switch that was let through as harmless powers no antenna there. -/
theorem what_was_judged_is_what_stands {said own : List Switch} {id : Nat} (harmless : asksKey said id = false)
    (taken : (Program.knows own).takes said) : asksKey own id = false := by
  cases taken; exact harmless
/-- And one too old to say is never trusted. -/
theorem an_older_program_takes_nothing (said : List Switch) : ¬ Program.older.takes said := id

/-! What is stored for a radio, which no gate sees when it starts. -/

/-- The switches a stored start may keep under a driver: those it has and that power no antenna (`unpower` of
native/server/front.rs, for an import and for a radio that is given another driver). -/
def kept (record : List Switch) (start : List Nat) : List Nat :=
  start.filter fun id => record.any (·.id = id) && !asksKey record id

/-- So no switch of the driver that runs then comes on by what was stored. -/
theorem nothing_stored_wakes (record : List Switch) (start : List Nat) :
    ∀ id ∈ kept record start, asksKey record id = false := by
  intro id h; simp only [kept, List.mem_filter, Bool.and_eq_true, Bool.not_eq_true'] at h; exact h.2.2
/-- And what this driver does not have is not kept for one that may. -/
theorem nothing_unknown_is_kept (record : List Switch) (start : List Nat) :
    ∀ id ∈ kept record start, record.any (·.id = id) = true := by
  intro id h; simp only [kept, List.mem_filter, Bool.and_eq_true] at h; exact h.2.1

/-- How a stored file's switch is read that sets something of the device: silent, it powers the antenna and is off. -/
def readStored (word : Option Bool) (on : Bool) : Bool × Bool :=
  match word with
  | some w => (w, on)
  | none => (true, false)
/-- "Not said" is never read as "no", nor as on. -/
theorem silence_is_no_no (on : Bool) : readStored none on = (powers none none, false) := rfl

/-! A setting that a radio describes itself, on its way to the radio. -/

/-- What is sent for a setting, and what it stands at. `null` is a word somebody may send, and where it is what the
setting stands at, nobody knows. -/
inductive Value where
  | off
  | on
  | at (n : Nat)
  | null
deriving DecidableEq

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

/-- Whether a described setting counts as powering the antenna. Only a plain `powers: false` clears it, and not where the
shipped record of that driver `knows` the name as a switch that powers the antenna. -/
def counts (word : Option Bool) (knows : Bool) : Bool := knows || word ≠ some false

/-- The program of one radio with the option `--antenna-power` or not, with a token to tune or not: the gate it stands
behind, or none, as it does not start. -/
def starts (option token : Bool) : Option Gate := if option && !token then none else some (.bridge option)

/-- So a bridge that lets a tuning power the antenna has a token. -/
theorem an_open_bridge_has_a_token {option token : Bool} {gate : Gate} (runs : starts option token = some gate)
    (h : gate.isOpen = true) : token = true := by
  cases option <;> cases token <;> simp [starts] at runs ⊢
  subst runs; simp [Gate.isOpen] at h

/-- What a radio says of a setting: nothing at all, or its word, which it may leave out; and what the shipped record knows. -/
abbrev Said := Option (Option Bool × Bool)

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

/-- Whether `v` is what the setting stands at, as far as anybody knows. -/
def same (stands v : Value) : Bool := stands ≠ .null && v = stands

/-- The guard of a setting. "Off" is a value like any other: of a setting that holds a voltage back it is the dangerous
one, and nobody can tell which it is. (A switch is another matter: its "off" is off.) -/
def judge (gate : Gate) (said : Said) (stands : Value) (sent : Sent) : Verdict :=
  if gate.isOpen || sent.all.isEmpty then .passes else
  match said with
  | none => .refused
  | some (word, knows) =>
    if !counts word knows then .passes
    else if sent.all.all (same stands) then .without else .refused

/-- Without the admin key, or the option at a bridge, no word of a tuning comes to a setting that the radio does not
describe, or that counts as powering the antenna: whatever is sent, "off" too. -/
theorem never_without_leave {gate : Gate} (closed : gate.isOpen = false) {said : Said}
    (h : ∀ word knows, said = some (word, knows) → counts word knows = true) (stands : Value) {sent : Sent}
    (some : sent.all.isEmpty = false) : judge gate said stands sent ≠ .passes := by
  match said with
  | none => simp [judge, closed, some]
  | .some (word, knows) =>
    simp only [judge, closed, some, h word knows rfl]
    simp only [Bool.or_self, Bool.false_eq_true, Bool.not_true, ite_false]
    split <;> simp

/-- What the radio does not describe is refused, whatever is sent: among `settings` any name, and by itself any that is no
word of the tuning's own and no short name, which no radio may describe (`allowed` below). -/
theorem undescribed_is_refused {gate : Gate} (closed : gate.isOpen = false) (stands : Value) {sent : Sent}
    (some : sent.all.isEmpty = false) : judge gate none stands sent = .refused := by simp [judge, closed, some]

/-- From the internet nobody does it, whatever their key: no way opens that gate. -/
theorem the_relay_is_never_open : Gate.relay.isOpen = false := rfl

/-- What is not said counts as said, -/
theorem silence_powers (gate : Gate) (knows : Bool) (stands : Value) (sent : Sent) :
    judge gate (some (none, knows)) stands sent = judge gate (some (some true, knows)) stands sent := by simp [judge, counts]
/-- and a running program does not talk away what the shipped record knows. -/
theorem the_shipped_record_wins (gate : Gate) (word : Option Bool) (stands : Value) (sent : Sent) :
    judge gate (some (word, true)) stands sent = judge gate (some (some true, false)) stands sent := by simp [judge, counts]

/-- What a described setting stands at may be sent along (a page sends all it shows): it is not refused, -/
theorem what_stands_goes_along (gate : Gate) (its : Option Bool × Bool) {stands : Value} (known : stands ≠ .null)
    {sent : Sent} (h : ∀ v ∈ sent.all, v = stands) : judge gate (some its) stands sent ≠ .refused := by
  have all : sent.all.all (same stands) = true := by
    simp only [List.all_eq_true]; intro v hv; simp [same, known, h v hv]
  simp only [judge, all, ite_true]
  split <;> (try split) <;> simp

/-- and what goes on without the setting asked for nothing new: every value sent was the one it stood at. -/
theorem nothing_new_is_dropped {gate : Gate} {said : Said} {stands : Value} {sent : Sent}
    (h : judge gate said stands sent = .without) : ∀ v ∈ sent.all, v = stands := by
  have all : sent.all.all (same stands) = true := by
    revert h; unfold judge
    split <;> try simp
    split <;> try simp
    all_goals (try split) <;> try simp
    all_goals (try split) <;> simp_all
  intro v hv
  have := List.all_eq_true.mp all v hv
  simp only [same, Bool.and_eq_true, decide_eq_true_eq] at this
  exact this.2

/-- So "off" is refused where such a setting is on: it may be what holds the voltage back. -/
theorem off_is_a_value {gate : Gate} (closed : gate.isOpen = false) {word : Option Bool} {knows : Bool}
    (h : counts word knows = true) : judge gate (some (word, knows)) .on ⟨none, some .off⟩ = .refused := by
  simp [judge, closed, h, Sent.all, same]

/-- One that plainly powers no antenna, and that no shipped record knows as one that does, is held up nowhere, -/
theorem harmless_passes (gate : Gate) (stands : Value) (sent : Sent) :
    judge gate (some (some false, false)) stands sent = .passes := by simp [judge, counts]
/-- and who has the key, or the option, sends what they like. -/
theorem with_leave (gate : Gate) (h : gate.isOpen = true) (said : Said) (stands : Value) (sent : Sent) :
    judge gate said stands sent = .passes := by simp [judge, h]

/-! A switch that powers the antenna. Its "off" is off, whoever says it and whatever else the tuning says. -/

/-- As a setting's, or the switch goes off and nothing else is heard of it. -/
inductive Turn where
  | passes
  | without
  | off
  | refused
deriving DecidableEq

/-- What a tuning says of a switch: by itself a word of the tuning's own (`rate`) is never one. -/
def Sent.heard (own : Bool) (s : Sent) : List Value := if own then s.among.toList else s.all

/-- The guard of a switch that powers the antenna, where `isOn` is known only of a radio that says so. -/
def judgeSwitch (gate : Gate) (own isOn : Bool) (sent : Sent) : Turn :=
  let said := sent.heard own
  if gate.isOpen || said.all (· = .off) then .passes
  else if said.any (· = .off) then .off
  else if isOn then .without else .refused

/-- "Off" always gets through a closed gate: the tuning goes on as it came and says nothing but "off", or as "off" alone. -/
theorem off_gets_through {gate : Gate} (closed : gate.isOpen = false) (own isOn : Bool) {sent : Sent}
    (h : .off ∈ sent.heard own) :
    (judgeSwitch gate own isOn sent = .passes ∧ ∀ v ∈ sent.heard own, v = .off) ∨ judgeSwitch gate own isOn sent = .off := by
  have any : (sent.heard own).any (· = .off) = true := List.any_eq_true.mpr ⟨_, h, by simp⟩
  cases all : (sent.heard own).all (· = .off)
  · right; simp only [judgeSwitch, closed, all, any]; rfl
  · left; exact ⟨by simp only [judgeSwitch, closed, all]; rfl, by simpa using all⟩

/-- Nothing but "off" passes a closed gate, -/
theorem no_on_passes {gate : Gate} (closed : gate.isOpen = false) {own isOn : Bool} {sent : Sent}
    (h : judgeSwitch gate own isOn sent = .passes) : ∀ v ∈ sent.heard own, v = .off := by
  cases all : (sent.heard own).all (· = .off)
  · simp only [judgeSwitch, closed, all] at h
    revert h; simp only [Bool.or_self, Bool.false_eq_true, ite_false]; split <;> (try split) <;> simp
  · simpa using all

/-- and what is dropped without a word is an "on" of a switch that is on, with no "off" beside it. -/
theorem only_what_stands_is_dropped {gate : Gate} {own isOn : Bool} {sent : Sent}
    (h : judgeSwitch gate own isOn sent = .without) : isOn = true ∧ .off ∉ sent.heard own := by
  unfold judgeSwitch at h
  simp only at h
  split at h <;> try simp at h
  split at h <;> try simp at h
  rename_i none
  constructor
  · cases isOn <;> simp_all
  · exact none

/-- Every closed gate answers alike: a server of many, the program of one radio, the way from the internet. -/
theorem closed_gates_are_alike {one other : Gate} (h : one.isOpen = false) (h' : other.isOpen = false) (own isOn : Bool)
    (sent : Sent) : judgeSwitch one own isOn sent = judgeSwitch other own isOn sent := by simp [judgeSwitch, h, h']

/-- A word of the tuning's own does not change what is heard of the switch: `rate: 2000000` beside `rate` going off. -/
theorem an_own_word_is_not_heard (gate : Gate) (isOn : Bool) (flat : Option Value) (among : Option Value) :
    judgeSwitch gate true isOn ⟨flat, among⟩ = judgeSwitch gate true isOn ⟨none, among⟩ := rfl

/-! When the radio that takes a tuning is not the one that was asked. -/

/-- What a radio makes of a name that a tuning says by itself. -/
inductive Meaning where
  | switch
  | setting
  | none

/-- What a name is to a tuning: a word of its own, a short name (`lna`), or anything else. -/
inductive Name where
  | own
  | short
  | other
deriving DecidableEq

/-- What a radio may say a name is: never that a word of the tuning, or a short name, is a setting (`Record::read`). -/
def allowed (n : Name) (m : Meaning) : Prop := n ≠ .other → m ≠ .setting

/-- Whether a value said by itself has to travel with what it was judged on (`rests`). -/
def travels (n : Name) (v : Value) : Bool :=
  match n with
  | .own => false
  | .short => !(match v with | .off => true | .at _ => true | _ => false)
  | .other => true

/-- So "off" that travels alone is no setting's at whatever radio takes it, -/
theorem off_alone_is_no_settings {n : Name} (h : travels n .off = false) {m : Meaning} (a : allowed n m) : m ≠ .setting :=
  a (by rintro rfl; simp [travels] at h)
/-- and "off" for a short name needs no word that an older program would refuse. -/
theorem a_short_off_travels_alone : travels .short .off = false := rfl

/-- What the page draws of a described setting: whether it says that it powers the antenna, or nothing at all for one
that counts as such and is no switch. -/
def drawn (word : Option Bool) (isSwitch : Bool) : Option Bool :=
  if counts word false && !isSwitch then none else some (counts word false)

/-- Whether an address, a tuning sent again after a question, and "back to the defaults" may carry a setting. -/
def carried (word : Option Bool) (knows : Bool) : Bool := !counts word knows

/-- What the page lets them carry is what every gate lets through. -/
theorem carried_passes {word : Option Bool} {knows : Bool} (h : carried word knows = true)
    (gate : Gate) (stands : Value) (sent : Sent) : judge gate (some (word, knows)) stands sent = .passes := by
  simp only [carried, Bool.not_eq_true'] at h
  simp [judge, h]

-- held to by the page (test/gains.test.mjs)
#guard carried none false = false
#guard carried (some true) false = false
#guard carried (some false) false = true
#guard carried none true = false
#guard carried (some true) true = false
#guard carried (some false) true = false

end Waveglass.Drivers
