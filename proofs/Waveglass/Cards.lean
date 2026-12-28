/-! Which channel a card beside the dial speaks of: `nearest` of src/cards/channel.js and `busiest` of
src/cards/traffic.js. Each list of cases is answered alike by the page's code in test/cards.test.mjs. -/
namespace Waveglass.Cards

/-- What a channel is preferred by: the less the better, the second where the first is the same. -/
def better (a b : Int × Int) : Bool := decide (a.1 < b.1 ∨ (a.1 = b.1 ∧ a.2 < b.2))

/-- The best of those that count; of two alike the one that came first. -/
def pick (counts : α → Bool) (key : α → Int × Int) : List α → Option α
  | [] => none
  | c :: rest => if counts c then
      match pick counts key rest with
      | some d => if better (key d) (key c) then some d else some c
      | none => some c
    else pick counts key rest

/-- Nobody is named only where nobody counts. -/
theorem pick_none (counts : α → Bool) (key : α → Int × Int) (l : List α) (h : pick counts key l = none) :
    ∀ c ∈ l, counts c = false := by
  induction l with
  | nil => simp
  | cons c rest ih =>
    unfold pick at h
    split at h
    · split at h
      · split at h <;> simp at h
      · simp at h
    · rename_i no
      intro d hd
      rcases List.mem_cons.1 hd with rfl | hd
      · simpa using no
      · exact ih h d hd

/-- Whoever is named is of the list, counts, and nobody who counts is better. -/
theorem pick_best (counts : α → Bool) (key : α → Int × Int) (l : List α) (b : α) (h : pick counts key l = some b) :
    b ∈ l ∧ counts b = true ∧ ∀ c ∈ l, counts c = true → better (key c) (key b) = false := by
  induction l generalizing b with
  | nil => simp [pick] at h
  | cons c rest ih =>
    unfold pick at h
    split at h
    · rename_i yes
      split at h
      · rename_i d hd
        obtain ⟨inside, ok, best⟩ := ih d hd
        split at h
        · rename_i less
          cases h
          refine ⟨List.mem_cons_of_mem _ inside, ok, fun x hx cx => ?_⟩
          rcases List.mem_cons.1 hx with rfl | hx
          · simp only [better, decide_eq_true_eq, decide_eq_false_iff_not] at *; omega
          · exact best x hx cx
        · rename_i less
          cases h
          refine ⟨List.mem_cons_self .., yes, fun x hx cx => ?_⟩
          rcases List.mem_cons.1 hx with rfl | hx
          · simp only [better, decide_eq_false_iff_not]; omega
          · have := best x hx cx
            simp only [better, decide_eq_true_eq, decide_eq_false_iff_not] at *; omega
      · rename_i nobody
        cases h
        refine ⟨List.mem_cons_self .., yes, fun x hx cx => ?_⟩
        rcases List.mem_cons.1 hx with rfl | hx
        · simp only [better, decide_eq_false_iff_not]; omega
        · simp [pick_none counts key rest nobody x hx] at cx
    · obtain ⟨inside, ok, best⟩ := ih b h
      rename_i no
      refine ⟨List.mem_cons_of_mem _ inside, ok, fun x hx cx => ?_⟩
      rcases List.mem_cons.1 hx with rfl | hx
      · exact absurd cx no
      · exact best x hx cx

/-- The channel on the dial, of [hz, planned]: it stands in one within half a width of it, a planned one
first, then the nearest. -/
def nearest (dial width : Int) : List (Int × Bool) → Option (Int × Bool) :=
  pick (fun c => decide (2 * ((c.1 - dial).natAbs : Int) ≤ width)) (fun c => (if c.2 then 0 else 1, (c.1 - dial).natAbs))

/-- A channel the dial stands outside of is never on the card, planned or not. -/
theorem nearest_within (dial width : Int) (l : List (Int × Bool)) (b : Int × Bool) (h : nearest dial width l = some b) :
    2 * ((b.1 - dial).natAbs : Int) ≤ width := of_decide_eq_true (pick_best _ _ l b h).2.1

/-- The channel most on the air, of [duty, level]: the stronger of two alike, and none where none was. -/
def busiest : List (Int × Int) → Option (Int × Int) := pick (fun c => decide (0 < c.1)) (fun c => (-c.1, -c.2))

/-- No channel was on the air longer than the one that is named. -/
theorem busiest_most (l : List (Int × Int)) (b : Int × Int) (h : busiest l = some b) : ∀ c ∈ l, c.1 ≤ b.1 := by
  intro c hc
  obtain ⟨_, ok, best⟩ := pick_best _ _ l b h
  have ok := of_decide_eq_true ok
  by_cases on : 0 < c.1
  · have := best c hc (decide_eq_true on)
    simp only [better, decide_eq_false_iff_not] at this; omega
  · omega

/-- [the channels as hz and planned, the one on the dial] for a dial at 1000 and channels 100 wide -/
def nearestCases : List (List (Int × Bool) × Option (Int × Bool)) :=
  [([], none), ([(949, true), (1051, true)], none), ([(950, true)], some (950, true)),
   ([(1001, false), (1050, true)], some (1050, true)), ([(980, true), (1010, true), (1000, false)], some (1010, true)),
   ([(990, false), (1010, false)], some (990, false)), ([(1010, false), (990, false)], some (1010, false))]
theorem nearest_cases : ∀ c ∈ nearestCases, nearest 1000 100 c.1 = c.2 := by decide

/-- [the channels as duty and level, the busiest] -/
def busiestCases : List (List (Int × Int) × Option (Int × Int)) :=
  [([], none), ([(0, 40), (0, 9)], none), ([(1, 9), (3, 5), (2, 40)], some (3, 5)),
   ([(3, 5), (3, 9), (0, 60)], some (3, 9))]
theorem busiest_cases : ∀ c ∈ busiestCases, busiest c.1 = c.2 := by decide

end Waveglass.Cards
