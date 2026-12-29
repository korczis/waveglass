/-! Who presses a button of a device that is shared: `host` and `may` of src/gear/room.js. A guest's page is not
trusted, so all that counts is here, at the owner's side: what a guest sends is a wish, and the owner's word about
that one wish presses that one button once. -/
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

end Waveglass.Share
