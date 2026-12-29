/-! Values in a sentence, and the sentence they came from: `fill` and `heard` of src/i18n.js. -/
namespace Waveglass.Words

/-- A piece of a message: its own words, or the place of value `i`. -/
inductive Piece where
  | own (text : List Char)
  | value (i : Nat)

/-- A message with its values in place, in one pass: a value that looks like a place stays as it is, and
so does a place without a value. -/
def fill (values : List (List Char)) (message : List Piece) : List Char :=
  message.flatMap fun
    | .own t => t
    | .value i => values.getD (i - 1) s!"\{{i}}".toList

/-- What stands at the place of the value in a sentence said from `before{1}after`, if it was. -/
def hear (before after said : List Char) : Option (List Char) :=
  if before.isPrefixOf said && after.isSuffixOf said && decide (before.length + after.length < said.length)
  then some ((said.drop before.length).take (said.length - before.length - after.length)) else none

def heardIn (before after said : String) : Option String :=
  (hear before.toList after.toList said.toList).map String.ofList

/-- A sentence without a value is said as it stands. -/
theorem plain (values : List (List Char)) (t : List Char) : fill values [.own t] = t := by
  simp [fill]

/-- Said without values, a text with a place in it is that text: a name is never changed by saying it. -/
theorem name_stands (before after : List Char) (i : Nat) :
    fill [] [.own before, .value i, .own after] = before ++ (s!"\{{i}}".toList ++ after) := by
  simp [fill]

/-- What a server says with a value is heard with that very value, whatever is in it. -/
theorem heard_back (before after v : List Char) (h : v ≠ []) :
    hear before after (fill [v] [.own before, .value 1, .own after]) = some v := by
  have p : 0 < v.length := List.length_pos_iff.mpr h
  have e : fill [v] [.own before, .value 1, .own after] = before ++ (v ++ after) := by simp [fill]
  have a : before.isPrefixOf (before ++ (v ++ after)) = true := by simp
  have b : after.isSuffixOf (before ++ (v ++ after)) = true := by
    rw [List.isSuffixOf_iff_suffix, ← List.append_assoc]; exact List.suffix_append ..
  rw [e]
  unfold hear
  rw [a, b]
  simp only [List.length_append, List.drop_left, Bool.true_and]
  rw [ite_eq_left (by simp; omega), show before.length + (v.length + after.length) - before.length - after.length = v.length by omega,
    List.take_left]

/-- And nothing is heard in a sentence that is another one. -/
theorem only_its_own (before after said v : List Char) (h : hear before after said = some v) :
    before <+: said ∧ after <:+ said := by
  unfold hear at h
  split at h
  · next c => simp only [Bool.and_eq_true, List.isPrefixOf_iff_prefix, List.isSuffixOf_iff_suffix] at c; exact c.1
  · simp at h

-- what the page's own code is held to as well (test/guards.mjs)
#guard heardIn "rate must be one of " "" "rate must be one of 1, 2" = some "1, 2"
#guard heardIn "the radio " " is away" "the radio attic is away" = some "attic"
#guard heardIn "the radio " " is away" "the radio  is away" = none
#guard heardIn "the radio " " is away" "the radio {1} is away" = some "{1}"
#guard heardIn "the radio " " is away" "a radio attic is away" = none
#guard heardIn "the radio " " is away" "the radio attic is away now" = none
#guard heardIn "(" ")" "(a.b*c)" = some "a.b*c"
#guard heardIn "the radio " " is away" "the radio is away is away" = some "is away"

end Waveglass.Words
