/-! The frames of native/server/ws.rs: a mask taken off is the data, a length written is the length read,
and an item's place counts what was lost before it. -/
namespace Waveglass.Ws

/-- `unpacked` and its peer do the same: exclusive or, the mask repeated. -/
def mask (key : Nat → BitVec 8) (data : List (BitVec 8)) (at_ : Nat := 0) : List (BitVec 8) :=
  match data with
  | [] => []
  | b :: rest => (b ^^^ key (at_ % 4)) :: mask key rest (at_ + 1)

theorem unmasked (key : Nat → BitVec 8) (data : List (BitVec 8)) (i : Nat) : mask key (mask key data i) i = data := by
  induction data generalizing i with
  | nil => rfl
  | cons b rest ih => simp [mask, ih, BitVec.xor_assoc]

/-- `packed`: the short form, then two bytes, then eight; the longer forms are written big end first. -/
def lengthOf (n : Nat) : Nat × List Nat :=
  if n ≤ 125 then (n, [])
  else if n ≤ 65535 then (126, [n / 256, n % 256])
  else (127, (List.range 8).reverse.map fun i => n / 256 ^ i % 256)

def big (bytes : List Nat) : Nat := bytes.foldl (fun n b => n * 256 + b) 0

def readLength : Nat × List Nat → Nat
  | (126, b) => big b
  | (127, b) => big b
  | (n, _) => n

theorem length_survives (n : Nat) (h : n < 2 ^ 64) : readLength (lengthOf n) = n := by
  unfold lengthOf
  split
  · unfold readLength; split <;> simp_all
  · split
    · simp [readLength, big]; omega
    · simp [readLength, big, List.range, List.range.loop]; omega

/-- One item of a subscription: the bytes lost before it, and its own. -/
structure Item where
  skipped : Nat
  size : Nat

/-- The position each item is sent with, as `carry` counts. -/
def places (at_ : Nat) : List Item → List Nat
  | [] => []
  | i :: rest => (at_ + i.skipped) :: places (at_ + i.skipped + i.size) rest

/-- What the source had made when an item began: everything before it, whoever got it. -/
def made : List Item → Nat
  | [] => 0
  | i :: rest => i.skipped + i.size + made rest

theorem place_counts_the_lost (before : List Item) (i : Item) (at_ : Nat) :
    (places at_ (before ++ [i])).getLast? = some (at_ + made before + i.skipped) := by
  induction before generalizing at_ with
  | nil => simp [places, made]
  | cons b rest ih =>
    have := ih (at_ + b.skipped + b.size)
    have ne : places (at_ + b.skipped + b.size) (rest ++ [i]) ≠ [] := by cases rest <;> simp [places]
    simp only [List.cons_append, places, List.getLast?_cons, this, made, Option.getD_some]
    congr 1; omega

end Waveglass.Ws
