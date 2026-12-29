/-! What the page remembers: src/board.js. Keys and values are numbers here; `ok` is the check each key
has in the contract and `start` its default, which passes it. -/
namespace Waveglass.Board

structure Contract where
  ok : Nat → Nat → Bool
  start : Nat → Nat
  starts_ok : ∀ k, ok k (start k) = true

/-- What was kept, key by key. -/
abbrev Kept := Nat → Option Nat

def get (c : Contract) (b : Kept) (k : Nat) : Nat := (b k).getD (c.start k)

/-- What an earlier visit left, without what the contract no longer takes. -/
def load (c : Contract) (b : Kept) : Kept := fun k => (b k).filter (c.ok k)

/-- A value its key refuses changes nothing. -/
def set (c : Contract) (b : Kept) (k v : Nat) : Kept := if c.ok k v then fun j => if j = k then some v else b j else b

def after (c : Contract) (b : Kept) (writes : List (Nat × Nat)) : Kept := writes.foldl (fun b w => set c b w.1 w.2) b

theorem set_ok (c : Contract) (b : Kept) (k v : Nat) (h : ∀ j, c.ok j (get c b j) = true) (j : Nat) :
    c.ok j (get c (set c b k v) j) = true := by
  unfold set; split
  · next ok =>
    unfold get; by_cases e : j = k
    · subst e; simpa using ok
    · have := h j; unfold get at this; simpa [e] using this
  · exact h j

/-- Whatever an earlier visit left and whatever was written since, every component reads a value that
passes the check of its key. -/
theorem always_ok (c : Contract) (left : Kept) (writes : List (Nat × Nat)) (k : Nat) :
    c.ok k (get c (after c (load c left) writes) k) = true := by
  have first : ∀ j, c.ok j (get c (load c left) j) = true := by
    intro j; unfold get load
    rcases left j with _ | v
    · simpa using c.starts_ok j
    · by_cases h : c.ok j v = true
      · simp [Option.filter, h]
      · simpa [Option.filter, h] using c.starts_ok j
  suffices ∀ b : Kept, (∀ j, c.ok j (get c b j) = true) → c.ok k (get c (after c b writes) k) = true from this _ first
  induction writes with
  | nil => exact fun b h => h k
  | cons w rest ih => exact fun b h => ih _ (set_ok c b w.1 w.2 h)

/-- What was written is read, and nothing else moved. -/
theorem set_get (c : Contract) (b : Kept) (k v : Nat) (h : c.ok k v = true) :
    get c (set c b k v) k = v ∧ ∀ j, j ≠ k → get c (set c b k v) j = get c b j := by
  constructor
  · simp [get, set, h]
  · intro j ne; simp [get, set, h, ne]

/-- The volume (key 0, in hundredths), the squelch (1) and the folded pane (2). -/
def page : Contract where
  ok k v := match k with | 0 => decide (v ≤ 150) | 1 => decide (v ≤ 40) | _ => decide (v ≤ 1)
  start k := if k = 0 then 80 else 0
  starts_ok k := by match k with | 0 => decide | 1 => decide | _ + 2 => simp

/-- The three of them, read after what was left and what was written. -/
def reads (left writes : List (Nat × Nat)) : List Nat :=
  [0, 1, 2].map (get page (after page (load page fun k => (left.find? (·.1 == k)).map (·.2)) writes))

-- what the page's own code is held to as well (test/guards.mjs)
#guard reads [] [] = [80, 0, 0]
#guard reads [(0, 30), (1, 7), (2, 1)] [] = [30, 7, 1]
#guard reads [(0, 151), (1, 41), (2, 1)] [] = [80, 0, 1]
#guard reads [(0, 30)] [(0, 200), (1, 12), (1, 99)] = [30, 12, 0]
#guard reads [(1, 41)] [(1, 40), (0, 0), (2, 1), (2, 0)] = [0, 40, 0]

end Waveglass.Board
