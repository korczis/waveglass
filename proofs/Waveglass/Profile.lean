import Waveglass.Width
/-! Receive profiles: what `Registry::read`, `linked` and `resolve` of native/profile/lib.rs and the
publication of a package (native/server/profiles.rs, src/profiles.js) hold. -/
namespace Waveglass.Profile

/-! ### Whose value takes effect -/

/-- An explicit wish, else what was saved, else the profile's own. -/
def effective (asked saved : Option α) (own : α) : α := (asked <|> saved).getD own

theorem a_wish_wins (v own : α) (saved : Option α) : effective (some v) saved own = v := rfl
theorem a_saved_value_outlives_a_new_default (v own own' : α) : effective none (some v) own = effective none (some v) own' := rfl
theorem else_the_profiles_own (own : α) : effective none none own = own := rfl

/-! ### A profile narrows a block's range and never leaves it -/

/-- A range in whole steps, a profile's step being `k` of the block's: what a profile lets through, the
block takes, and it lies on the block's own step too. -/
theorem narrowed (step k lo hi a b width : Nat) (hs : 0 < step) (hk : 0 < k) (hlo : lo ≤ a * (k * step))
    (hhi : b * (k * step) ≤ hi) (l : a * (k * step) ≤ width) (h : width ≤ b * (k * step)) :
    lo ≤ Width.onStep (k * step) width ∧ Width.onStep (k * step) width ≤ hi
      ∧ Width.onStep (k * step) width % step = 0 := by
  have b' := Width.between (k * step) a b width (Nat.mul_pos hk hs) l h
  refine ⟨Nat.le_trans hlo b'.1, Nat.le_trans b'.2 hhi, ?_⟩
  unfold Width.onStep
  rw [← Nat.mul_assoc]
  exact Nat.mul_mod_left _ _

/-! ### A link that is accepted carries only rates its reader takes -/

inductive Rate where
  | exactly (r : Nat)
  | multipleOf (m : Nat)
  | any

/-- The rates a port may have. -/
def Rate.has : Rate → Nat → Prop
  | .exactly r, n => n = r
  | .multipleOf m, n => n % m = 0
  | .any, _ => True

/-- `Port::refuses`, its rate alone. -/
def fits : (reader giver : Rate) → Bool
  | .exactly r, .exactly g => g == r
  | .exactly _, _ => false
  | .multipleOf m, .exactly g => g % m == 0
  | .multipleOf m, .multipleOf g => g % m == 0
  | .multipleOf _, .any => false
  | .any, _ => true

theorem no_rate_is_relabelled (reader giver : Rate) (h : fits reader giver = true) (n : Nat)
    (hn : giver.has n) : reader.has n := by
  cases reader <;> cases giver <;> simp_all [fits, Rate.has]
  exact Nat.mod_eq_zero_of_dvd (Nat.dvd_trans (Nat.dvd_of_mod_eq_zero h) (Nat.dvd_of_mod_eq_zero hn))

/-! ### The order the nodes run in -/

/-- `ran` holds the nodes that had their turn, the last first: each reads the radio (`none`) or a node before it. -/
inductive Ran (reads : Nat → Option Nat) : List Nat → Prop where
  | nil : Ran reads []
  | turn {n ran} : Ran reads ran → n ∉ ran → (∀ d, reads n = some d → d ∈ ran) → Ran reads (n :: ran)

/-- A set of nodes that wait only for each other. -/
def Ring (reads : Nat → Option Nat) (ring : Nat → Prop) : Prop := ∀ n, ring n → ∃ d, reads n = some d ∧ ring d

theorem a_ring_never_runs (reads : Nat → Option Nat) (ring : Nat → Prop) (h : Ring reads ring)
    (ran : List Nat) (r : Ran reads ran) : ∀ n ∈ ran, ¬ ring n := by
  induction r with
  | nil => intro n hn; cases hn
  | turn _ _ ready ih =>
    intro n hn hr
    obtain ⟨d, hd, rd⟩ := h n hr
    cases hn with
    | head => exact ih d (ready d hd) rd
    | tail _ hm => exact ih n hm hr

/-! ### A package gets in whole or not at all -/

/-- What is published after a try: the new registry where all of it holds, else the one there was. -/
def published (now : α) (tried : Except ε α) : α := match tried with | .ok new => new | .error _ => now

theorem a_refusal_changes_nothing (now : α) (why : ε) : published now (.error why : Except ε α) = now := rfl
/-- What holds of every registry that can be built holds of the one published, whatever is tried. -/
theorem always_a_whole_one (holds : α → Prop) (now : α) (h : holds now) (tries : List (Except ε α))
    (built : ∀ new, Except.ok new ∈ tries → holds new) : holds (tries.foldl published now) := by
  induction tries generalizing now with
  | nil => exact h
  | cons t rest ih =>
    apply ih
    · cases t with
      | error _ => exact h
      | ok new => exact built new (List.mem_cons_self ..)
    · exact fun new hn => built new (List.mem_cons_of_mem _ hn)

/-! ### Who judges a value that the profile chosen has no parameter for (`elsewhere`, native/profile/choice.rs) -/

/-- The first block that takes the value; where none does, the first that has the parameter says why. `blocks` are
those that have it. -/
def elsewhere (take : β → Option α) (blocks : List β) : Option β :=
  (blocks.find? fun b => (take b).isSome).or blocks.head?

/-- A value that any block takes is kept, whichever blocks come before it: a new block refuses nothing that was taken. -/
theorem kept_where_one_takes (take : β → Option α) (blocks : List β) (b : β) (m : b ∈ blocks) (h : (take b).isSome) :
    ∃ c ∈ blocks, elsewhere take blocks = some c ∧ (take c).isSome := by
  cases e : blocks.find? fun b => (take b).isSome with
  | none => exact absurd h (List.find?_eq_none.1 e b m)
  | some c => exact ⟨c, List.mem_of_find?_eq_some e, by simp [elsewhere, e], List.find?_some (p := fun b => (take b).isSome) e⟩

/-- What no block takes is refused, by one that has the parameter. -/
theorem refused_where_none_takes (take : β → Option α) (blocks : List β) (h : ∀ b ∈ blocks, take b = none) :
    elsewhere take blocks = blocks.head? ∧ ∀ c, elsewhere take blocks = some c → take c = none := by
  have e : (blocks.find? fun b => (take b).isSome) = none := List.find?_eq_none.2 fun b m => by simp [h b m]
  have r : elsewhere take blocks = blocks.head? := by simp [elsewhere, e]
  exact ⟨r, fun c hc => h c (List.mem_of_head? (r ▸ hc))⟩

/-! ### Where a channel lies beside the dial (span, src/profiles.js) -/

inductive Side where | both | upper | lower

/-- The two edges from the dial, in halves of a hertz so that a middle needs no rounding. -/
def span : Side → Int → Int × Int
  | .both, w => (-w, w)
  | .upper, w => (0, 2 * w)
  | .lower, w => (-(2 * w), 0)

theorem a_span_is_as_wide_as_the_channel (s : Side) (w : Int) : (span s w).2 - (span s w).1 = 2 * w := by
  cases s <;> simp only [span] <;> omega
theorem the_dial_is_never_outside (s : Side) (w : Int) (h : 0 ≤ w) : (span s w).1 ≤ 0 ∧ 0 ≤ (span s w).2 := by
  cases s <;> simp only [span] <;> omega
/-- What one sideband takes the other leaves: nothing but the dial is in both. -/
theorem sidebands_share_only_the_dial (w v x : Int) (up : (span .upper w).1 ≤ x) (low : x ≤ (span .lower v).2) : x = 0 := by
  simp only [span] at up low; omega

/-- The dial for a peak on a sideband (dialFor, src/profiles.js), before its 100 Hz: `voice` beside the peak, on
the side where the carrier stands. -/
def beside : Side → Int → Int → Int
  | .both, _, peak => peak
  | .upper, voice, peak => peak - voice
  | .lower, voice, peak => peak + voice

/-- The peak it was taken from is inside the channel then heard, whenever that is at least as wide as `voice`. -/
theorem the_peak_is_heard (s : Side) (voice w peak : Int) (h : 0 ≤ voice ∧ voice ≤ w) :
    (span s w).1 ≤ 2 * (peak - beside s voice peak) ∧ 2 * (peak - beside s voice peak) ≤ (span s w).2 := by
  cases s <;> simp only [span, beside] <;> omega

/-- The same by the word a block says of its side. -/
def edges : String → Int → Int × Int
  | "upper", w => span .upper w
  | "lower", w => span .lower w
  | _, w => span .both w

-- what the page's own code is held to as well (test/guards.mjs)
#guard edges "" 12000 = (-12000, 12000)
#guard edges "" 2801 = (-2801, 2801)
#guard edges "upper" 2800 = (0, 5600)
#guard edges "lower" 2800 = (-5600, 0)
#guard edges "upper" 0 = (0, 0)

end Waveglass.Profile
