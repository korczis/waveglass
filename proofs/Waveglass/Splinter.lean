/-! The splinters of a burst and its clock, `whole` and `unit` of `native/rhai/protocol/coding/pairs.rs`.

Noise that stays over the cut for a moment in a gap is a pulse, and it breaks the gap in two. `whole`
gives a run that is too short for any symbol of the record, and the one after it, back to the run
before. Proven here, for every record and every burst:

- `whole_mends`: each run may be broken any number of times. If its first piece is long enough and
  each splinter too short, the burst comes back as it was sent, to the last run.
- `whole_clean`: a burst without a run too short is not touched.
- `never_a_symbol`: what a symbol of the record takes, at any clock it allows, is never too short.
- `pick_alike`, `pick_skips`: the length taken for the unit is one that three pulses share, and a
  shorter one that stands alone is passed over.

Not covered: a pulse as long as a symbol's that noise makes, and a run whose first piece is itself too
short; `whole` gives that piece to the run before. The times are whole numbers here, and floats there. -/
namespace Waveglass.Splinter

/-- The shortest run that is any symbol's: of a pulse (`true`) and of a gap (`false`). -/
abbrev Least := Bool → Int

/-- `whole` after its first run: `b` is the run before, `given` says that the last one was given to it,
    and `on` whether the next one is a pulse. -/
def go (least : Least) : Bool → Bool → Int → List Int → List Int
  | _, _, b, [] => [b]
  | on, given, b, r :: rs =>
    if given = true ∨ r < least on then go least (!on) (!given) (b + r) rs
    else b :: go least (!on) false r rs

/-- `whole`: a burst starts with a pulse, so the run after the first is a gap. -/
def whole (least : Least) : List Int → List Int
  | [] => []
  | r :: rs => go least false false r rs

/-- A run as it was received: its first piece, then each splinter with the piece after it. -/
structure Run where
  first : Int
  broken : List (Int × Int)

/-- The pieces, one after the other. -/
def Run.pieces (r : Run) : List Int := r.first :: r.broken.flatMap fun p => [p.1, p.2]
/-- The run as it was sent: what its pieces last together. -/
def Run.sent (r : Run) : Int := r.broken.foldl (fun n p => n + p.1 + p.2) r.first

/-- Every splinter in a run that is a pulse (`on`) or a gap is too short for the other kind. -/
def Short (least : Least) (on : Bool) (r : Run) : Prop := ∀ p ∈ r.broken, p.1 < least (!on)

/-- The runs after the first: each starts with a piece that is long enough and has splinters only. -/
def Mendable (least : Least) : Bool → List Run → Prop
  | _, [] => True
  | on, r :: rs => least on ≤ r.first ∧ Short least on r ∧ Mendable least (!on) rs

/-- The splinters of one run are given back, and what comes after it is read as if there were none. -/
theorem go_run (least : Least) (on : Bool) (parts : List (Int × Int)) (b : Int) (rest : List Int)
    (h : ∀ p ∈ parts, p.1 < least on) :
    go least on false b (parts.flatMap (fun p => [p.1, p.2]) ++ rest)
      = go least on false (parts.foldl (fun n p => n + p.1 + p.2) b) rest := by
  induction parts generalizing b with
  | nil => rfl
  | cons p ps ih =>
    have hp : p.1 < least on := h p (by simp)
    have := ih (b + p.1 + p.2) (fun q hq => h q (by simp [hq]))
    simpa [go, hp] using this

theorem go_mends (least : Least) (rs : List Run) (on : Bool) (b : Int) (h : Mendable least on rs) :
    go least on false b (rs.flatMap Run.pieces) = b :: rs.map Run.sent := by
  induction rs generalizing on b with
  | nil => rfl
  | cons r rs ih =>
    obtain ⟨long, short, rest⟩ := h
    have no : ¬ r.first < least on := by omega
    have mended := go_run least (!on) r.broken r.first (rs.flatMap Run.pieces) short
    simp only [List.flatMap_cons, Run.pieces, List.cons_append, go, no, Bool.false_eq_true, or_self,
      ite_false, List.map_cons]
    rw [mended, ih (!on) _ rest]
    rfl

/-- However often each run was broken, the burst comes back as it was sent. -/
theorem whole_mends (least : Least) (r : Run) (rs : List Run) (hr : Short least true r)
    (h : Mendable least false rs) :
    whole least ((r :: rs).flatMap Run.pieces) = (r :: rs).map Run.sent := by
  have mended := go_run least false r.broken r.first (rs.flatMap Run.pieces) hr
  simp only [List.flatMap_cons, Run.pieces, List.cons_append, whole, List.map_cons]
  rw [mended, go_mends least rs false _ h]
  rfl

/-- Every run is long enough for its kind. -/
def Clean (least : Least) : Bool → List Int → Prop
  | _, [] => True
  | on, r :: rs => least on ≤ r ∧ Clean least (!on) rs

/-- A burst without a splinter is not touched. -/
theorem whole_clean (least : Least) (r : Int) (rs : List Int) (h : Clean least false rs) :
    whole least (r :: rs) = r :: rs := by
  have all : ∀ (rs : List Int) (on : Bool) (b : Int), Clean least on rs → go least on false b rs = b :: rs := by
    intro rs
    induction rs with
    | nil => intros; rfl
    | cons x xs ih =>
      intro on b h
      have no : ¬ x < least on := by have := h.1; omega
      simp [go, no, ih (!on) x h.2]
  exact all rs false r h

/-- `least` is the record's shortest time `m` at its fastest clock `low` and at the edge of its tolerance
    (`k` parts of a whole). A symbol of `want` units at a clock it allows takes nothing below that. -/
theorem never_a_symbol (m want low unit k x : Nat) (hm : m ≤ want) (hu : low ≤ unit)
    (hx : want * unit * k ≤ x) : ¬ x < m * low * k := by
  have := Nat.mul_le_mul_right k (Nat.mul_le_mul hm hu)
  omega

/-- The unit's length among the pulses in order: the first that the second after it is alike, which is
    less than 1.6 times as long. `none` where no three are, and the code then takes the shortest. -/
def pick : List Int → Option Int
  | s :: b :: c :: rest => if 5 * c < 8 * s then some s else pick (b :: c :: rest)
  | _ => none

/-- What is taken for the unit is a length that three pulses in a row share. -/
theorem pick_alike (on : List Int) (s : Int) (h : pick on = some s) :
    ∃ before b c rest, on = before ++ s :: b :: c :: rest ∧ 5 * c < 8 * s := by
  fun_induction pick on with
  | case1 x b c rest alike =>
    cases h
    exact ⟨[], b, c, rest, rfl, alike⟩
  | case2 x b c rest _ ih =>
    obtain ⟨before, b', c', rest', same, alike⟩ := ih h
    exact ⟨x :: before, b', c', rest', by rw [same]; rfl, alike⟩
  | case3 => cases h

/-- A shorter pulse that no two others are alike says nothing about the unit. -/
theorem pick_skips (s b c : Int) (rest : List Int) (alone : 8 * s ≤ 5 * c) :
    pick (s :: b :: c :: rest) = pick (b :: c :: rest) := by
  have no : ¬ 5 * c < 8 * s := by omega
  rw [pick]; simp only [no, ite_false]

/-- An EV1527 pause of 9300 µs with two splinters in it, and the pulse after it: `least` is 97 µs. -/
example : whole (fun _ => 97) [300, 2000, 60, 3000, 45, 4195, 900, 300] = [300, 9300, 900, 300] := by decide

end Waveglass.Splinter
