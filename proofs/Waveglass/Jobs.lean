/-! A radio's job: `At::after`, `powers` and `guard` of native/server/jobs.rs, `strongest`, `cell`
and `row` of native/server/jobs/watch.rs, and the table and `leaves` of native/server/runner.rs. What a job
keeps is in Readings.lean. -/
namespace Waveglass.Jobs

inductive At | off | due | stranded | waiting | tuning | running | paused | elsewhere | deaf | refused
  deriving DecidableEq

inductive Event | save | start | stop | up | down | lose | free | own | other | late | broke | refuse | again | take | give
  deriving DecidableEq

def At.name : At → String
  | .off => "Off" | .due => "Due" | .stranded => "Stranded" | .waiting => "Waiting" | .tuning => "Tuning"
  | .running => "Running" | .paused => "Paused" | .elsewhere => "Elsewhere" | .deaf => "Deaf" | .refused => "Refused"

def Event.name : Event → String
  | .save => "Save" | .start => "Start" | .stop => "Stop" | .up => "Up" | .down => "Down" | .lose => "Lose"
  | .free => "Free" | .own => "Own" | .other => "Other" | .late => "Late" | .broke => "Break"
  | .refuse => "Refuse" | .again => "Again" | .take => "Take" | .give => "Give"

def At.word : At → String
  | .off => "off" | .due | .waiting | .tuning => "starting" | .running => "running"
  | .paused => "paused" | .elsewhere => "elsewhere" | .stranded | .deaf | .refused => "failed"

def At.reads : At → Bool
  | .tuning | .running | .deaf => true
  | _ => false

def after : At → Event → At
  | _, .stop => .off
  | _, .start => .due
  | _, .save => .waiting
  | .off, _ => .off
  | .paused, .down | .paused, .lose => .paused
  | _, .down => .due
  | _, .lose => .stranded
  | .due, .up | .stranded, .up | .waiting, .free => .tuning
  | .tuning, .own | .deaf, .own => .running
  | .tuning, .late | .running, .other | .deaf, .other => .elsewhere
  | .tuning, .broke | .running, .broke => .deaf
  | .tuning, .refuse | .running, .refuse => .refused
  | .tuning, .again | .paused, .give => .due
  | .refused, .take => .refused
  | _, .take => .paused
  | s, _ => s

/-- A job tunes its radio exactly when it comes to `tuning`. -/
def tunes (s : At) (e : Event) : Bool := after s e = .tuning && s ≠ .tuning

/-- What only the operator says. -/
def asked : Event → Bool
  | .save | .start => true
  | _ => false

/-- A process that ends or is another one has forgotten its tuning. -/
def restarted : Event → Bool
  | .down | .lose => true
  | _ => false

theorem stopped_lets_go (s : At) : (after s .stop).reads = false := by cases s <;> rfl

/-- A stopped job never keeps the device, whatever happens, until somebody asks for it again. -/
theorem stopped_never_reads (events : List Event) (h : ∀ e ∈ events, asked e = false) :
    events.foldl after .off = .off ∧ (events.foldl after .off).reads = false := by
  suffices events.foldl after .off = .off by rw [this]; exact ⟨rfl, rfl⟩
  induction events with
  | nil => rfl
  | cons e rest ih =>
    have he := h e (by simp)
    have : after .off e = .off := by cases e <;> simp_all [asked, after]
    rw [List.foldl_cons, this]
    exact ih fun x hx => h x (by simp [hx])

/-- What ends a take-over: it is given back, by whoever took it or by the server's clock, or the operator speaks. -/
def frees : Event → Bool
  | .give | .save | .start | .stop => true
  | _ => false

/-- A radio that somebody took over stays theirs whatever else happens, its process starting again included, and
its job neither reads nor tunes it. -/
theorem paused_stays (events : List Event) (h : ∀ e ∈ events, frees e = false) :
    events.foldl after .paused = .paused ∧ (events.foldl after .paused).reads = false := by
  suffices events.foldl after .paused = .paused by rw [this]; exact ⟨rfl, rfl⟩
  induction events with
  | nil => rfl
  | cons e rest ih =>
    have he := h e (by simp)
    have : after .paused e = .paused := by cases e <;> simp_all [frees, after]
    rw [List.foldl_cons, this]
    exact ih fun x hx => h x (by simp [hx])

theorem paused_never_tunes (e : Event) : tunes .paused e = false := by cases e <;> rfl

/-- It is resumed once: given back it is due, and to give it back again changes nothing. -/
theorem given_back_once : after .paused .give = .due ∧ ∀ s, s ≠ .paused → s ≠ .off → after s .give = s := by
  refine ⟨rfl, ?_⟩
  intro s h _
  cases s <;> simp_all [after]

/-- Whoever works on a radio can be asked to let it go: from every place where a job reads it. -/
theorem taken_from_every_reader (s : At) (h : s.reads = true) : after s .take = .paused := by
  cases s <;> simp_all [after, At.reads]

/-- Whether a radio goes back to its job: tuned `tuned` ago, read by nobody for `quiet`. -/
def returns (tuned : Nat) (quiet : Option Nat) (gone hold : Nat) : Bool :=
  decide (hold ≤ tuned) || match quiet with
    | some q => decide (gone ≤ min q tuned)
    | none => false

/-- No take-over lasts longer than the bound, whoever still reads. -/
theorem never_held_longer (tuned gone hold : Nat) (quiet : Option Nat) (h : hold ≤ tuned) :
    returns tuned quiet gone hold = true := by simp [returns, h]

/-- Nobody loses the radio while they read it, before the bound. -/
theorem kept_while_read (tuned gone hold : Nat) (h : tuned < hold) : returns tuned none gone hold = false := by
  simp [returns]; omega

/-- Nor just after they tuned it, read or not. -/
theorem kept_after_tuning (tuned gone hold : Nat) (quiet : Option Nat) (h : tuned < hold) (g : tuned < gone) :
    returns tuned quiet gone hold = false := by
  cases quiet <;> simp [returns] <;> omega

/-- Whether a tuning takes the radio off a band: only its centre and its rate can. -/
def moves (freq rate : Option Int) (band : Option (Int × Int)) : Bool :=
  let goes := fun (asked at_ : Option Int) => asked.isSome && (at_.isNone || asked != at_)
  goes freq (band.map (·.1)) || goes rate (band.map (·.2))

/-- What passes without a take-over leaves the job its band. -/
theorem passed_leaves_the_band (freq rate : Option Int) (f r : Int) (h : moves freq rate (some (f, r)) = false) :
    (freq.getD f, rate.getD r) = (f, r) := by
  cases freq <;> cases rate <;> simp_all [moves]

/-- The same for a job that goes from band to band: there a channel is wanted for longer than the job stays. -/
def takes (freq rate listen : Option Int) (band : Option (Int × Int)) (wanders : Bool) : Bool :=
  moves freq rate band || (wanders && listen.getD 0 != 0)

/-- What passes without a take-over names no channel of a band that the job is about to leave. -/
theorem passed_wants_no_channel (freq rate listen : Option Int) (band : Option (Int × Int))
    (h : takes freq rate listen band true = false) : listen.getD 0 = 0 := by
  simp_all [takes]

/-- Whether a tuning takes the radio off the station of a job that listens: it names another channel or another
receiver. -/
def leaves (listen receiver : Option Int) (station : Int × Int) : Bool :=
  (listen.isSome && listen != some station.1) || (receiver.isSome && receiver != some station.2)

/-- What passes beside a job that listens leaves its channel and its receiver as they are, so whoever comes hears the
station of the job. -/
theorem passed_leaves_the_station (listen receiver : Option Int) (l r : Int)
    (h : leaves listen receiver (l, r) = false) : (listen.getD l, receiver.getD r) = (l, r) := by
  cases listen <;> cases receiver <;> simp_all [leaves]

/-- And so does any number of them, one after another. -/
theorem station_stays (sent : List (Option Int × Option Int)) (station : Int × Int) :
    sent.foldl (fun now u => if leaves u.1 u.2 station then now else (u.1.getD now.1, u.2.getD now.2)) station = station := by
  induction sent with
  | nil => rfl
  | cons u rest ih =>
    rw [List.foldl_cons]
    split
    · exact ih
    · rename_i h
      rw [passed_leaves_the_station u.1 u.2 station.1 station.2 (by simpa using h)]
      exact ih

/-- One setting of the receiver a job begins with: what the job says of it, or that receiver's own default. Only for a
receiver the job does not name (`named` is false) does what the radio is saved with count between the two. -/
def setting (named : Bool) (job saved : Option Int) (own : Int) : Int :=
  job.getD (if named then own else saved.getD own)

/-- However the radio is saved, a job that names its receiver begins with the same settings. -/
theorem a_named_receiver_is_its_own (job saved other : Option Int) (own : Int) :
    setting true job saved own = setting true job other own := rfl

/-- And what it does not say is that receiver's default. -/
theorem unsaid_is_the_default (saved : Option Int) (own : Int) : setting true none saved own = own := rfl

/-- What the job says counts, whatever else there is. -/
theorem the_jobs_word_counts (named : Bool) (said own : Int) (saved : Option Int) :
    setting named (some said) saved own = said := rfl

/-- A job whose radio was tuned elsewhere stays there and never tunes by itself: only somebody who asks for it,
a process that starts anew, or who took the radio over and gave it back, brings it back. -/
theorem elsewhere_stays (events : List Event)
    (h : ∀ e ∈ events, asked e = false ∧ restarted e = false ∧ e ≠ .stop ∧ e ≠ .take) :
    events.foldl after .elsewhere = .elsewhere := by
  induction events with
  | nil => rfl
  | cons e rest ih =>
    have he := h e (by simp)
    have : after .elsewhere e = .elsewhere := by cases e <;> simp_all [asked, restarted, after]
    rw [List.foldl_cons, this]
    exact ih fun x hx => h x (by simp [hx])

/-- No single event makes a job tune from there: asked for or restarted, it is first due or waiting. -/
theorem elsewhere_never_tunes (e : Event) : tunes .elsewhere e = false := by cases e <;> rfl

/-- One that was saved beside a reader tunes when nobody reads, and at nothing else that happens meanwhile. -/
theorem waits_for_readers (e : Event) (h : tunes .waiting e = true) : e = .free := by
  cases e <;> simp_all [tunes, after]

/-- A job is started only from where it waits for its turn: never while it runs, stopped, elsewhere or refused. -/
theorem tunes_only_when_due (s : At) (e : Event) (h : tunes s e = true) :
    s = .due ∨ s = .stranded ∨ s = .waiting := by
  cases s <;> cases e <;> simp_all [tunes, after]

/-- Whether a job goes on to another band after a frame of its own: only while it runs and nobody listens. -/
def steps (s : At) (quiet wants : Bool) : Bool := s = .running && quiet && wants

/-- What the runner sends to the radio: it starts the job, or goes on to the next middle its kind names. `allowed`
stands for the answer of `guard`; that the runner asks it before each of the two is shown by its tests, not here. -/
def sends (allowed : Bool) (s : At) (e : Event) (quiet wants : Bool) : Bool :=
  allowed && (tunes s e || (e = .own && steps (after s e) quiet wants))

/-- Nothing is sent that `guard` did not allow, and only at a start or for a step the job asked for, which no listener
hears. -/
theorem sends_only (allowed : Bool) (s : At) (e : Event) (quiet wants : Bool)
    (h : sends allowed s e quiet wants = true) :
    allowed = true ∧ ((s = .due ∨ s = .stranded ∨ s = .waiting) ∨ (s.reads = true ∧ e = .own ∧ quiet = true ∧ wants = true)) := by
  simp only [sends, steps, Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq] at h
  obtain ⟨ok, start | ⟨own, ⟨run, still⟩, go⟩⟩ := h
  · exact ⟨ok, Or.inl (tunes_only_when_due s e start)⟩
  · subst own
    exact ⟨ok, Or.inr ⟨by cases s <;> simp_all [after, At.reads], rfl, still, go⟩⟩

/-- A radio that is somebody else's, taken over or not, gets nothing from the job, whatever happens there. -/
theorem others_get_nothing (allowed : Bool) (s : At) (h : s = .elsewhere ∨ s = .paused) (e : Event) (quiet wants : Bool) :
    sends allowed s e quiet wants = false := by
  rcases h with rfl | rfl <;> cases allowed <;> cases e <;> simp [sends, steps, tunes, after]

/-- The jobs at work, by their radio. -/
def put (table : List (Nat × α)) (radio : Nat) (job : Option α) : List (Nat × α) :=
  let rest := table.filter (·.1 ≠ radio)
  match job with
  | some j => (radio, j) :: rest
  | none => rest

def jobsOf (table : List (Nat × α)) (radio : Nat) : Nat := (table.filter (·.1 = radio)).length

theorem put_one (table : List (Nat × α)) (r : Nat) (job : Option α) (x : Nat)
    (h : jobsOf table x ≤ 1) : jobsOf (put table r job) x ≤ 1 := by
  have none_left : ((table.filter (·.1 ≠ r)).filter (·.1 = r)) = [] := by
    simp [List.filter_filter]
  have fewer : ((table.filter (·.1 ≠ r)).filter (·.1 = x)).length ≤ 1 := by
    refine Nat.le_trans ?_ h
    exact (List.Sublist.filter _ List.filter_sublist).length_le
  cases job with
  | none => exact fewer
  | some j =>
    by_cases hx : r = x
    · subst hx
      simp only [jobsOf, put, List.filter_cons, decide_true, ite_true, List.length_cons, none_left, List.length_nil]
      omega
    · simp only [jobsOf, put, List.filter_cons, hx, decide_false]
      exact fewer

/-- However often jobs are saved, changed and removed, a radio has at most one. -/
theorem at_most_one (changes : List (Nat × Option α)) (table : List (Nat × α)) (x : Nat)
    (h : jobsOf table x ≤ 1) : jobsOf (changes.foldl (fun t c => put t c.1 c.2) table) x ≤ 1 := by
  induction changes generalizing table with
  | nil => exact h
  | cons c rest ih => exact ih _ (put_one table c.1 c.2 x h)

/-- What a tuning says of a switch: nothing, a plain off, on, or anything else. -/
inductive Said | unsaid | off | on | odd
  deriving DecidableEq

def Said.name : Said → String
  | .unsaid => "unsaid" | .off => "off" | .on => "on" | .odd => "odd"

/-- A switch of the driver's record: whether it powers the antenna, and what the job says of it. -/
structure Switch where
  marked : Bool
  said : Said

def powers (all : List Switch) : Bool :=
  all.any fun s => s.marked && (s.said == .on || s.said == .odd)

/-- A switch after a tuning; what the radio makes of anything odd is taken as the worst. -/
def set (was : Bool) : Said → Bool
  | .unsaid => was
  | .off => false
  | .on | .odd => true

/-- What a job does to the switches: nothing at all when the guard refuses it. -/
def run (all : List (Switch × Bool)) : List (Switch × Bool) :=
  if powers (all.map (·.1)) then all else all.map fun (s, was) => (s, set was s.said)

/-- Through a job, no switch that powers the antenna is ever on that was not on before it. -/
theorem never_powers (all : List (Switch × Bool)) (h : ∀ p ∈ all, p.1.marked = true → p.2 = false) :
    ∀ p ∈ run all, p.1.marked = true → p.2 = false := by
  unfold run
  split
  · exact h
  · rename_i free
    intro p hp marked
    simp only [List.mem_map] at hp
    obtain ⟨⟨s, was⟩, hs, rfl⟩ := hp
    have quiet : (s.said == .on || s.said == .odd) = false := by
      have := free
      simp only [powers, List.any_map, List.any_eq_true, not_exists, not_and, Function.comp] at this
      have := this (s, was) hs
      simp_all
    have before := h (s, was) hs marked
    cases hsaid : s.said <;> simp_all [set]

/-- How a job begins: from what the radio starts with, every switch that powers the antenna off, and then the job's
own word. What stood before is no part of it. -/
def begins (all : List (Switch × Bool)) : List (Switch × Bool) :=
  run (all.map fun (s, was) => (s, was && !s.marked))

/-- Whatever was on before a job, and whoever turned it on, no switch that powers the antenna is on when it begins. -/
theorem begins_unpowered (all : List (Switch × Bool)) : ∀ p ∈ begins all, p.1.marked = true → p.2 = false := by
  apply never_powers
  intro p hp marked
  simp only [List.mem_map] at hp
  obtain ⟨⟨s, was⟩, _, rfl⟩ := hp
  simp_all

/-- A tuning somebody sends beside a job at work, by what it says of each switch: one that powers the antenna is not
let through (`Runner::tuned`), and any other changes what it says. -/
def beside (says : Switch → Said) (all : List (Switch × Bool)) : List (Switch × Bool) :=
  run (all.map fun (s, was) => ({ s with said := says s }, was))

/-- While a job works no switch that powers the antenna comes on, whatever anybody sends and however often. -/
theorem works_unpowered (sent : List (Switch → Said)) (all : List (Switch × Bool)) :
    ∀ p ∈ sent.foldl (fun now says => beside says now) (begins all), p.1.marked = true → p.2 = false := by
  suffices ∀ now : List (Switch × Bool), (∀ p ∈ now, p.1.marked = true → p.2 = false) →
      ∀ p ∈ sent.foldl (fun now says => beside says now) now, p.1.marked = true → p.2 = false from
    this _ (begins_unpowered all)
  induction sent with
  | nil => exact fun _ h => h
  | cons says rest ih =>
    intro now h
    refine ih _ (never_powers _ ?_)
    intro p hp marked
    simp only [List.mem_map] at hp
    obtain ⟨⟨s, was⟩, hs, rfl⟩ := hp
    exact h (s, was) hs marked

/-- The strongest of the levels: the first of the highest. -/
def strongest : List Int → Option Int
  | [] => none
  | x :: rest => some (rest.foldl (fun best y => if y > best then y else best) x)

theorem fold_highest (rest : List Int) (x : Int) :
    let top := rest.foldl (fun best y => if y > best then y else best) x
    x ≤ top ∧ (∀ y ∈ rest, y ≤ top) ∧ (top = x ∨ top ∈ rest) := by
  induction rest generalizing x with
  | nil => simp
  | cons z rest ih =>
    have step := ih (if z > x then z else x)
    simp only [List.foldl_cons]
    generalize rest.foldl (fun best y => if y > best then y else best) (if z > x then z else x) = top at step ⊢
    obtain ⟨a, b, c⟩ := step
    have both : x ≤ top ∧ z ≤ top := by split at a <;> omega
    refine ⟨both.1, ?_, ?_⟩
    · intro y hy
      rcases List.mem_cons.mp hy with rfl | hy
      · exact both.2
      · exact b y hy
    · rcases c with c | c
      · rw [c]; split <;> simp
      · exact Or.inr (List.mem_cons_of_mem _ c)

/-- It is one of them, and none is higher. -/
theorem strongest_highest (all : List Int) (top : Int) (h : strongest all = some top) :
    top ∈ all ∧ ∀ y ∈ all, y ≤ top := by
  cases all with
  | nil => simp [strongest] at h
  | cons x rest =>
    simp only [strongest, Option.some.injEq] at h
    have := fold_highest rest x
    simp only [h] at this
    obtain ⟨a, b, c⟩ := this
    refine ⟨?_, ?_⟩
    · rcases c with c | c
      · simp [c]
      · exact List.mem_cons_of_mem _ c
    · intro y hy
      rcases List.mem_cons.mp hy with rfl | hy
      · exact a
      · exact b y hy

/-- Which of at most `most` values a bin of `n` falls in: a function, so in exactly one. -/
def cell (n most i : Nat) : Nat := i * min n most / n

theorem cell_lt (n most i : Nat) (h : i < n) (hm : 0 < most) : cell n most i < min n most := by
  unfold cell
  have hk : 0 < min n most := by omega
  rw [Nat.div_lt_iff_lt_mul (by omega), Nat.mul_comm (min n most) n]
  exact Nat.mul_lt_mul_of_pos_right h hk

/-- The values follow the band: a later bin is never in an earlier value. -/
theorem cell_ordered (n most i j : Nat) (h : i ≤ j) : cell n most i ≤ cell n most j :=
  Nat.div_le_div_right (Nat.mul_le_mul_right _ h)

/-- No value is without a bin. -/
theorem cell_used (n most c : Nat) (h : c < min n most) : ∃ i, i < n ∧ cell n most i = c := by
  unfold cell
  generalize hk : min n most = k at h ⊢
  have hkn : k ≤ n := by omega
  have hpos : 0 < k := by omega
  refine ⟨(c * n + (k - 1)) / k, ?_, ?_⟩
  · rw [Nat.div_lt_iff_lt_mul hpos]
    have : (c + 1) * n ≤ k * n := Nat.mul_le_mul_right n h
    rw [Nat.succ_mul, Nat.mul_comm k n] at this
    omega
  · have low := Nat.div_add_mod (c * n + (k - 1)) k
    have less := Nat.mod_lt (c * n + (k - 1)) hpos
    generalize (c * n + (k - 1)) / k = i at low ⊢
    generalize (c * n + (k - 1)) % k = r at low less
    rw [Nat.mul_comm i k]
    apply Nat.div_eq_of_lt_le
    · omega
    · rw [Nat.succ_mul]; omega

/-- The levels of the bins of one value. -/
def binsOf (db : List Int) (most c : Nat) : List Int :=
  (db.zipIdx.filter fun p => cell db.length most p.2 = c).map (·.1)

/-- A frame as a coarse row: of each value's bins, the strongest. -/
def row (db : List Int) (most : Nat) : List (Option Int) :=
  (List.range (min db.length most)).map fun c => strongest (binsOf db most c)

theorem row_length (db : List Int) (most : Nat) : (row db most).length = min db.length most := by
  simp [row]

/-- No signal is averaged away: each bin's value is at least as strong as the bin. -/
theorem row_covers (db : List Int) (most i : Nat) (hm : 0 < most) (hi : i < db.length) :
    ∃ v, some v ∈ row db most ∧ db[i] ≤ v ∧ v ∈ db := by
  have here : db[i] ∈ binsOf db most (cell db.length most i) := by
    simp only [binsOf, List.mem_map, List.mem_filter]
    exact ⟨(db[i], i), ⟨List.mem_zipIdx_iff_getElem?.mpr (by simp [hi]), by simp⟩, rfl⟩
  cases found : strongest (binsOf db most (cell db.length most i)) with
  | none =>
    cases empty : binsOf db most (cell db.length most i) with
    | nil => rw [empty] at here; simp at here
    | cons x rest => rw [empty] at found; simp [strongest] at found
  | some v =>
    have top := strongest_highest _ _ found
    refine ⟨v, ?_, top.2 _ here, ?_⟩
    · simp only [row, List.mem_map, List.mem_range]
      exact ⟨_, cell_lt _ _ _ hi hm, found⟩
    · have := top.1
      simp only [binsOf, List.mem_map, List.mem_filter] at this
      obtain ⟨p, ⟨hp, _⟩, rfl⟩ := this
      exact List.mem_of_getElem? (List.mem_zipIdx_iff_getElem?.mp hp)

/-- The strongest of the frame is in the row. -/
theorem row_has_strongest (db : List Int) (most : Nat) (top : Int) (hm : 0 < most) (h : strongest db = some top) :
    some top ∈ row db most := by
  obtain ⟨isin, highest⟩ := strongest_highest db top h
  obtain ⟨i, hi, rfl⟩ := List.mem_iff_getElem.mp isin
  obtain ⟨v, inrow, above, ofdb⟩ := row_covers db most i hm hi
  have := highest v ofdb
  rwa [show db[i] = v by omega]

/-- When a state began, after a job came to a place at `now`: `since` moves only when the word does. -/
def since (was next : At) (began now : Nat) : Nat := if was.word = next.word then began else now

theorem since_stays (was next : At) (began now : Nat) (h : was.word = next.word) : since was next began now = began := by
  simp [since, h]

theorem since_moves (was next : At) (began now : Nat) (h : was.word ≠ next.word) : since was next began now = now := by
  simp [since, h]

end Waveglass.Jobs
