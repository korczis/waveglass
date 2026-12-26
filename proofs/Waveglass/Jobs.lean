/-! A radio's job: `At::after`, `powers` and `guard` of native/server/jobs.rs, `strongest` of
native/server/jobs/watch.rs, and the table of native/server/runner.rs. -/
namespace Waveglass.Jobs

inductive At | off | due | stranded | waiting | tuning | running | elsewhere | deaf | refused
  deriving DecidableEq

inductive Event | save | start | stop | up | down | lose | free | own | other | late | broke | refuse | again
  deriving DecidableEq

def At.name : At → String
  | .off => "Off" | .due => "Due" | .stranded => "Stranded" | .waiting => "Waiting" | .tuning => "Tuning"
  | .running => "Running" | .elsewhere => "Elsewhere" | .deaf => "Deaf" | .refused => "Refused"

def Event.name : Event → String
  | .save => "Save" | .start => "Start" | .stop => "Stop" | .up => "Up" | .down => "Down" | .lose => "Lose"
  | .free => "Free" | .own => "Own" | .other => "Other" | .late => "Late" | .broke => "Break"
  | .refuse => "Refuse" | .again => "Again"

def At.word : At → String
  | .off => "off" | .due | .waiting | .tuning => "starting" | .running => "running"
  | .elsewhere => "elsewhere" | .stranded | .deaf | .refused => "failed"

def At.reads : At → Bool
  | .tuning | .running | .deaf => true
  | _ => false

def after : At → Event → At
  | _, .stop => .off
  | _, .start => .due
  | _, .save => .waiting
  | .off, _ => .off
  | _, .down => .due
  | _, .lose => .stranded
  | .due, .up | .stranded, .up | .waiting, .free => .tuning
  | .tuning, .own | .deaf, .own => .running
  | .tuning, .late | .running, .other | .deaf, .other => .elsewhere
  | .tuning, .broke | .running, .broke => .deaf
  | .tuning, .refuse => .refused
  | .tuning, .again => .due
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

/-- A job whose radio was tuned elsewhere stays there and never tunes by itself: only somebody who asks for it,
or a process that starts anew, takes it back. -/
theorem elsewhere_stays (events : List Event)
    (h : ∀ e ∈ events, asked e = false ∧ restarted e = false ∧ e ≠ .stop) :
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

/-- A job tunes only from where it waits for its turn: never while it runs, stopped, elsewhere or refused. -/
theorem tunes_only_when_due (s : At) (e : Event) (h : tunes s e = true) :
    s = .due ∨ s = .stranded ∨ s = .waiting := by
  cases s <;> cases e <;> simp_all [tunes, after]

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

end Waveglass.Jobs
