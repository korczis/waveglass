/-! What src/graph.js computes between the layout and the drawing: connections said together on a
narrow box, the bends of a line, the zoom and the height of the box. -/
namespace Waveglass.Graph

/-- A connection: where from, where to, and what it says. -/
abbrev Line := Nat × Nat × List Nat

def join (e : Line) : List Line → List Line
  | [] => [e]
  | l :: rest => if l.1 = e.1 ∧ l.2.1 = e.2.1 then (l.1, l.2.1, l.2.2 ++ e.2.2) :: rest else l :: join e rest

/-- One line for all the connections of one direction between two cards. -/
def merged (all : List Line) : List Line := all.foldl (fun ls e => join e ls) []

def ends (l : Line) : Nat × Nat := (l.1, l.2.1)

theorem join_ends (e : Line) (ls : List Line) (p : Nat × Nat) :
    p ∈ (join e ls).map ends ↔ p = ends e ∨ p ∈ ls.map ends := by
  induction ls with
  | nil => simp [join]
  | cons l rest ih =>
    unfold join; split
    · next h => simp only [List.map_cons, List.mem_cons, ends]; rw [h.1, h.2]; simp
    · simp only [List.map_cons, List.mem_cons, ih]; grind

theorem join_once (e : Line) (ls : List Line) (h : (ls.map ends).Nodup) : ((join e ls).map ends).Nodup := by
  induction ls with
  | nil => simp [join]
  | cons l rest ih =>
    rw [List.map_cons, List.nodup_cons] at h
    unfold join; split
    · simpa [ends] using h
    · next ne =>
      rw [List.map_cons, List.nodup_cons]
      refine ⟨fun m => ?_, ih h.2⟩
      rcases (join_ends e rest _).1 m with eq | m
      · exact ne (by simpa [ends] using eq)
      · exact h.1 m

/-- No two lines lie on each other. -/
theorem merged_once (all : List Line) : ((merged all).map ends).Nodup := by
  suffices ∀ ls : List Line, (ls.map ends).Nodup → ((all.foldl (fun ls e => join e ls) ls).map ends).Nodup from this [] (by simp)
  induction all with
  | nil => exact fun _ h => h
  | cons e rest ih => exact fun ls h => ih _ (join_once e ls h)

/-- `w` is said on the way from `a` to `b`. -/
def Says (ls : List Line) (a b w : Nat) : Prop := ∃ l ∈ ls, l.1 = a ∧ l.2.1 = b ∧ w ∈ l.2.2

theorem says_cons (l : Line) (ls : List Line) (a b w : Nat) :
    Says (l :: ls) a b w ↔ (l.1 = a ∧ l.2.1 = b ∧ w ∈ l.2.2) ∨ Says ls a b w := by simp [Says]

theorem join_says (e : Line) (ls : List Line) (a b w : Nat) :
    Says (join e ls) a b w ↔ Says ls a b w ∨ (e.1 = a ∧ e.2.1 = b ∧ w ∈ e.2.2) := by
  induction ls with
  | nil => simp [join, Says]
  | cons l rest ih =>
    unfold join; split
    · next h => rw [says_cons, says_cons]; simp only [List.mem_append]; rw [h.1, h.2]; grind
    · rw [says_cons, says_cons, ih]; grind

/-- The lines say what the connections say, each between the same two cards: nothing is lost and
nothing is made up. -/
theorem merged_says (all : List Line) (a b w : Nat) : Says (merged all) a b w ↔ Says all a b w := by
  suffices ∀ ls : List Line, Says (all.foldl (fun ls e => join e ls) ls) a b w ↔ Says ls a b w ∨ Says all a b w by
    simpa [merged, Says] using this []
  induction all with
  | nil => simp [Says]
  | cons e rest ih =>
    intro ls
    rw [List.foldl_cons, ih, join_says, says_cons]; grind

/-! A bend at `(px, py)` from the start of a line that runs to `(dx, dy)`: how far along it stands and
how far beside it. The page divides the first by the length squared and the second by the length. -/

def bend (dx dy px py : Int) : Int × Int := (px * dx + py * dy, py * dx - px * dy)

/-- Cytoscape goes that far along the line and that far beside it, and stands where the layout put the bend. -/
theorem bend_back (dx dy px py : Int) :
    (bend dx dy px py).1 * dx - (bend dx dy px py).2 * dy = (dx * dx + dy * dy) * px ∧
    (bend dx dy px py).1 * dy + (bend dx dy px py).2 * dx = (dx * dx + dy * dy) * py := by
  unfold bend; constructor <;> grind

/-- The zoom asked for, held between the least and the most. -/
def zoom (least most asked : Int) : Int := min most (max least asked)

theorem zoom_held (least most asked : Int) (h : least ≤ most) : least ≤ zoom least most asked ∧ zoom least most asked ≤ most := by
  unfold zoom; omega
theorem zoom_free (least most asked : Int) (h : least ≤ asked ∧ asked ≤ most) : zoom least most asked = asked := by
  unfold zoom; omega

/-! The box of a drawing `w` wide and `h` high in `room` pixels, 12 free on every side: it shrinks to
the width it has and never grows. The scale is a fraction. -/

def scale (room w : Nat) : Nat × Nat := if w ≤ room - 24 then (1, 1) else (room - 24, w)
def height (room w h : Nat) : Nat := (h * (scale room w).1 + (scale room w).2 - 1) / (scale room w).2 + 24

/-- The drawing at that scale is no wider than its room, -/
theorem fits_across (room w : Nat) : w * (scale room w).1 ≤ (room - 24) * (scale room w).2 := by
  unfold scale; split
  · simpa
  · exact Nat.le_of_eq (Nat.mul_comm ..)

/-- no higher than its box, -/
theorem fits_down (room w h : Nat) : h * (scale room w).1 ≤ (height room w h - 24) * (scale room w).2 := by
  have pos : 0 < (scale room w).2 := by unfold scale; split <;> simp; omega
  unfold height; rw [Nat.add_sub_cancel]
  have m := Nat.div_add_mod (h * (scale room w).1 + (scale room w).2 - 1) (scale room w).2
  have l := Nat.mod_lt (h * (scale room w).1 + (scale room w).2 - 1) pos
  rw [Nat.mul_comm] at m; omega

/-- and the box has less than a pixel to spare. -/
theorem no_room_lost (room w h : Nat) : (height room w h - 24) * (scale room w).2 < h * (scale room w).1 + (scale room w).2 := by
  have pos : 0 < (scale room w).2 := by unfold scale; split <;> simp; omega
  unfold height; rw [Nat.add_sub_cancel]
  have := Nat.div_mul_le_self (h * (scale room w).1 + (scale room w).2 - 1) (scale room w).2
  omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard merged [(0, 1, [5]), (1, 0, [6]), (0, 1, [7]), (2, 1, [8]), (0, 1, [9])] = [(0, 1, [5, 7, 9]), (1, 0, [6]), (2, 1, [8])]
#guard merged [(3, 4, [1])] = [(3, 4, [1])]
#guard bend 8 0 2 3 = (16, 24)
#guard bend 3 4 0 5 = (20, 15)
#guard bend (-4) 0 (-2) 1 = (8, -4)
#guard bend 0 0 2 3 = (0, 0)
#guard zoom 20 300 125 = 125
#guard zoom 20 300 900 = 300
#guard zoom 20 300 5 = 20
#guard height 824 400 301 = 325
#guard height 324 400 301 = 250
#guard height 324 300 301 = 325

end Waveglass.Graph
