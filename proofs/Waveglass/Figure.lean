/-! What of a graph's data is drawn for its controls: `topology` and `dag` of src/graph-figure.js.
A connection is where it comes from, where it goes and the ways of running it that have it. -/
namespace Waveglass.Figure

abbrev Line := Nat × Nat × List Nat

/-- The connections of the way chosen. -/
def lines (way : Nat) (all : List Line) : List Line := all.filter fun e => e.2.2.contains way

/-- The cards of the way chosen: those one of its connections touches. -/
def cards (way : Nat) (all : List Line) (nodes : List Nat) : List Nat :=
  nodes.filter fun n => (lines way all).any fun e => e.1 == n || e.2.1 == n

/-- A connection that is drawn has both of its cards, -/
theorem both_ends (way : Nat) (all : List Line) (nodes : List Nat) (e : Line) (h : e ∈ lines way all)
    (a : e.1 ∈ nodes) (b : e.2.1 ∈ nodes) : e.1 ∈ cards way all nodes ∧ e.2.1 ∈ cards way all nodes := by
  constructor <;> refine List.mem_filter.2 ⟨by assumption, List.any_eq_true.2 ⟨e, h, by simp⟩⟩

/-- and no card stands alone: each is the end of a connection drawn. -/
theorem none_alone (way : Nat) (all : List Line) (nodes : List Nat) (n : Nat) (h : n ∈ cards way all nodes) :
    ∃ e ∈ lines way all, e.1 = n ∨ e.2.1 = n := by
  obtain ⟨e, he, hn⟩ := List.any_eq_true.1 (List.mem_filter.1 h).2
  exact ⟨e, he, by simpa using hn⟩

/-- The cards keep the order of the data, which the layout follows. -/
theorem in_order (way : Nat) (all : List Line) (nodes : List Nat) : (cards way all nodes).Sublist nodes :=
  List.filter_sublist

/-- Whether a stage with `modes` is lit on the path chosen; path 0 is every mode. -/
def lit (path : Nat) (modes : List Nat) : Bool := path == 0 || modes.contains path

/-- Every mode at once lights every stage, and no path lights one that it does not. -/
theorem all_lit (path : Nat) (modes : List Nat) : lit 0 modes = true ∧ (lit path modes = true → lit 0 modes = true) := by
  simp [lit]

-- what the page's own code is held to as well (test/guards.mjs)
#guard cards 1 [(0, 1, [1, 2]), (1, 2, [2]), (3, 1, [1])] [3, 2, 1, 0] = [3, 1, 0]
#guard cards 2 [(0, 1, [1, 2]), (1, 2, [2]), (3, 1, [1])] [3, 2, 1, 0] = [2, 1, 0]
#guard cards 3 [(0, 1, [1, 2]), (1, 2, [2])] [0, 1, 2] = []
#guard lit 0 [2] = true
#guard lit 2 [1, 2] = true
#guard lit 3 [1, 2] = false

end Waveglass.Figure
