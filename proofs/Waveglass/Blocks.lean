/-! Whole blocks out of a stream that comes in pieces: the I and Q of `net` in src/dsp.js (4 bytes a
sample), the bytes of `int16ToFloat` in src/audio.js (whole frames), and how often a stream that failed
is opened again. -/
namespace Waveglass.Blocks

/-- The part of `n` that is whole blocks. -/
def whole (size n : Nat) : Nat := n / size * size

/-- A piece that arrives after `held`: the whole blocks of both, and what is held for the next. -/
def cut {α} (size : Nat) (held piece : List α) : List α × List α :=
  ((held ++ piece).take (whole size (held ++ piece).length), (held ++ piece).drop (whole size (held ++ piece).length))

/-- A stream of pieces: the blocks each of them completes, and what is held in the end. -/
def run {α} (size : Nat) (held : List α) : List (List α) → List (List α) × List α
  | [] => ([], held)
  | piece :: rest =>
    let next := run size (cut size held piece).2 rest
    ((cut size held piece).1 :: next.1, next.2)

theorem whole_le (size n : Nat) : whole size n ≤ n := Nat.div_mul_le_self n size

/-- Nothing is lost, doubled or put in another order. -/
theorem nothing_lost {α} (size : Nat) (held : List α) (pieces : List (List α)) :
    (run size held pieces).1.flatten ++ (run size held pieces).2 = held ++ pieces.flatten := by
  induction pieces generalizing held with
  | nil => simp [run]
  | cons piece rest ih =>
    simp only [run, List.flatten_cons, List.append_assoc, ih, cut]
    rw [← List.append_assoc, List.take_append_drop, List.append_assoc]

/-- Less than a block is held. -/
theorem held_small {α} (size : Nat) (pos : 0 < size) (held piece : List α) : (cut size held piece).2.length < size := by
  have a := Nat.div_add_mod (held ++ piece).length size
  have b := Nat.mod_lt (held ++ piece).length pos
  simp only [cut, List.length_drop, whole]
  rw [Nat.mul_comm] at a
  omega

/-- How many blocks each piece of so many bytes completes, `held` bytes being there. -/
def counts (size held : Nat) : List Nat → List Nat
  | [] => []
  | n :: rest => (held + n) / size :: counts size ((held + n) % size) rest

theorem lengths {α} (size : Nat) (held : List α) (pieces : List (List α)) :
    (run size held pieces).1.map List.length = (counts size held.length (pieces.map List.length)).map (· * size) := by
  induction pieces generalizing held with
  | nil => rfl
  | cons piece rest ih =>
    have a := Nat.div_add_mod (held.length + piece.length) size
    have b := whole_le size (held.length + piece.length)
    have left : (cut size held piece).2.length = (held.length + piece.length) % size := by
      simp only [cut, List.length_drop, List.length_append, whole]
      rw [Nat.mul_comm] at a; omega
    simp only [run, List.map_cons, counts, ih, left]
    congr 1
    simp only [cut, List.length_take, List.length_append]
    exact Nat.min_eq_left b

theorem run_small {α} (size : Nat) (pos : 0 < size) (held : List α) (pieces : List (List α)) (h : held.length < size) :
    (run size held pieces).2.length < size := by
  induction pieces generalizing held with
  | nil => exact h
  | cons piece rest ih => exact ih _ (held_small size pos held piece)

theorem run_blocks {α} (size : Nat) (held : List α) (pieces : List (List α)) : size ∣ (run size held pieces).1.flatten.length := by
  induction pieces generalizing held with
  | nil => exact ⟨0, rfl⟩
  | cons piece rest ih =>
    simp only [run, List.flatten_cons, List.length_append]
    refine Nat.dvd_add ?_ (ih _)
    simp only [cut, List.length_take, Nat.min_eq_left (whole_le _ _)]
    exact ⟨_, Nat.mul_comm ..⟩

/-- However the network cuts the stream, the blocks are the stream's own: what is received does not
depend on where a piece ended. -/
theorem same_blocks {α} (size : Nat) (pos : 0 < size) (pieces : List (List α)) :
    (run size [] pieces).1.flatten = pieces.flatten.take (whole size pieces.flatten.length) := by
  have all := nothing_lost size [] pieces
  have small := run_small size pos [] pieces pos
  obtain ⟨k, hk⟩ := run_blocks size [] pieces
  rw [List.nil_append] at all
  have len := congrArg List.length all
  rw [List.length_append, hk] at len
  have q : pieces.flatten.length / size = k := by
    rw [← len, Nat.mul_add_div pos, Nat.div_eq_of_lt small, Nat.add_zero]
  rw [whole, q, ← Nat.mul_comm size k, ← hk, ← all, List.take_left']
  rfl

/-! A stream that ended or failed is opened again; each try either brought a block or did not. -/

/-- How many tries there are: it gives up at the first that makes more than `retries` empty ones in a row. -/
def tries (retries failures : Nat) : List Bool → Option Nat
  | [] => none
  | true :: rest => (tries retries 0 rest).map (· + 1)
  | false :: rest => if retries < failures + 1 then some 1 else (tries retries (failures + 1) rest).map (· + 1)

/-- A server that is gone is asked `retries` times more and then no longer. -/
theorem gives_up (retries failures : Nat) (h : failures ≤ retries) (rest : List Bool) :
    tries retries failures (List.replicate (retries + 1 - failures) false ++ rest) = some (retries + 1 - failures) := by
  generalize hk : retries - failures = k
  induction k generalizing failures with
  | zero =>
    have : retries + 1 - failures = 1 := by omega
    rw [this]; simp [tries]; omega
  | succ k ih =>
    have e : retries + 1 - failures = (retries + 1 - (failures + 1)) + 1 := by omega
    rw [e, List.replicate_succ, List.cons_append, tries, ite_eq_right (by omega), ih (failures + 1) (by omega) (by omega)]
    rfl

/-- One that brings a block each time is never given up. -/
theorem goes_on (retries failures n : Nat) : tries retries failures (List.replicate n true) = none := by
  induction n generalizing failures with
  | zero => rfl
  | succ n ih => simp [List.replicate_succ, tries, ih]

/-- A radio's 8-bit sample as a 16-bit one keeps its share of full scale and stays in range. -/
theorem widened (v : Int) (h : -128 ≤ v ∧ v ≤ 127) : -32768 ≤ v * 256 ∧ v * 256 ≤ 32767 := by omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard counts 16000 0 [16000, 16000] = [1, 1]
#guard counts 16000 0 [1, 15998, 2, 48000, 15999] = [0, 0, 1, 3, 1]
#guard counts 16000 0 [15999, 32001, 7] = [0, 3, 0]
#guard counts 16000 0 [40000, 40000] = [2, 3]
#guard counts 4 0 [3, 1, 6, 2, 0, 9] = [0, 1, 1, 1, 0, 2]
#guard counts 4 0 [1, 1, 1, 1] = [0, 0, 0, 1]
#guard tries 2 0 [false, false, false, false] = some 3
#guard tries 2 0 [false, true, false, false, false] = some 5
#guard tries 0 0 [false] = some 1
#guard tries 0 0 [true, true, false] = some 3
#guard tries 1 0 [true, false, true, false, false] = some 5

end Waveglass.Blocks
