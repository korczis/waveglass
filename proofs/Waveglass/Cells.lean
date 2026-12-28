/-! The codings of one clock: `native/rhai/protocol/coding/cells.rs` with the symbols of `manchester.rs` and
`nrz.rs`.

The air is a line of cells, the carrier on or off in each. The encoder groups equal cells into runs, the
decoder makes cells of runs again, looks for the sync and reads the bits after it. Proven here:

- runs and cells are each other's inverse (`expand_group`, `group_expand`);
- a measured run is counted right as long as it is off by no more than the tolerance (`count_near`);
- bits written as cells are the bits read (`decode_encode`), and nothing else is read (`encode_decode`),
  for any two different symbols of one length: Manchester of both polarities and NRZ are instances;
- of a burst of rows, those whose check holds are the rows sent, each once (`burst_read`, `air_read`).

How the models stand to the Rust:

- `group` gives the lengths `chunk_by` gives; the first run is on, and on and off alternate, as in
  `stretches`, where the parity of the index says it.
- `count` is `Line::count` over whole microseconds, a tolerance of whole hundredths of a cell and exact
  arithmetic; the Rust has `f64`, and what its rounding does is outside the model.
- `stretch`, `bitsOf` and `scan` follow `stretches`, `bits` and `rows`. Where the Rust moves an index over a
  stretch, `scan` drops cells from its front, and `fuel` bounds the steps. `holds` says whether the check of a
  row holds. The Rust keeps at most 32 rows whose check does not; the model keeps all.
- `airRuns` is the `runs` of `Line::air` for a cell of whole microseconds.

What the burst theorems ask, and a record has to give: every silence inside a row is shorter than the gap,
which the contract of the records counts, and no place before the sync reads as a row whose check holds. That a
check never holds there by chance is not proven, and cannot be. -/
namespace Waveglass.Cells

/-! ## Runs and cells -/

/-- The lengths of the runs of equal cells, `n` cells of the kind `a` being counted already. -/
def groupFrom (a : Bool) (n : Nat) : List Bool → List Nat
  | [] => [n]
  | b :: cs => if b = a then groupFrom a (n + 1) cs else n :: groupFrom b 1 cs

/-- The lengths of the runs of equal cells: the encoder's `chunk_by`. -/
def group : List Bool → List Nat
  | [] => []
  | a :: cs => groupFrom a 1 cs

/-- The cells of runs that alternate, the first of the kind `on`. -/
def expand (on : Bool) : List Nat → List Bool
  | [] => []
  | n :: ns => List.replicate n on ++ expand (!on) ns

theorem not_of_ne {a b : Bool} (h : ¬ b = a) : b = !a := by revert h; cases a <;> cases b <;> decide

theorem replicate_then (n : Nat) (a : Bool) (cs : List Bool) :
    List.replicate (n + 1) a ++ cs = List.replicate n a ++ a :: cs := by
  rw [List.replicate_succ', List.append_assoc]; rfl

theorem expand_groupFrom (a : Bool) (n : Nat) (cs : List Bool) :
    expand a (groupFrom a n cs) = List.replicate n a ++ cs := by
  induction cs generalizing a n with
  | nil => simp [groupFrom, expand]
  | cons b cs ih =>
    unfold groupFrom
    split
    · next h => subst h; rw [ih, replicate_then]
    · next h => rw [not_of_ne h, expand, ih]; rfl

/-- **Cells grouped into runs and laid out again are the cells.** The first run is of the kind of the first
    cell; the encoder begins at a pulse, so there it is on. -/
theorem expand_group (a : Bool) (cs : List Bool) : expand a (group (a :: cs)) = a :: cs := by
  rw [group, expand_groupFrom]; rfl

theorem groupFrom_replicate (a : Bool) (n m : Nat) (cs : List Bool) :
    groupFrom a n (List.replicate m a ++ cs) = groupFrom a (n + m) cs := by
  induction m generalizing n with
  | zero => rfl
  | succ m ih =>
    rw [List.replicate_succ, List.cons_append, groupFrom, ite_eq_left rfl, ih]
    congr 1; omega

/-- **Runs laid out as cells and grouped again are the runs**, where none is empty. -/
theorem group_expand (on : Bool) (ns : List Nat) (h : ∀ n ∈ ns, 0 < n) : group (expand on ns) = ns := by
  have key : ∀ (ns : List Nat) (on : Bool) (n : Nat), (∀ m ∈ ns, 0 < m) →
      groupFrom on n (expand (!on) ns) = n :: ns := by
    intro ns
    induction ns with
    | nil => intros; rfl
    | cons m ns ih =>
      intro on n h
      obtain ⟨k, rfl⟩ : ∃ k, m = k + 1 := ⟨m - 1, by have := h m (by simp); omega⟩
      have hne : ¬ (!on) = on := by cases on <;> decide
      rw [expand, List.replicate_succ, List.cons_append, groupFrom, ite_eq_right hne,
        groupFrom_replicate, ih (!on) (1 + k) (fun q hq => h q (by simp [hq])), Nat.add_comm]
  cases ns with
  | nil => rfl
  | cons m ns =>
    obtain ⟨k, rfl⟩ : ∃ k, m = k + 1 := ⟨m - 1, by have := h m (by simp); omega⟩
    rw [expand, List.replicate_succ, List.cons_append, group, groupFrom_replicate,
      key ns on (1 + k) (fun q hq => h q (by simp [hq])), Nat.add_comm]

/-! ## How many cells a run is -/

/-- The most cells one run is read as (`MOST`). -/
def most : Nat := 64

/-- How far a run is from `n` cells. -/
def off (cell run n : Nat) : Nat := (run - n * cell) + (n * cell - run)

/-- `Line::count`: the nearest whole number of cells, where the run misses it by no more than the tolerance,
    a hundredth more for each cell, and never more than 45 hundredths. -/
def count (cell tolerance run : Nat) : Option Nat :=
  let n := (2 * run + cell) / (2 * cell)
  if 1 ≤ n ∧ n ≤ most ∧ 100 * off cell run n ≤ min (tolerance + n) 45 * cell then some n else none

/-- **A run within the tolerance of `n` cells is counted as `n`**, and so as no other number. -/
theorem count_near (cell tolerance run n : Nat) (hc : 0 < cell) (h1 : 1 ≤ n) (hm : n ≤ most)
    (h : 100 * off cell run n ≤ min (tolerance + n) 45 * cell) : count cell tolerance run = some n := by
  have hle : min (tolerance + n) 45 * cell ≤ 45 * cell := Nat.mul_le_mul_right _ (Nat.min_le_right _ _)
  have hn : (2 * run + cell) / (2 * cell) = n := by
    have e1 : n * (2 * cell) = 2 * (n * cell) := Nat.mul_left_comm _ _ _
    have e2 : (n + 1) * (2 * cell) = 2 * (n * cell) + 2 * cell := by rw [Nat.add_mul, e1, Nat.one_mul]
    unfold off at h
    apply Nat.div_eq_of_lt_le
    · rw [e1]; omega
    · rw [e2]; omega
  unfold count
  simp only [hn]
  exact ite_eq_left ⟨h1, hm, h⟩

/-- A run of exactly `n` cells is counted as `n`. -/
theorem count_exact (cell tolerance n : Nat) (hc : 0 < cell) (h1 : 1 ≤ n) (hm : n ≤ most) :
    count cell tolerance (n * cell) = some n := by
  apply count_near cell tolerance _ n hc h1 hm
  simp [off]

/-- More cells than `most` are no run at all. -/
theorem count_most (cell tolerance n : Nat) (hc : 0 < cell) (hm : most < n) :
    count cell tolerance (n * cell) = none := by
  have hn : (2 * (n * cell) + cell) / (2 * cell) = n := by
    have e1 : n * (2 * cell) = 2 * (n * cell) := Nat.mul_left_comm _ _ _
    apply Nat.div_eq_of_lt_le
    · rw [e1]; omega
    · rw [Nat.add_mul, e1]; omega
  unfold count
  simp only [hn]
  exact ite_eq_right (by omega)

/-! ## Symbols -/

/-- The cells a zero and a one are: different, of one length, and that not nothing. -/
structure Symbols where
  zero : List Bool
  one : List Bool
  same : zero.length = one.length
  long : 0 < one.length
  differ : zero ≠ one

/-- The cells of one bit. -/
def Symbols.of (S : Symbols) (b : Bool) : List Bool := if b then S.one else S.zero

/-- `Line::cells`: the cells of a row of bits. -/
def Symbols.cells (S : Symbols) (bits : List Bool) : List Bool := bits.flatMap S.of

/-- One pattern read: a one first, then a zero, else no bit. -/
def Symbols.bit (S : Symbols) (c : List Bool) : Option Bool :=
  if c = S.one then some true else if c = S.zero then some false else none

/-- `Line::bits` over `n` patterns: the bits, or none where one pattern is neither symbol. -/
def bitsOf (S : Symbols) : Nat → List Bool → Option (List Bool)
  | 0, _ => some []
  | n + 1, cs =>
    match S.bit (cs.take S.one.length), bitsOf S n (cs.drop S.one.length) with
    | some b, some bs => some (b :: bs)
    | _, _ => none

theorem of_length (S : Symbols) (b : Bool) : (S.of b).length = S.one.length := by
  cases b
  · exact S.same
  · rfl

theorem bit_of (S : Symbols) (b : Bool) : S.bit (S.of b) = some b := by
  cases b
  · simp [Symbols.bit, Symbols.of, S.differ]
  · simp [Symbols.bit, Symbols.of]

theorem of_bit (S : Symbols) (c : List Bool) (b : Bool) (h : S.bit c = some b) : c = S.of b := by
  unfold Symbols.bit at h
  split at h
  · cases h; assumption
  · split at h
    · cases h; assumption
    · cases h

theorem cells_length (S : Symbols) (bits : List Bool) :
    (S.cells bits).length = bits.length * S.one.length := by
  induction bits with
  | nil => simp [Symbols.cells]
  | cons b bs ih =>
    have : S.cells (b :: bs) = S.of b ++ S.cells bs := rfl
    rw [this, List.length_append, of_length, ih, List.length_cons, Nat.add_mul, Nat.one_mul, Nat.add_comm]

/-- Bits written as cells are the bits read, whatever cells follow. -/
theorem decode_then (S : Symbols) (bits rest : List Bool) :
    bitsOf S bits.length (S.cells bits ++ rest) = some bits := by
  induction bits with
  | nil => rfl
  | cons b bs ih =>
    have e : S.cells (b :: bs) ++ rest = S.of b ++ (S.cells bs ++ rest) := by
      rw [← List.append_assoc]; rfl
    rw [e, List.length_cons, bitsOf, ← of_length S b, List.take_left, List.drop_left, bit_of, ih]

/-- **Bits written as cells are the bits read**, for any two different symbols of one length. -/
theorem decode_encode (S : Symbols) (bits : List Bool) :
    bitsOf S bits.length (S.cells bits) = some bits := by
  simpa using decode_then S bits []

/-- **Nothing else is read**: cells that give bits begin with the cells of those bits. -/
theorem encode_decode (S : Symbols) (n : Nat) (cs bits : List Bool) (h : bitsOf S n cs = some bits) :
    bits.length = n ∧ ∃ rest, cs = S.cells bits ++ rest := by
  induction n generalizing cs bits with
  | zero => cases h; exact ⟨rfl, cs, rfl⟩
  | succ n ih =>
    unfold bitsOf at h
    split at h
    · next b bs hb hbs =>
      cases h
      obtain ⟨hl, rest, hr⟩ := ih _ _ hbs
      refine ⟨by rw [List.length_cons, hl], rest, ?_⟩
      rw [← List.take_append_drop S.one.length cs, of_bit S _ _ hb, hr, ← List.append_assoc]
      rfl
    · cases h

/-- Manchester: a one is a pulse and a gap, or with `line.first` "gap" the other way about. -/
def manchester (one : Bool) : Symbols where
  zero := [!one, one]
  one := [one, !one]
  same := rfl
  long := Nat.succ_pos _
  differ := by cases one <;> decide

/-- NRZ: a bit is one cell, a one with the carrier on. -/
def nrz : Symbols where
  zero := [false]
  one := [true]
  same := rfl
  long := by decide
  differ := by decide

/-- Manchester is read back, whichever change is a one. -/
theorem manchester_read (one : Bool) (bits : List Bool) :
    bitsOf (manchester one) bits.length ((manchester one).cells bits) = some bits := decode_encode _ bits

/-- NRZ is read back. -/
theorem nrz_read (bits : List Bool) : bitsOf nrz bits.length (nrz.cells bits) = some bits :=
  decode_encode _ bits

/-- NRZ cells are the bits themselves. -/
theorem nrz_cells (bits : List Bool) : nrz.cells bits = bits := by
  induction bits with
  | nil => rfl
  | cons b bs ih =>
    show nrz.of b ++ nrz.cells bs = _
    rw [ih]; cases b <;> rfl

/-- **Two equal cells are no Manchester bit**, in either polarity: a pair without a change in its middle is
    refused. -/
theorem manchester_refuses (one c : Bool) : (manchester one).bit [c, c] = none := by
  cases one <;> cases c <;> decide

/-! ## The place of a row -/

/-- A row at the front of these cells: the sync, then `n` bits. -/
def rowAt (S : Symbols) (sync : List Bool) (n : Nat) (cs : List Bool) : Option (List Bool) :=
  if S.cells sync <+: cs then bitsOf S n (cs.drop (S.cells sync).length) else none

/-- The loop of `Line::rows` over one stretch: a row whose check holds is passed over whole, else the search
    goes on a cell later, since the sync may have stood in a preamble. -/
def scan (S : Symbols) (holds : List Bool → Bool) (sync : List Bool) (n : Nat) :
    Nat → List Bool → List (List Bool)
  | 0, _ => []
  | fuel + 1, cs =>
    if (S.cells sync).length + n * S.one.length ≤ cs.length then
      match rowAt S sync n cs with
      | some row => row :: scan S holds sync n fuel
          (cs.drop (if holds row then (S.cells sync).length + max (n * S.one.length) 1 else 1))
      | none => scan S holds sync n fuel (cs.drop 1)
    else []

/-- The rows of one stretch. `scan_fuel` says that this many steps are enough. -/
def rowsIn (S : Symbols) (holds : List Bool → Bool) (sync : List Bool) (n : Nat) (cs : List Bool) :
    List (List Bool) :=
  scan S holds sync n (cs.length + 1) cs

/-- The bound on the steps decides nothing: any two that are more than the cells give the same rows. -/
theorem scan_fuel (S : Symbols) (holds : List Bool → Bool) (sync : List Bool) (n : Nat) (hn : 0 < n)
    (f g : Nat) (cs : List Bool) (hf : cs.length < f) (hg : cs.length < g) :
    scan S holds sync n f cs = scan S holds sync n g cs := by
  have hw : 0 < n * S.one.length := Nat.mul_pos hn S.long
  induction f generalizing g cs with
  | zero => omega
  | succ f ih => cases g with
    | zero => omega
    | succ g =>
      unfold scan
      split
      · split
        · next row _ =>
          rw [ih g _ (by rw [List.length_drop]; split <;> omega) (by rw [List.length_drop]; split <;> omega)]
        · exact ih g _ (by rw [List.length_drop]; omega) (by rw [List.length_drop]; omega)
      · rfl

/-- The cells of a frame: the sync and the bits after it. -/
def frame (S : Symbols) (sync bits : List Bool) : List Bool := S.cells sync ++ S.cells bits

theorem frame_length (S : Symbols) (sync bits : List Bool) :
    (frame S sync bits).length = (S.cells sync).length + bits.length * S.one.length := by
  rw [frame, List.length_append, cells_length S bits]

theorem rowAt_frame (S : Symbols) (sync bits rest : List Bool) :
    rowAt S sync bits.length (frame S sync bits ++ rest) = some bits := by
  unfold rowAt frame
  rw [List.append_assoc, ite_eq_left (List.prefix_append _ _), List.drop_left, decode_then]

/-- **No row is invented**: each row found stands in the cells, behind its sync, and has all its bits. -/
theorem scan_sound (S : Symbols) (holds : List Bool → Bool) (sync : List Bool) (n fuel : Nat) (cs row : List Bool)
    (h : row ∈ scan S holds sync n fuel cs) :
    row.length = n ∧ ∃ before after, cs = before ++ (frame S sync row ++ after) := by
  induction fuel generalizing cs with
  | zero => cases h
  | succ fuel ih =>
    have later : ∀ k, row ∈ scan S holds sync n fuel (cs.drop k) →
        row.length = n ∧ ∃ before after, cs = before ++ (frame S sync row ++ after) := by
      intro k hk
      obtain ⟨hl, x, y, he⟩ := ih _ hk
      exact ⟨hl, cs.take k ++ x, y, by rw [List.append_assoc, ← he, List.take_append_drop]⟩
    unfold scan at h
    split at h
    · split at h
      · next r hr =>
        rcases List.mem_cons.mp h with rfl | h
        · unfold rowAt at hr
          split at hr
          · next hp =>
            obtain ⟨t, rfl⟩ := hp
            rw [List.drop_left] at hr
            obtain ⟨hl, rest, rfl⟩ := encode_decode S n _ _ hr
            exact ⟨hl, [], rest, by simp [frame]⟩
          · cases hr
        · exact later _ h
      · exact later _ h
    · cases h

/-- **The sync is found in its place.** Whatever stands before the frame, the sync itself included: where no
    row read there has a check that holds, the first row whose check holds is the row sent, and the search goes on
    behind it. -/
theorem scan_finds (S : Symbols) (holds : List Bool → Bool) (sync bits before after : List Bool) (fuel : Nat)
    (hb : 0 < bits.length) (hh : holds bits = true)
    (first : ∀ k < before.length, ∀ row,
      rowAt S sync bits.length ((before ++ (frame S sync bits ++ after)).drop k) = some row →
        holds row = false) :
    (scan S holds sync bits.length (before.length + (fuel + 1))
        (before ++ (frame S sync bits ++ after))).filter holds
      = bits :: (scan S holds sync bits.length fuel after).filter holds := by
  have hf := frame_length S sync bits
  induction before with
  | nil =>
    have hw : 0 < bits.length * S.one.length := Nat.mul_pos hb S.long
    rw [List.length_nil, Nat.zero_add, List.nil_append, scan,
      ite_eq_left (by rw [List.length_append]; omega), rowAt_frame]
    show List.filter holds (_ :: scan S holds sync _ fuel (List.drop _ _)) = _
    rw [ite_eq_left hh, Nat.max_eq_left hw, ← hf, List.drop_left, List.filter_cons, ite_eq_left hh]
  | cons x before ih =>
    have h0 := first 0 (by simp)
    rw [List.drop_zero] at h0
    have e : (x :: before).length + (fuel + 1) = (before.length + (fuel + 1)) + 1 := by
      rw [List.length_cons]; omega
    have rest := ih (fun k hk => first (k + 1) (by rw [List.length_cons]; omega))
    rw [e, scan, ite_eq_left (by simp only [List.length_append, List.length_cons]; omega)]
    split
    · next row hr =>
      have hn := h0 row hr
      rw [List.filter_cons, ite_eq_right (by simp [hn]), ite_eq_right (by simp [hn])]
      exact rest
    · exact rest

/-- Silence is no row, where the sync has a pulse. -/
theorem scan_silence (S : Symbols) (holds : List Bool → Bool) (sync : List Bool) (n fuel k : Nat)
    (hs : true ∈ S.cells sync) :
    scan S holds sync n fuel (List.replicate k false) = [] := by
  apply List.eq_nil_iff_forall_not_mem.mpr
  intro row h
  obtain ⟨_, x, y, he⟩ := scan_sound S holds sync n fuel _ row h
  have : true ∈ List.replicate k false := by rw [he]; simp [frame, hs]
  simp at this

/-! ## Stretches -/

/-- The silence hidden on each side of a stretch: as many cells as are no silence yet. -/
def hidden (gap : Nat) : List Bool := List.replicate (gap - 1) false

/-- `Line::stretches` over counted runs, `now` being the stretch that is open: a run that is no whole number
    of cells, or a silence of `gap` cells or more, closes it and opens the next. -/
def stretch (gap : Nat) (on : Bool) (now : List Bool) : List (Option Nat) → List (List Bool)
  | [] => [now ++ hidden gap]
  | some n :: runs =>
    if on = true ∨ n < gap then stretch gap (!on) (now ++ List.replicate n on) runs
    else (now ++ hidden gap) :: stretch gap (!on) (hidden gap) runs
  | none :: runs => (now ++ hidden gap) :: stretch gap (!on) (hidden gap) runs

/-- `Line::rows` over counted runs: the rows of every stretch. -/
def rows (S : Symbols) (holds : List Bool → Bool) (gap : Nat) (sync : List Bool) (n : Nat)
    (runs : List (Option Nat)) : List (List Bool) :=
  (stretch gap true (hidden gap) runs).flatMap (rowsIn S holds sync n)

/-- Every run without the carrier is shorter than the gap. -/
def Short (gap : Nat) (on : Bool) : List Nat → Prop
  | [] => True
  | n :: ns => (on = true ∨ n < gap) ∧ Short gap (!on) ns

/-- What closes a stretch: a silence as long as the gap, or a run that is no number of cells. -/
def Closes (gap : Nat) : Option Nat → Prop
  | none => True
  | some n => gap ≤ n

/-- The runs of cells that end in a pulse go into the open stretch, and the run after them is a silence. -/
theorem stretch_group (gap : Nat) (cs : List Bool) (a : Bool) (n : Nat) (now : List Bool)
    (tail : List (Option Nat)) (hend : (a :: cs).getLast? = some true)
    (hs : Short gap a (groupFrom a n cs)) :
    stretch gap a now ((groupFrom a n cs).map some ++ tail)
      = stretch gap false (now ++ (List.replicate n a ++ cs)) tail := by
  induction cs generalizing a n now with
  | nil =>
    have ha : a = true := by simpa using hend
    subst ha
    simp [groupFrom, stretch]
  | cons b cs ih =>
    have hend' : (b :: cs).getLast? = some true := by rwa [List.getLast?_cons_cons] at hend
    unfold groupFrom at hs ⊢
    split at hs
    · next h =>
      subst h
      rw [ite_eq_left rfl, ih b (n + 1) now hend' hs, replicate_then]
    · next h =>
      rw [ite_eq_right h]
      have hb := not_of_ne h
      obtain ⟨h1, h2⟩ := hs
      rw [List.map_cons, List.cons_append, stretch, ite_eq_left h1, ← hb]
      rw [← hb] at h2
      rw [ih b 1 _ hend' h2]
      simp [List.append_assoc]

/-- The counted runs of `repeats` rows of the cells `mid`, with a silence between two of them. -/
def burst (mid : List Bool) (silence : Option Nat) : Nat → List (Option Nat)
  | 0 => []
  | 1 => (group mid).map some
  | n + 2 => (group mid).map some ++ silence :: burst mid silence (n + 1)

/-- A burst falls into as many stretches as it has rows, each with the silence that was hidden about it. -/
theorem stretch_burst (gap : Nat) (mid : List Bool) (silence : Option Nat) (hc : Closes gap silence)
    (h0 : mid.head? = some true) (h1 : mid.getLast? = some true) (hs : Short gap true (group mid))
    (n : Nat) :
    stretch gap true (hidden gap) (burst mid silence (n + 1))
      = List.replicate (n + 1) (hidden gap ++ (mid ++ hidden gap)) := by
  obtain ⟨cs, rfl⟩ : ∃ cs, mid = true :: cs := by
    cases mid with
    | nil => simp at h0
    | cons a cs => exact ⟨cs, by simp at h0; rw [h0]⟩
  induction n with
  | zero =>
    have h := stretch_group gap cs true 1 (hidden gap) [] h1 hs
    rw [List.append_nil] at h
    show stretch gap true _ ((groupFrom true 1 cs).map some) = _
    rw [h]
    simp [stretch]
  | succ n ih =>
    show stretch gap true _ ((groupFrom true 1 cs).map some ++ silence :: burst _ silence (n + 1)) = _
    rw [stretch_group gap cs true 1 _ _ h1 hs, List.replicate_succ (n := n + 1), ← ih]
    cases silence with
    | none => simp [stretch]
    | some s =>
      have : ¬ (false = true ∨ s < gap) := by
        intro h
        rcases h with h | h
        · cases h
        · exact absurd h (Nat.not_lt.mpr hc)
      rw [stretch, ite_eq_right this]
      simp

/-- **Of a burst, the rows whose check holds are the rows that were sent, each once and no other.** The
    frame is `mid` between `i` and `j` cells without the carrier, which the silence about it hides; `mid` begins
    and ends with a pulse.
    Asked are a silence that closes a stretch, no silence as long inside the row (`hs`, `hi`, `hj`), a pulse
    in the sync, that the check of the row sent holds (`hh`), and that none read before the frame does (`first`). -/
theorem burst_read (S : Symbols) (holds : List Bool → Bool) (gap : Nat) (sync bits mid : List Bool) (i j n : Nat)
    (silence : Option Nat) (hc : Closes gap silence) (hb : 0 < bits.length) (hh : holds bits = true)
    (hp : true ∈ S.cells sync)
    (hm : frame S sync bits = List.replicate i false ++ (mid ++ List.replicate j false))
    (h0 : mid.head? = some true) (h1 : mid.getLast? = some true) (hs : Short gap true (group mid))
    (hi : i < gap) (hj : j < gap)
    (first : ∀ k < gap - 1 - i, ∀ row,
      rowAt S sync bits.length ((hidden gap ++ (mid ++ hidden gap)).drop k) = some row → holds row = false) :
    (rows S holds gap sync bits.length (burst mid silence n)).filter holds = List.replicate n bits := by
  cases n with
  | zero =>
    show (rowsIn S holds sync _ (hidden gap ++ hidden gap) ++ []).filter holds = []
    rw [List.append_nil, hidden, List.replicate_append_replicate]
    unfold rowsIn
    rw [scan_silence S holds sync _ _ _ hp]
    rfl
  | succ n =>
    have pad : hidden gap ++ (mid ++ hidden gap) = List.replicate (gap - 1 - i) false
        ++ (frame S sync bits ++ List.replicate (gap - 1 - j) false) := by
      have a : hidden gap = List.replicate (gap - 1 - i) false ++ List.replicate i false := by
        rw [List.replicate_append_replicate, hidden]; congr 1; omega
      have b : hidden gap = List.replicate j false ++ List.replicate (gap - 1 - j) false := by
        rw [List.replicate_append_replicate, hidden]; congr 1; omega
      rw [hm]
      conv => lhs; rw [a]
      conv => lhs; rw [← a, b]
      rw [← b, a]
      simp only [List.append_assoc]
      congr 3
      rw [← a, b]
    have one : (rowsIn S holds sync bits.length (hidden gap ++ (mid ++ hidden gap))).filter holds = [bits] := by
      rw [pad] at first ⊢
      unfold rowsIn
      have hl : (List.replicate (gap - 1 - i) false
          ++ (frame S sync bits ++ List.replicate (gap - 1 - j) false)).length + 1
          = (List.replicate (gap - 1 - i) false).length
            + (((frame S sync bits).length + (gap - 1 - j)) + 1) := by
        simp only [List.length_append, List.length_replicate]; omega
      rw [hl, scan_finds S holds sync bits _ _ _ hb hh (by rw [List.length_replicate]; exact first),
        scan_silence S holds sync _ _ _ hp]
      rfl
    unfold rows
    rw [stretch_burst gap mid silence hc h0 h1 hs n]
    generalize n + 1 = m
    induction m with
    | zero => rfl
    | succ m ih => rw [List.replicate_succ, List.flatMap_cons, List.filter_append, one, ih]; rfl

/-! ## The air -/

/-- The `runs` of `Line::air` in microseconds: the runs of `mid`, and between two rows the gap with the
    `i + j` cells hidden about a row. -/
def airRuns (cell gap i j : Nat) (mid : List Bool) : Nat → List Nat
  | 0 => []
  | 1 => (group mid).map (· * cell)
  | n + 2 => (group mid).map (· * cell) ++ ((gap + i + j) * cell) :: airRuns cell gap i j mid (n + 1)

theorem groupFrom_pos (cs : List Bool) (a : Bool) (n : Nat) (hn : 0 < n) :
    ∀ m ∈ groupFrom a n cs, 0 < m := by
  induction cs generalizing a n with
  | nil => intro m hm; simp [groupFrom] at hm; omega
  | cons b cs ih =>
    intro m hm
    unfold groupFrom at hm
    split at hm
    · exact ih a (n + 1) (by omega) m hm
    · rcases List.mem_cons.mp hm with rfl | hm
      · exact hn
      · exact ih b 1 (by decide) m hm

theorem group_pos (cs : List Bool) : ∀ m ∈ group cs, 0 < m := by
  cases cs with
  | nil => intro m hm; cases hm
  | cons a cs => exact groupFrom_pos cs a 1 (by decide)

/-- **What `air` sends, `rows` reads**: the runs of `n` rows, counted and searched, are the `n` rows. Beside
    what `burst_read` asks, no run of the row is longer than `most` cells. -/
theorem air_read (S : Symbols) (holds : List Bool → Bool) (cell tolerance gap : Nat)
    (sync bits mid : List Bool) (i j n : Nat)
    (hcell : 0 < cell) (hb : 0 < bits.length) (hh : holds bits = true) (hp : true ∈ S.cells sync)
    (hm : frame S sync bits = List.replicate i false ++ (mid ++ List.replicate j false))
    (h0 : mid.head? = some true) (h1 : mid.getLast? = some true) (hs : Short gap true (group mid))
    (hmost : ∀ m ∈ group mid, m ≤ most) (hi : i < gap) (hj : j < gap)
    (first : ∀ k < gap - 1 - i, ∀ row,
      rowAt S sync bits.length ((hidden gap ++ (mid ++ hidden gap)).drop k) = some row → holds row = false) :
    (rows S holds gap sync bits.length ((airRuns cell gap i j mid n).map (count cell tolerance))).filter holds
      = List.replicate n bits := by
  have hrow : ((group mid).map (· * cell)).map (count cell tolerance) = (group mid).map some := by
    rw [List.map_map]
    apply List.map_congr_left
    intro m hmem
    exact count_exact cell tolerance m hcell (group_pos mid m hmem) (hmost m hmem)
  have hc : Closes gap (count cell tolerance ((gap + i + j) * cell)) := by
    by_cases h : gap + i + j ≤ most
    · rw [count_exact cell tolerance _ hcell (by omega) h]; show gap ≤ _; omega
    · rw [count_most cell tolerance _ hcell (by omega)]; trivial
  have he : ∀ n, (airRuns cell gap i j mid n).map (count cell tolerance)
      = burst mid (count cell tolerance ((gap + i + j) * cell)) n := by
    intro n
    induction n using burst.induct with
    | case1 => rfl
    | case2 => exact hrow
    | case3 n ih => rw [airRuns, List.map_append, List.map_cons, hrow, ih]; rfl
  rw [he]
  exact burst_read S holds gap sync bits mid i j n _ hc hb hh hp hm h0 h1 hs hi hj first

/-! ## The models against waveforms written by hand

The waveforms the Rust tests of `nrz.rs` and `manchester.rs` state, which no encoder made. -/

/-- Zeros and ones as bits. -/
def ofDigits (digits : List Nat) : List Bool := digits.map (· == 1)

/-- The sync ad and the bits c639 in NRZ, a cell of 100 microseconds and a gap of 30 cells. -/
theorem nrz_by_hand :
    rows nrz (fun _ => true) 30 (ofDigits [1, 0, 1, 0, 1, 1, 0, 1]) 16
        ([100, 100, 100, 100, 200, 100, 300, 300, 200, 300, 300, 200, 100].map (count 100 25))
      = [ofDigits [1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1]] := by
  decide +kernel

/-- The sync 5 of four bits and the bits ca in Manchester, a cell of 500 microseconds and a gap of 8 cells.
    The first bit of the sync hides its gap in the silence. -/
theorem manchester_by_hand :
    rows (manchester true) (fun _ => true) 8 (ofDigits [0, 1, 0, 1]) 8
        ([1000, 1000, 1000, 500, 500, 500, 500, 1000, 500, 500, 1000, 1000, 1000, 1000, 500].map
          (count 500 30))
      = [ofDigits [1, 1, 0, 0, 1, 0, 1, 0]] := by
  decide +kernel

/-- What `air_read` asks can be met: three rows of that NRZ frame are read as three. -/
theorem air_read_applies :
    let sync := ofDigits [1, 0, 1, 0, 1, 1, 0, 1]
    let bits := ofDigits [1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1]
    (rows nrz (· == bits) 30 sync 16
        ((airRuns 100 30 0 0 (frame nrz sync bits) 3).map (count 100 25))).filter (· == bits)
      = List.replicate 3 bits := by
  intro sync bits
  have none : ∀ k < 29,
      rowAt nrz sync bits.length ((hidden 30 ++ (frame nrz sync bits ++ hidden 30)).drop k) = none := by
    decide +kernel
  exact air_read nrz (· == bits) 100 25 30 sync bits (frame nrz sync bits) 0 0 3 (by decide) (by decide)
    (by decide) (by decide) (by simp) (by decide) (by decide)
    (by simp [sync, bits, ofDigits, frame, Symbols.cells, Symbols.of, nrz, group, groupFrom, Short])
    (by decide) (by decide) (by decide) (fun k hk row h => by rw [none k hk] at h; cases h)

/-- A sync that stands four cells too early hides nothing: the row it gives fails its check, and the row
    sent is still found. A search that passed over every row would have lost it. -/
theorem early_sync_by_hand :
    let sync := ofDigits [1, 0, 1, 0, 1, 1, 0, 1]
    let bits := ofDigits [1, 1, 0, 0, 0, 1, 1, 0]
    let cells := sync ++ (ofDigits [1, 1, 1, 1] ++ frame nrz sync bits)
    (rowsIn nrz (· == bits) sync 8 cells).filter (· == bits) = [bits]
      ∧ bits ∉ rowsIn nrz (fun _ => true) sync 8 cells := by
  decide +kernel

end Waveglass.Cells
