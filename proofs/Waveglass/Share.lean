/-! Who presses a button of a device that is shared: `desk` of src/gear/room.js, on the owner's side. The owner chooses
between two ways, and may stop all presses. Where each press is confirmed, what a guest sends is a wish, and the owner's
word about that one wish presses that one button once (`Host`). Where a press goes to the device at once, it waits in
one line for all guests (`Page`): each is pressed once at most, in the order its guest pressed, and none after one that
was not. -/
namespace Waveglass.Share

/-- A wish that stands: whose it is, which button of which device, until when it is good, the pictures its owner has
looked at with it (at first the one it was made over), and those shown with it, if it stood before the owner yet. -/
structure Wish where
  id : Nat
  guest : Nat
  device : Nat
  key : Nat
  till : Nat
  seen : List Nat
  met : Option (List Nat)

/-- What the owner's page keeps: the wishes, how many there were, and the picture each device shows now. -/
structure Host where
  wishes : List Wish
  count : Nat
  picture : Nat → Nat

/-- What can happen. `wish` and `picture` come from others, the rest from the owner's own hand or clock. -/
inductive Event
  | wish (guest device key till over : Nat)
  | picture (device p : Nat)
  | shown (id : Nat)
  | looked (id : Nat)
  | confirm (id now : Nat)
  | drop (id : Nat)
  | revoke

/-- Whether a wish may be confirmed. -/
def may (w : Wish) (now picture : Nat) : Bool :=
  w.met.isSome && decide (now < w.till) && w.seen.contains picture

def showIt (id p : Nat) (w : Wish) : Wish :=
  if w.id = id ∧ w.met = none then { w with met := some [p] } else w
def meet (d p : Nat) (w : Wish) : Wish :=
  if w.device = d then { w with met := w.met.map (p :: ·) } else w
def look (id : Nat) (w : Wish) : Wish :=
  if w.id = id then { w with seen := w.seen ++ w.met.getD [] } else w

/-- A button that was pressed: for whom, on what, which, and by which wish. -/
abbrev Press := Nat × Nat × Nat × Nat

/-- The next state, and the button that was pressed. -/
def step (h : Host) : Event → Host × Option Press
  | .wish g d k t o =>
    if h.wishes.any (·.guest == g) then (h, none)
    else ({ h with wishes := h.wishes ++ [⟨h.count + 1, g, d, k, t, [o], none⟩], count := h.count + 1 }, none)
  | .picture d p => ({ h with wishes := h.wishes.map (meet d p), picture := fun x => if x = d then p else h.picture x }, none)
  | .shown i => ({ h with wishes := h.wishes.map fun w => showIt i (h.picture w.device) w }, none)
  | .looked i => ({ h with wishes := h.wishes.map (look i) }, none)
  | .confirm i now =>
    match h.wishes.find? (·.id == i) with
    | none => (h, none)
    | some w =>
      if may w now (h.picture w.device) then
        ({ h with wishes := h.wishes.filter (·.id != i) }, some (w.guest, w.device, w.key, i))
      else (h, none)
  | .drop i => ({ h with wishes := h.wishes.filter (·.id != i) }, none)
  | .revoke => ({ h with wishes := [] }, none)

/-- All that is pressed in a run of events, one after another. -/
def pressed (h : Host) : List Event → List Press
  | [] => []
  | e :: es => (step h e).2.toList ++ pressed (step h e).1 es

/-- Every button that is pressed is the owner's word about one wish that stood: the guest, the device and the button are
that wish's own, it had stood before the owner, was not old, and the device showed a picture looked at with it. -/
theorem pressed_was_confirmed {h : Host} {e : Event} {g d k i : Nat} (p : (step h e).2 = some (g, d, k, i)) :
    ∃ now w, e = .confirm i now ∧ w ∈ h.wishes ∧ w.id = i ∧ w.guest = g ∧ w.device = d ∧ w.key = k ∧
      w.met.isSome ∧ now < w.till ∧ h.picture d ∈ w.seen := by
  cases e with
  | wish => simp only [step] at p; split at p <;> simp at p
  | picture => simp [step] at p
  | shown => simp [step] at p
  | looked => simp [step] at p
  | drop => simp [step] at p
  | revoke => simp [step] at p
  | confirm j now =>
    simp only [step] at p
    split at p
    · simp at p
    · rename_i w f
      split at p
      · rename_i m
        simp only [Option.some.injEq, Prod.mk.injEq] at p
        obtain ⟨rfl, rfl, rfl, rfl⟩ := p
        have hid : w.id = j := by simpa using List.find?_some f
        simp only [may, Bool.and_eq_true, decide_eq_true_eq, List.contains_iff_mem] at m
        exact ⟨now, w, rfl, List.mem_of_find?_eq_some f, hid, rfl, rfl, rfl, m.1.1, m.1.2, m.2⟩
      · simp at p

/-- The owner's word. -/
def Event.isConfirm : Event → Bool
  | .confirm _ _ => true
  | _ => false

/-- **Nothing a guest sends reaches the device by itself**: whatever comes, in any order and number, no button is pressed
in a run in which the owner confirms nothing. -/
theorem nothing_by_itself (es : List Event) (h : Host) (no : ∀ e ∈ es, e.isConfirm = false) : pressed h es = [] := by
  induction es generalizing h with
  | nil => rfl
  | cons e es ih =>
    have first : (step h e).2 = none := by
      cases o : (step h e).2 with
      | none => rfl
      | some q =>
        obtain ⟨g, d, k, i⟩ := q
        obtain ⟨now, _, rfl, _⟩ := pressed_was_confirmed o
        simp [Event.isConfirm] at no
    simp only [pressed, first, Option.toList_none, List.nil_append]
    exact ih _ fun x m => no x (List.mem_cons_of_mem _ m)

/-- No more buttons are pressed than the owner has confirmed wishes: no word is good for two. -/
theorem one_word_one_press (es : List Event) (h : Host) : (pressed h es).length ≤ es.countP Event.isConfirm := by
  induction es generalizing h with
  | nil => simp [pressed]
  | cons e es ih =>
    simp only [pressed, List.length_append, List.countP_cons]
    have rest := ih (step h e).1
    cases o : (step h e).2 with
    | none => simp only [Option.toList_none, List.length_nil]; omega
    | some q =>
      obtain ⟨g, d, k, i⟩ := q
      obtain ⟨now, _, rfl, _⟩ := pressed_was_confirmed o
      simp only [Option.toList_some, List.length_singleton, Event.isConfirm, ite_true]; omega

/-- A word about a wish that does not stand presses nothing. -/
theorem no_wish_no_press {h : Host} {i now : Nat} (none_ : h.wishes.find? (·.id == i) = none) :
    (step h (.confirm i now)).2 = none := by simp [step, none_]

/-- A wish that was confirmed is gone: the same word again presses nothing. -/
theorem confirmed_once {h : Host} {i now later : Nat} {q : Press} (p : (step h (.confirm i now)).2 = some q) :
    (step (step h (.confirm i now)).1 (.confirm i later)).2 = none := by
  cases f : h.wishes.find? (·.id == i) with
  | none => simp [step, f] at p
  | some w =>
    by_cases m : may w now (h.picture w.device) = true
    · have gone : (h.wishes.filter (·.id != i)).find? (·.id == i) = none := by
        simp [List.find?_eq_none]
      have after : (step h (.confirm i now)).1.wishes = h.wishes.filter (·.id != i) := by simp [step, f, m]
      exact no_wish_no_press (by rw [after]; exact gone)
    · simp [step, f, m] at p

/-- A new wish leaves those that stand as they are, so none takes the place of the one under the owner's finger. -/
theorem a_wish_displaces_none (h : Host) (g d k t o : Nat) (w : Wish) (m : w ∈ h.wishes) :
    w ∈ (step h (.wish g d k t o)).1.wishes := by
  simp only [step]; split
  · exact m
  · exact List.mem_append_left _ m

/-- A guest whose wish stands gets no second one: a hundred presses sent are one question. -/
theorem one_wish_a_guest (h : Host) (g d k t o : Nat) (w : Wish) (m : w ∈ h.wishes) (its : w.guest = g) :
    (step h (.wish g d k t o)).1 = h := by
  have any : h.wishes.any (·.guest == g) = true := List.any_eq_true.mpr ⟨w, m, by simp [its]⟩
  simp [step, any]

/-- A picture the owner has not looked at holds a wish back, until they have. -/
theorem changed_is_not_confirmed (w : Wish) (now p : Nat) (new : p ∉ w.seen) : may w now p = false := by
  simp [may, new]

/-- A picture that comes adds nothing to what the owner has looked at; only their own word does. -/
theorem a_picture_is_not_a_look (d p : Nat) (w : Wish) : (meet d p w).seen = w.seen := by
  simp only [meet]; split <;> rfl

/-- What the owner says to have looked at was shown with that very wish. -/
theorem looked_at_was_shown (i p : Nat) (w : Wish) (m : p ∈ (look i w).seen) : p ∈ w.seen ∨ p ∈ w.met.getD [] := by
  simp only [look] at m; split at m
  · exact List.mem_append.mp m
  · exact Or.inl m

/-- A wish that is old is not confirmed, whatever the picture. -/
theorem old_is_not_confirmed (w : Wish) (now p : Nat) (old : w.till ≤ now) : may w now p = false := by
  have : ¬ now < w.till := by omega
  simp [may, this]

/-- Once the link is revoked no word about an earlier wish finds one. -/
theorem nothing_after_revoke (h : Host) (i now : Nat) : (step (step h .revoke).1 (.confirm i now)).2 = none := by
  simp [step]

/-! Presses that go to the device at once, beside the wishes. -/

/-- What the owner chose. -/
inductive Mode
  | press | ask | none
deriving DecidableEq

/-- A press as its guest sent it: when, how many of the guest's presses were refused as far as the guest knew, which one it is
since then, and under which choice of the owner. The time and the choice are not the guest's to say: they are those of the last
word of the owner's page that the press carries. -/
structure Sent where
  guest : Nat
  device : Nat
  key : Nat
  at' : Nat
  miss : Nat
  turn : Nat
  era : Nat

/-- The owner's page: the wishes, the choice and how many there were before it, the presses that wait, and of each guest how
many were refused and which one came last since. -/
structure Page where
  host : Host
  mode : Mode
  line : List Sent
  miss : Nat → Nat
  turn : Nat → Nat
  era : Nat

/-- So many presses of one guest wait at most, and one so old is not pressed (seconds; the page counts milliseconds). -/
def most : Nat := 4
def late (s : Sent) (now : Nat) : Bool := decide (s.at' + 5 < now)

def put (f : Nat → Nat) (g n : Nat) : Nat → Nat := fun x => if x = g then n else f x

/-- One press of a guest is refused. What was sent after it carries the old count, and is not taken. -/
def refuse (p : Page) (g : Nat) : Page := { p with miss := put p.miss g (p.miss g + 1), turn := put p.turn g 0 }
/-- A press is not made, whether it waited or has just come: nothing that its guest has waiting is made either, nor what they
sent after it. -/
def cut (p : Page) (g : Nat) : Page := { refuse p g with line := p.line.filter (·.guest != g) }

/-- Whether something of this guest is not done yet. -/
def waits (p : Page) (g : Nat) : Bool := p.line.any (·.guest == g) || p.host.wishes.any (·.guest == g)

inductive Act
  | sent (s : Sent) (till over now : Nat)
  | next (now : Nat)
  | failed (g : Nat)
  | choose (m : Mode)
  | owner (e : Event)

/-- What reaches the device: a guest's press at once, or the owner's word about a wish. -/
inductive Out
  | direct (s : Sent)
  | word (w : Press)

def act (p : Page) : Act → Page × Option Out
  | .sent s till over now =>
    if s.miss ≠ p.miss s.guest then (p, none) else
    match p.mode with
    | .none => (cut p s.guest, none)
    | .ask =>
      if s.era ≠ p.era ∨ p.host.wishes.any (·.guest == s.guest) = true then (cut p s.guest, none)
      else ({ p with host := (step p.host (.wish s.guest s.device s.key till over)).1, turn := put p.turn s.guest (max (p.turn s.guest) s.turn) }, none)
    | .press =>
      if s.era ≠ p.era ∨ s.turn ≠ p.turn s.guest + 1 ∨ most ≤ (p.line.filter (·.guest == s.guest)).length ∨ late s now = true then (cut p s.guest, none)
      else ({ p with line := p.line ++ [s], turn := put p.turn s.guest s.turn }, none)
  | .next now =>
    match p.line with
    | [] => (p, none)
    | s :: rest => if late s now then (cut p s.guest, none) else ({ p with line := rest }, some (.direct s))
  | .failed g => (cut p g, none)
  | .choose m =>
    ({ host := { p.host with wishes := [] }, mode := m, line := [], turn := fun g => if waits p g then 0 else p.turn g,
       miss := fun g => if waits p g then p.miss g + 1 else p.miss g, era := p.era + 1 }, none)
  | .owner e =>
    if p.mode = .ask ∨ e.isConfirm = false then ({ p with host := (step p.host e).1 }, (step p.host e).2.map .word) else (p, none)

/-- Asked right before the button goes down, for the device may have been busy with something else since the press had its turn. -/
def still (p : Page) (s : Sent) (now : Nat) : Bool := decide (p.mode = .press) && decide (s.era = p.era) && !late s now

def outs (p : Page) : List Act → List Out
  | [] => []
  | a :: as => (act p a).2.toList ++ outs (act p a).1 as

/-- Where each press is confirmed, nothing waits to be pressed at once. -/
def Page.Sound (p : Page) : Prop := p.mode ≠ .press → p.line = []

def Act.isChoice : Act → Bool
  | .choose _ => true
  | _ => false

theorem mode_stays (p : Page) (a : Act) (n : a.isChoice = false) : (act p a).1.mode = p.mode := by
  cases a with
  | sent s till over now => simp only [act]; split; · rfl
                            split <;> (try split) <;> rfl
  | next now => simp only [act]; split; · rfl
                split <;> rfl
  | failed g => rfl
  | choose m => simp [Act.isChoice] at n
  | owner e => simp only [act]; split <;> rfl

theorem sound_stays {p : Page} (h : p.Sound) (a : Act) : (act p a).1.Sound := by
  intro m
  cases a with
  | choose x => rfl
  | sent s till over now =>
    have pn : p.mode ≠ .press := fun e => m ((mode_stays p _ rfl).trans e)
    simp only [act]; split; · exact h pn
    split; · simp [cut, h pn]
    · split; · simp [cut, h pn]
      exact h pn
    · rename_i e; exact absurd e pn
  | next now =>
    have pn : p.mode ≠ .press := fun e => m ((mode_stays p _ rfl).trans e)
    simp [act, h pn]
  | failed g =>
    have pn : p.mode ≠ .press := fun e => m ((mode_stays p _ rfl).trans e)
    simp [act, cut, h pn]
  | owner e =>
    have pn : p.mode ≠ .press := fun e' => m ((mode_stays p _ rfl).trans e')
    simp only [act]; split <;> exact h pn

/-- **Where each press is confirmed, only the owner's word presses**: what reaches the device is their word about one wish
that stood (`pressed_was_confirmed` says what it had to be). -/
theorem confirming_is_the_owners {p : Page} (h : p.Sound) (m : p.mode = .ask) {a : Act} {o : Out} (e : (act p a).2 = some o) :
    ∃ i now w, a = .owner (.confirm i now) ∧ o = .word w ∧ (step p.host (.confirm i now)).2 = some w := by
  have none_ : p.line = [] := h (by simp [m])
  cases a with
  | sent s till over now => simp only [act, m] at e; split at e; · simp at e
                            split at e <;> simp at e
  | next now => simp [act, none_] at e
  | failed g => simp [act] at e
  | choose x => simp [act] at e
  | owner v =>
    simp only [act, m, true_or, ite_true] at e
    obtain ⟨w, sw, rfl⟩ := Option.map_eq_some_iff.mp e
    obtain ⟨g, d, k, i⟩ := w
    obtain ⟨now, _, rfl, _⟩ := pressed_was_confirmed sw
    exact ⟨i, now, _, rfl, rfl, sw⟩

/-- **After "stop" nothing more is pressed**, whatever comes and however much of it, until the owner chooses again. -/
theorem stopped_is_stopped (as : List Act) (p : Page) (h : p.Sound) (m : p.mode = .none) (n : ∀ a ∈ as, a.isChoice = false) :
    outs p as = [] := by
  induction as generalizing p with
  | nil => rfl
  | cons a as ih =>
    have none_ : p.line = [] := h (by simp [m])
    have first : (act p a).2 = none := by
      cases a with
      | sent s till over now => simp only [act, m]; split <;> rfl
      | next now => simp [act, none_]
      | failed g => rfl
      | choose x => rfl
      | owner e =>
        simp only [act, m]; split
        · rename_i c
          have c : e.isConfirm = false := by simpa using c
          cases o : (step p.host e).2 with
          | none => rfl
          | some w => obtain ⟨g, d, k, i⟩ := w; obtain ⟨now, _, rfl, _⟩ := pressed_was_confirmed o; simp [Event.isConfirm] at c
        · rfl
    simp only [outs, first, Option.toList_none, List.nil_append]
    exact ih _ (sound_stays h a) ((mode_stays p a (n a (by simp))).trans m) fun x hx => n x (List.mem_cons_of_mem _ hx)

/-- **The choice itself presses nothing**: what waited for the owner's word, or for its turn, is let go. -/
theorem a_choice_presses_nothing (p : Page) (m : Mode) :
    (act p (.choose m)).2 = none ∧ (act p (.choose m)).1.line = [] ∧ (act p (.choose m)).1.host.wishes = [] := ⟨rfl, rfl, rfl⟩

/-- A press that goes to the device at once is the first in the line, and is not late. -/
theorem pressed_in_turn {p : Page} {a : Act} {s : Sent} (e : (act p a).2 = some (.direct s)) :
    ∃ now, a = .next now ∧ p.line.head? = some s ∧ late s now = false := by
  cases a with
  | sent s till over now => simp only [act] at e; split at e; · simp at e
                            split at e <;> (try split at e) <;> simp at e
  | next now =>
    simp only [act] at e; split at e; · simp at e
    rename_i x rest l; split at e; · simp at e
    rename_i nl; simp only [Option.some.injEq, Out.direct.injEq] at e; subst e
    exact ⟨now, rfl, by simp [l], by simpa using nl⟩
  | failed g => simp [act] at e
  | choose m => simp [act] at e
  | owner v => simp only [act] at e; split at e <;> simp at e

/-- **No guest floods the device**: so many of one guest wait at most. -/
theorem a_guest_has_few_waiting {p : Page} (h : ∀ g, (p.line.filter (·.guest == g)).length ≤ most) (a : Act) (g : Nat) :
    ((act p a).1.line.filter (·.guest == g)).length ≤ most := by
  have less (q : Sent → Bool) : ((p.line.filter q).filter (·.guest == g)).length ≤ most :=
    Nat.le_trans (((List.filter_sublist (l := p.line) (p := q)).filter _).length_le) (h g)
  cases a with
  | sent s till over now =>
    simp only [act]; split; · exact h g
    split; · exact less _
    · split; · exact less _
      exact h g
    split; · exact less _
    rename_i c
    simp only [not_or] at c
    simp only [List.filter_append, List.length_append]
    by_cases same : s.guest = g
    · subst same; simp; omega
    · have : (s.guest == g) = false := by simpa using same
      simp only [List.filter_cons, this, List.filter_nil]; simpa using h g
  | next now =>
    simp only [act]; split; · exact h g
    rename_i s rest l; split; · exact less _
    have := h g; rw [l] at this
    exact Nat.le_trans (((List.sublist_cons_self s rest).filter _).length_le) this
  | failed x => exact less _
  | choose m => simp [act]
  | owner e => simp only [act]; split <;> exact h g

/-- Sent earlier: before a refusal its guest had not heard of yet, or earlier since the last one. -/
def before (m t : Nat) (b : Sent) : Prop := m < b.miss ∨ m = b.miss ∧ t < b.turn
def upTo (a : Sent) (m t : Nat) : Prop := a.miss < m ∨ a.miss = m ∧ a.turn ≤ t
def inTurn (a b : Sent) : Prop := a.guest = b.guest → before a.miss a.turn b

/-- The line is in order, and knows all that is in it. -/
structure Page.Ordered (p : Page) : Prop where
  line : p.line.Pairwise inTurn
  known : ∀ s ∈ p.line, upTo s (p.miss s.guest) (p.turn s.guest)

/-- What may still be pressed of what is or comes: it waits already, or was sent after all that came. -/
def Page.Awaits (p : Page) (s : Sent) : Prop := s ∈ p.line ∨ before (p.miss s.guest) (p.turn s.guest) s

theorem ordered_stays {p : Page} (o : p.Ordered) (a : Act) :
    (act p a).1.Ordered ∧ ∀ s, (act p a).1.Awaits s → p.Awaits s := by
  have refused (g : Nat) : (∀ s ∈ p.line, upTo s ((refuse p g).miss s.guest) ((refuse p g).turn s.guest)) ∧
      ∀ s, before ((refuse p g).miss s.guest) ((refuse p g).turn s.guest) s → before (p.miss s.guest) (p.turn s.guest) s := by
    constructor
    · intro s m; have := o.known s m
      simp only [refuse, put, upTo] at *; split
      · rename_i e; rw [← e]; omega
      · exact this
    · intro s; simp only [refuse, put, before]; split
      · rename_i e; rw [← e]; omega
      · exact id
  have cuts (g : Nat) : (cut p g).Ordered ∧ ∀ s, (cut p g).Awaits s → p.Awaits s :=
    ⟨⟨o.line.filter _, fun s m => (refused g).1 s ((List.mem_filter.mp m).1)⟩,
      fun s m => m.elim (fun x => .inl ((List.mem_filter.mp x).1)) fun x => .inr ((refused g).2 s x)⟩
  cases a with
  | sent s till over now =>
    simp only [act]; split; · exact ⟨o, fun _ => id⟩
    rename_i mi; simp only [ne_eq, Decidable.not_not] at mi
    split
    · exact cuts _
    · split; · exact cuts _
      refine ⟨⟨o.line, fun x m => ?_⟩, fun x m => m.elim .inl fun y => .inr ?_⟩
      · have := o.known x m; simp only [put, upTo] at *; split
        · rename_i e; rw [← e]; omega
        · exact this
      · simp only [put, before] at *; split at y
        · rename_i e; rw [e] at y ⊢; omega
        · exact y
    split; · exact cuts _
    rename_i c; simp only [not_or, ne_eq, Decidable.not_not] at c
    refine ⟨⟨?_, ?_⟩, ?_⟩
    · refine List.pairwise_append.mpr ⟨o.line, List.pairwise_singleton _ _, fun x m y my e => ?_⟩
      obtain rfl := List.mem_singleton.mp my
      have := o.known x m; rw [e] at this
      simp only [upTo, before] at *; omega
    · intro x m
      simp only [put]
      rcases List.mem_append.mp m with m | m
      · have := o.known x m; simp only [upTo] at *; split
        · rename_i e; rw [e] at this; rw [e]; omega
        · exact this
      · obtain rfl := List.mem_singleton.mp m
        simp only [upTo, ite_true]; omega
    · intro x m
      rcases m with m | m
      · rcases List.mem_append.mp m with m | m
        · exact .inl m
        · obtain rfl := List.mem_singleton.mp m
          exact .inr (by simp only [before]; omega)
      · refine .inr ?_
        simp only [put, before] at *; split at m
        · rename_i e; rw [e] at m ⊢; omega
        · exact m
  | next now =>
    simp only [act]; split; · exact ⟨o, fun _ => id⟩
    rename_i s rest l; split; · exact cuts _
    have ol := o.line; rw [l] at ol
    exact ⟨⟨(List.pairwise_cons.mp ol).2, fun x m => o.known x (by rw [l]; exact List.mem_cons_of_mem _ m)⟩,
      fun x m => m.elim (fun y => .inl (by rw [l]; exact List.mem_cons_of_mem _ y)) .inr⟩
  | failed g => exact cuts g
  | choose m =>
    refine ⟨⟨List.Pairwise.nil, fun s h => by simp [act] at h⟩, fun s h => ?_⟩
    rcases h with h | h
    · simp [act] at h
    · refine .inr ?_
      simp only [act, before] at *; split at h <;> omega
  | owner e => simp only [act]; split <;> exact ⟨⟨o.line, o.known⟩, fun _ => id⟩

def direct : List Out → List Sent
  | [] => []
  | .direct s :: r => s :: direct r
  | .word _ :: r => direct r

/-- **Each press goes to the device once at most, and in the order its guest pressed**, whatever comes, twice or late. -/
theorem once_and_in_order (as : List Act) (p : Page) (o : p.Ordered) :
    (direct (outs p as)).Pairwise inTurn ∧ ∀ s ∈ direct (outs p as), p.Awaits s := by
  induction as generalizing p with
  | nil => exact ⟨List.Pairwise.nil, fun _ m => by simp [outs, direct] at m⟩
  | cons a as ih =>
    have st := ordered_stays o a
    have rest := ih _ st.1
    cases e : (act p a).2 with
    | none => simp only [outs, e, Option.toList_none, List.nil_append]; exact ⟨rest.1, fun s m => st.2 s (rest.2 s m)⟩
    | some x =>
      cases x with
      | word w => simp only [outs, e, Option.toList_some, List.cons_append, List.nil_append, direct]; exact ⟨rest.1, fun s m => st.2 s (rest.2 s m)⟩
      | direct s =>
        simp only [outs, e, Option.toList_some, List.cons_append, List.nil_append, direct]
        obtain ⟨now, rfl, hd, nl⟩ := pressed_in_turn e
        obtain ⟨tl, l⟩ : ∃ tl, p.line = s :: tl := List.head?_eq_some_iff.mp hd
        have now_ : (act p (.next now)).1 = { p with line := tl } := by simp [act, l, nl]
        have ol := o.line; rw [l] at ol
        refine ⟨List.pairwise_cons.mpr ⟨fun x m same => ?_, rest.1⟩, fun x m => ?_⟩
        · rcases rest.2 x m with h | h
          · rw [now_] at h; exact (List.pairwise_cons.mp ol).1 x h same
          · rw [now_] at h
            have k := o.known s (by rw [l]; simp)
            rw [same] at k
            simp only [upTo, before] at *; omega
        · rcases List.mem_cons.mp m with rfl | m
          · exact .inl (by rw [l]; simp)
          · exact st.2 x (rest.2 x m)

/-- **Nothing is pressed after one that was not.** A press joins the line only as the very next of its guest, in the count
of refusals the page has; so what was sent before the guest heard of a refusal is not taken. -/
theorem joins_only_as_the_next {p : Page} {s x : Sent} {till over now : Nat} (m : x ∈ (act p (.sent s till over now)).1.line) :
    x ∈ p.line ∨ x = s ∧ s.miss = p.miss s.guest ∧ s.turn = p.turn s.guest + 1 ∧ s.era = p.era := by
  simp only [act] at m; split at m; · exact .inl m
  rename_i mi; split at m
  · exact .inl (List.mem_filter.mp m).1
  · split at m; · exact .inl (List.mem_filter.mp m).1
    exact .inl m
  split at m; · exact .inl (List.mem_filter.mp m).1
  rename_i c; simp only [not_or, ne_eq, Decidable.not_not] at c mi
  rcases List.mem_append.mp m with m | m
  · exact .inl m
  · exact .inr ⟨List.mem_singleton.mp m, mi, c.2.1, c.1⟩

/-- One that waited and was not pressed takes with it all its guest had waiting, and all they sent before they heard. -/
theorem none_after_a_cut (p : Page) (g : Nat) : (∀ s ∈ (cut p g).line, s.guest ≠ g) ∧
    ∀ s till over now, s.guest = g → s.miss ≤ p.miss g → act (cut p g) (.sent s till over now) = (cut p g, none) := by
  constructor
  · intro s m; have := (List.mem_filter.mp m).2; simpa using this
  · intro s till over now e old
    have : s.miss ≠ (cut p g).miss s.guest := by simp only [cut, refuse, put, e, ite_true]; omega
    simp [act, this]

/-- A press that comes and is refused lets go all its guest has waiting: the first of those is the first not made. -/
theorem a_refusal_lets_go (p : Page) (s : Sent) (till over now : Nat) (heard : s.miss = p.miss s.guest)
    (r : (act p (.sent s till over now)).1.miss s.guest ≠ p.miss s.guest) : ∀ x ∈ (act p (.sent s till over now)).1.line, x.guest ≠ s.guest := by
  intro x m
  have gone : x ∈ (cut p s.guest).line → x.guest ≠ s.guest := (none_after_a_cut p s.guest).1 x
  simp only [act, heard, ne_eq, not_true_eq_false, ite_false] at m
  split at m
  · exact gone m
  · split at m
    · exact gone m
    · rename_i e c; exact absurd (by simp only [act, heard, ne_eq, not_true_eq_false, ite_false, e]; rw [ite_eq_right c]) r
  · split at m
    · exact gone m
    · rename_i e c; exact absurd (by simp only [act, heard, ne_eq, not_true_eq_false, ite_false, e]; rw [ite_eq_right c]) r

/-- All that waits was sent under the choice that is in force. -/
def Page.Dated (p : Page) : Prop := ∀ s ∈ p.line, s.era = p.era

theorem era_grows (p : Page) (a : Act) : p.era ≤ (act p a).1.era := by
  cases a with
  | sent s till over now => simp only [act]; split; · exact Nat.le_refl _
                            split <;> (try split) <;> exact Nat.le_refl _
  | next now => simp only [act]; split; · exact Nat.le_refl _
                split <;> exact Nat.le_refl _
  | failed g => exact Nat.le_refl _
  | choose m => exact Nat.le_succ _
  | owner e => simp only [act]; split <;> exact Nat.le_refl _

theorem dated_stays {p : Page} (d : p.Dated) (a : Act) : (act p a).1.Dated := by
  have cuts (g : Nat) : (cut p g).Dated := fun s m => d s (List.mem_filter.mp m).1
  cases a with
  | sent s till over now =>
    simp only [act]; split; · exact d
    split; · exact cuts _
    · split; · exact cuts _
      exact d
    split; · exact cuts _
    rename_i c; simp only [not_or, ne_eq, Decidable.not_not] at c
    intro x m
    rcases List.mem_append.mp m with m | m
    · exact d x m
    · obtain rfl := List.mem_singleton.mp m; exact c.1
  | next now =>
    simp only [act]; split; · exact d
    rename_i s rest l; split; · exact cuts _
    exact fun x m => d x (by rw [l]; exact List.mem_cons_of_mem _ m)
  | failed g => exact cuts g
  | choose m => intro s h; simp [act] at h
  | owner e => simp only [act]; split <;> exact d

/-- **Nothing sent before the owner's choice is pressed at once after it**: not when presses were confirmed until then, nor
when they were stopped and let go on, however late it comes and in whatever order. -/
theorem none_from_before_a_choice (as : List Act) (p : Page) (d : p.Dated) (e : Nat) (old : e < p.era) :
    ∀ s ∈ direct (outs p as), e < s.era := by
  induction as generalizing p with
  | nil => intro s m; simp [outs, direct] at m
  | cons a as ih =>
    have rest := ih _ (dated_stays d a) (Nat.lt_of_lt_of_le old (era_grows p a))
    intro s m
    cases o : (act p a).2 with
    | none => simp only [outs, o, Option.toList_none, List.nil_append] at m; exact rest s m
    | some x =>
      cases x with
      | word w => simp only [outs, o, Option.toList_some, List.cons_append, List.nil_append, direct] at m; exact rest s m
      | direct x =>
        simp only [outs, o, Option.toList_some, List.cons_append, List.nil_append, direct] at m
        rcases List.mem_cons.mp m with rfl | m
        · obtain ⟨_, _, hd, _⟩ := pressed_in_turn o
          rw [d s (List.mem_of_head? hd)]; exact old
        · exact rest s m

/-- **A press that had its turn is not made either once the owner has chosen anew**, if its button is not down yet. -/
theorem not_down_after_a_choice (as : List Act) (p : Page) (m : Mode) (s : Sent) (now : Nat) (its : s.era ≤ p.era) :
    still (as.foldl (fun q a => (act q a).1) (act p (.choose m)).1) s now = false := by
  have grows : ∀ (as : List Act) (q : Page), q.era ≤ (as.foldl (fun q a => (act q a).1) q).era := by
    intro as; induction as with
    | nil => exact fun q => Nat.le_refl _
    | cons a as ih => exact fun q => Nat.le_trans (era_grows q a) (ih _)
  have g := grows as (act p (.choose m)).1
  have : (act p (.choose m)).1.era = p.era + 1 := rfl
  have : s.era ≠ (as.foldl (fun q a => (act q a).1) (act p (.choose m)).1).era := by omega
  simp [still, this]

/-- Nor one that got old while the device was busy. -/
theorem not_down_when_late (p : Page) (s : Sent) (now : Nat) (old : late s now = true) : still p s now = false := by simp [still, old]

end Waveglass.Share
