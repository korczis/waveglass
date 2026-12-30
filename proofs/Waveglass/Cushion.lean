/-! The audio kept in hand: `cushion` of src/cushion.js, in whole samples. -/
namespace Waveglass.Cushion

/-- After the player ran dry: half as deep again, `most` at most. -/
def dry (most t : Nat) : Nat := min most (t + t / 2)
/-- After a calm minute: a tenth less, `least` at least. -/
def calm (least t : Nat) : Nat := max least (t - t / 10)
/-- What is missing of the target with `n` samples in hand: put back after a change of station or centre. -/
def lack (t n : Nat) : Nat := t - n
/-- What is dropped of `n` samples in hand. -/
def excess (room t n : Nat) : Nat := if n > t + room then n - t else 0

inductive Event | dry | calm

def after (least most : Nat) (t : Nat) : Event → Nat
  | .dry => dry most t
  | .calm => calm least t

/-- Whatever the network does, for however long, the depth stays between its two bounds. -/
theorem depth_bounded (least most : Nat) (h : least ≤ most) (events : List Event) (t : Nat)
    (ht : least ≤ t ∧ t ≤ most) :
    least ≤ events.foldl (after least most) t ∧ events.foldl (after least most) t ≤ most := by
  induction events generalizing t with
  | nil => exact ht
  | cons e es ih =>
    apply ih
    cases e <;> simp only [after, dry, calm] <;> omega

/-- Running dry makes it deeper until it is as deep as it may be. -/
theorem dry_deepens (most t : Nat) (ht : 2 ≤ t) (h : t < most) : t < dry most t := by
  unfold dry; omega

/-- A drop leaves the whole target in hand, so dropping never makes the player run dry. -/
theorem excess_leaves_target (room t n : Nat) (h : 0 < excess room t n) :
    n - excess room t n = t := by
  unfold excess at *; split at h <;> simp_all <;> omega

/-- Nothing is dropped of what the player waits for before it plays. -/
theorem nothing_dropped_while_filling (room t n : Nat) (h : n ≤ t) : excess room t n = 0 := by
  unfold excess; split <;> omega

/-- Putting back what is missing leaves the target in hand, or more where more was there, and nothing of it is
dropped again. -/
theorem lack_fills (room t n : Nat) (h : n ≤ t + room) :
    t ≤ n + lack t n ∧ excess room t (n + lack t n) = 0 := by
  unfold lack excess; split <;> omega

/-- What a listener may choose (`WaveglassDelays` of src/sound-delay.js), in samples at 48 kHz. The room over each is
    not repeated here: what is proven holds for every room within the bound it names, and test/sound-delay.test.mjs
    holds the page's rooms to those bounds. -/
structure Delay where
  name : String
  least : Nat
  most : Nat

def auto : Delay := ⟨"auto", 28800, 72000⟩
def short : Delay := ⟨"short", 7200, 21600⟩
def steady : Delay := ⟨"steady", 57600, 115200⟩
def delays : List Delay := [auto, short, steady]

/-- Whichever is chosen and whatever the network does, what may wait fits the player's ring of 4 s: the
    oldest is dropped by the rule, never because the ring is full. -/
theorem every_choice_fits_the_ring (events : List Event) (room : Nat) :
    ∀ d ∈ delays, d.most + room < 4 * 48000 →
      events.foldl (after d.least d.most) d.least + room < 4 * 48000 := by
  intro d hd fits
  have b : d.least ≤ d.most := by
    simp only [delays, List.mem_cons, List.not_mem_nil, or_false] at hd
    rcases hd with rfl | rfl | rfl <;> decide
  have h := (depth_bounded d.least d.most b events d.least ⟨Nat.le_refl _, b⟩).2
  omega

/-- After what came in one piece was cut or kept, never more waits than the depth and its room. -/
theorem waits_at_most_depth_and_room (room t n : Nat) : n - excess room t n ≤ t + room := by
  unfold excess; split <;> omega

/-- A wider room never leaves less in hand against the next hold. -/
theorem wider_room_keeps_more (room wider t n : Nat) (h : room ≤ wider) :
    n - excess room t n ≤ n - excess wider t n := by
  unfold excess; split <;> split <;> omega

/-- Short never runs further behind than Auto begins, even after many pauses, while its room is 0.15 s at most. -/
theorem short_is_never_later_than_auto_begins (events : List Event) (room : Nat) (h : room ≤ 7200) :
    events.foldl (after short.least short.most) short.least + room ≤ auto.least := by
  have h := (depth_bounded short.least short.most (by decide) events short.least (by decide)).2
  simp only [short, auto] at *; omega

/-- Steady begins with more in hand than two of the longest pauses measured on a home Wi-Fi, 0.56 s each. -/
theorem steady_covers_two_pauses : 2 * (56 * 480) ≤ steady.least := by decide

/-- Another depth chosen while `n` samples wait: the oldest are given up, or silence is put before them. -/
def keep (target n : Nat) : Nat := n - (n - target) + (target - n)

/-- Then exactly what was chosen is in hand, so it is neither dry nor is anything dropped of it. -/
theorem keep_is_exact (room target n : Nat) : keep target n = target ∧ excess room target (keep target n) = 0 := by
  have h : keep target n = target := by unfold keep; omega
  exact ⟨h, by rw [h]; exact nothing_dropped_while_filling room target target (Nat.le_refl _)⟩

end Waveglass.Cushion
