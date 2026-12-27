/-! When lines of the spectrum are a row: `off`, `onRaster` and `isRow` of src/even-row.js, in whole Hz. -/
namespace Waveglass.EvenRow

/-- How far `x` is from the nearest place of a row that starts at `start` with `d` between places. -/
def off (start d x : Int) : Int := min ((x - start) % d) (d - (x - start) % d)

/-- Lines stand as channels of a raster do, all shifted alike. -/
def onRaster (r tol first : Int) (xs : List Int) : Bool := xs.all (fun x => decide (off first r x ≤ tol))

/-- The places from the first line to the last. -/
def places (d tol first last : Int) : Int := (last - first + tol) / d + 1

/-- The lines a row needs `among` so many: one more for every six of them, since chance makes longer rows of more
lines, and more where the places stand close, since strangers fit those oftener. -/
def needed (d tol : Int) (among : Nat) : Nat :=
  if 20 * tol ≤ d then max 5 (4 + (among + 5) / 6) else max 7 (5 + (among + 5) / 6)

/-- Enough lines, few places empty, and no raster. -/
def isRow (d tol first last : Int) (rasters xs : List Int) (among : Nat) : Bool :=
  decide (needed d tol among ≤ xs.length) && decide (4 * places d tol first last ≤ 5 * (xs.length : Int)) &&
    !rasters.any (fun r => onRaster r tol first xs)

/-- What is marked: the lines that fit the row, without those outside `keep`, when they are one. -/
def marked (start d tol first last : Int) (keep : Int → Bool) (rasters xs : List Int) : List Int :=
  if isRow d tol first last rasters ((xs.filter (fun x => decide (off start d x ≤ tol))).filter keep) xs.length
  then (xs.filter (fun x => decide (off start d x ≤ tol))).filter keep else []

/-- Every marked line fits the stated spacing within the tolerance, and is one of the lines seen. -/
theorem marked_fits (start d tol first last x : Int) (keep : Int → Bool) (rasters xs : List Int)
    (h : x ∈ marked start d tol first last keep rasters xs) : off start d x ≤ tol ∧ x ∈ xs := by
  unfold marked at h
  split at h
  · simp only [List.mem_filter, decide_eq_true_eq] at h
    exact ⟨h.1.2, h.1.1⟩
  · simp at h

/-- Fewer than five lines are never marked: what is marked is nothing, or five at least. -/
theorem marked_is_none_or_five (start d tol first last : Int) (keep : Int → Bool) (rasters xs : List Int) :
    marked start d tol first last keep rasters xs = [] ∨
      5 ≤ (marked start d tol first last keep rasters xs).length := by
  unfold marked
  split
  · rename_i h
    simp only [isRow, Bool.and_eq_true, decide_eq_true_eq] at h
    have five : 5 ≤ needed d tol xs.length := by unfold needed; split <;> omega
    exact Or.inr (Nat.le_trans five h.1.1)
  · exact Or.inl rfl

/-- A lone carrier, and any four lines, are never a row. -/
theorem few_are_no_row (d tol first last : Int) (rasters xs : List Int) (among : Nat) (h : xs.length < 5) :
    isRow d tol first last rasters xs among = false := by
  have five : 5 ≤ needed d tol among := by unfold needed; split <;> omega
  unfold isRow
  rw [decide_eq_false (by omega)]
  simp

/-- Closer than twenty tolerances, six lines are no row either. -/
theorem close_needs_seven (d tol first last : Int) (rasters xs : List Int) (among : Nat) (hd : d < 20 * tol)
    (h : xs.length < 7) : isRow d tol first last rasters xs among = false := by
  have seven : 7 ≤ needed d tol among := by unfold needed; split <;> omega
  unfold isRow
  rw [decide_eq_false (by omega)]
  simp

/-- More lines in view never ask for fewer: what is no row among some is none among more. -/
theorem needed_grows (d tol : Int) {few many : Nat} (h : few ≤ many) : needed d tol few ≤ needed d tol many := by
  unfold needed
  split <;> omega

/-- Among many a row needs more than a sixth of them, whatever its spacing: 42 lines never have one of ten. -/
theorem crowd_needs_more (d tol first last : Int) (rasters xs : List Int) (among : Nat)
    (h : 6 * xs.length < 24 + among) : isRow d tol first last rasters xs among = false := by
  have more : xs.length < needed d tol among := by unfold needed; split <;> omega
  unfold isRow
  rw [decide_eq_false (by omega)]
  simp

/-- Lines that follow a raster are never a row, however many and however even they are. -/
theorem raster_is_no_row (d tol first last r : Int) (rasters xs : List Int) (among : Nat) (hr : r ∈ rasters)
    (h : onRaster r tol first xs = true) : isRow d tol first last rasters xs among = false := by
  have any : rasters.any (fun r => onRaster r tol first xs) = true := List.any_eq_true.mpr ⟨r, hr, h⟩
  unfold isRow
  rw [any]
  simp

/-- Channels exactly on a raster follow it: each is a whole number of steps from the first. -/
theorem channels_follow_their_raster (r tol first : Int) (htol : 0 ≤ tol) (ks : List Int) :
    onRaster r tol first (ks.map (fun k => first + r * k)) = true := by
  unfold onRaster
  rw [List.all_eq_true]
  intro x hx
  obtain ⟨k, _, rfl⟩ := List.mem_map.mp hx
  have e : (first + r * k - first) % r = 0 := by
    rw [show first + r * k - first = r * k by omega]; exact Int.mul_emod_right r k
  apply decide_eq_true
  unfold off
  rw [e]
  omega

/-- A radio that is off by `e` everywhere measures the same distances. -/
theorem off_shift (start d x e : Int) : off (start + e) d (x + e) = off start d x := by
  unfold off
  rw [show x + e - (start + e) = x - start by omega]

/-- So its error changes no answer. -/
theorem error_changes_nothing (d tol first last e : Int) (rasters xs : List Int) (among : Nat) :
    isRow d tol (first + e) (last + e) rasters (xs.map (· + e)) among = isRow d tol first last rasters xs among := by
  have p : places d tol (first + e) (last + e) = places d tol first last := by
    unfold places
    rw [show last + e - (first + e) + tol = last - first + tol by omega]
  have q : ∀ r, onRaster r tol (first + e) (xs.map (· + e)) = onRaster r tol first xs := by
    intro r
    simp [onRaster, List.all_map, Function.comp_def, off_shift]
  simp [isRow, p, q]

end Waveglass.EvenRow
