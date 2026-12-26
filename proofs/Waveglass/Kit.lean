/-! What the panels of a band share: `keyed`, `lasted` and `ago` of src/panels/kit.js. -/
namespace Waveglass.Kit

/-! The rows of a list. What stands up to the row painted last is `done`, what stands after it is
`rest`; a row whose turn it is either stands there already or is put there. -/

/-- One row's turn. -/
def step [DecidableEq α] (s : List α × List α) (x : α) : List α × List α := (s.1 ++ [x], s.2.erase x)

/-- What stands after every item had its turn. -/
def settle [DecidableEq α] (rest items : List α) : List α :=
  let s := items.foldl step ([], rest); s.1 ++ s.2

/-- The rows that had to be put somewhere: those that did not stand where their turn found them. -/
def moved [DecidableEq α] : List α → List α → Nat
  | _, [] => 0
  | rest, x :: items => (if rest.head? = some x then 0 else 1) + moved (rest.erase x) items

theorem turns [DecidableEq α] (items did rest : List α) :
    items.foldl step (did, rest) = (did ++ items, items.foldl List.erase rest) := by
  induction items generalizing did rest with
  | nil => simp
  | cons x items ih => simp [step, ih]

theorem none_left [DecidableEq α] (items rest : List α) (n : rest.Nodup) (h : ∀ y ∈ rest, y ∈ items) :
    items.foldl List.erase rest = [] := by
  induction items generalizing rest with
  | nil => exact List.eq_nil_iff_forall_not_mem.2 fun y hy => by simpa using h y hy
  | cons x items ih =>
    refine ih _ (n.erase x) fun y hy => ?_
    obtain ⟨ne, hy⟩ := (List.Nodup.mem_erase_iff n).1 hy
    exact (List.mem_cons.1 (h y hy)).resolve_left ne

/-- Once the rows nobody wants are gone, the list stands exactly as asked for, whatever stood there. -/
theorem in_order [DecidableEq α] (rest items : List α) (n : rest.Nodup) (h : ∀ y ∈ rest, y ∈ items) :
    settle rest items = items := by
  simp [settle, turns, none_left items rest n h]

/-- Rows that keep their order are not touched: nothing under a pointer moves. Rows that left do not
change that, since they are gone before the first turn. -/
theorem still [DecidableEq α] (items : List α) : moved items items = 0 := by
  induction items with
  | nil => rfl
  | cons x items ih => simp [moved, ih]

/-! How long: a count and its unit in ms, a tenth of a second, a second or a minute. -/

def lasted (ms : Nat) : Nat × Nat :=
  if ms < 10000 then ((ms + 50) / 100, 100) else if ms < 60000 then ((ms + 500) / 1000, 1000) else ((ms + 30000) / 60000, 60000)

/-- What is said is never further from what was than half of the unit it is said in. -/
theorem lasted_near (ms : Nat) :
    (lasted ms).1 * (lasted ms).2 ≤ ms + (lasted ms).2 / 2 ∧ ms ≤ (lasted ms).1 * (lasted ms).2 + (lasted ms).2 / 2 := by
  unfold lasted; split
  · dsimp only; omega
  · split <;> dsimp only <;> omega

/-- Since when, in whole seconds: a clock that runs behind says now, never a time to come. -/
def since (ms : Int) : Nat := (max 0 ((ms + 500) / 1000 * 1000)).toNat

theorem since_near (ms : Int) (h : 0 ≤ ms) : (since ms : Int) ≤ ms + 500 ∧ ms < since ms + 500 := by
  unfold since; omega

theorem since_ahead (ms : Int) (h : ms ≤ 0) : since ms = 0 := by unfold since; omega

/-- [ms, the count, its unit], answered alike by the page's code in test/panels.test.mjs. -/
def lastedCases : List (Nat × Nat × Nat) :=
  [(0, 0, 100), (149, 1, 100), (151, 2, 100), (9940, 99, 100), (9960, 100, 100), (10000, 10, 1000),
   (10499, 10, 1000), (10500, 11, 1000), (59499, 59, 1000), (59999, 60, 1000), (60000, 1, 60000),
   (89999, 1, 60000), (90000, 2, 60000), (7200000, 120, 60000)]
theorem lasted_cases : ∀ c ∈ lastedCases, lasted c.1 = c.2 := by decide

/-- [ms, the ms that are said], answered alike by the page's code in test/panels.test.mjs. -/
def sinceCases : List (Int × Nat) :=
  [(-5000, 0), (-501, 0), (0, 0), (499, 0), (500, 1000), (1499, 1000), (1500, 2000), (61000, 61000)]
theorem since_cases : ∀ c ∈ sinceCases, since c.1 = c.2 := by decide

end Waveglass.Kit
