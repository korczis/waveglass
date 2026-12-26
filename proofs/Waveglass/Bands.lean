/-! The band a tuning is in, and the panels a band has: `at` and `complete` of src/bands.js. -/
namespace Waveglass.Bands

/-- A band: its mode, its centre and its lowest and highest edge in Hz, where it says any. -/
abbrev Band := Nat × Int × Option (Int × Int)

def holds (hz : Int) (b : Band) : Bool := match b.2.2 with
  | some (lo, hi) => decide (lo ≤ hz ∧ hz ≤ hi)
  | none => false

/-- Is its centre in the middle nine tenths of what the radio sees? -/
def inView (freq rate : Int) (b : Band) : Bool := decide (((b.2.1 - freq).natAbs : Int) * 20 < rate * 9)

/-- The band of a tuning; `listen` is 0 when no channel is on the dial. -/
def at_ (bands : List Band) (mode : Nat) (freq listen rate : Int) : Option Band :=
  let own := bands.filter (·.1 == mode)
  (own.find? (holds (if listen = 0 then freq else listen))).or (own.find? (inView freq rate))

/-- The answer is one of the bands, in the receiver's own mode, and it is there: by its edges or its centre. -/
theorem is_one (bands : List Band) (mode : Nat) (freq listen rate : Int) (b : Band)
    (h : at_ bands mode freq listen rate = some b) :
    b ∈ bands ∧ b.1 = mode ∧ (holds (if listen = 0 then freq else listen) b = true ∨ inView freq rate b = true) := by
  unfold at_ at h
  simp only [Option.or_eq_some_iff] at h
  rcases h with h | ⟨_, h⟩
  all_goals
    have m := List.mem_filter.mp (List.mem_of_find?_eq_some h)
    have f := List.find?_some h
    exact ⟨m.1, by simpa using m.2, by simp [f]⟩

/-- A channel inside a band's edges is never said to be outside every band, and what is said then holds it:
the edges come before a centre that is only near. -/
theorem edges_first (bands : List Band) (mode : Nat) (freq listen rate : Int) (b : Band)
    (m : b ∈ bands) (e : b.1 = mode) (h : holds (if listen = 0 then freq else listen) b = true) :
    ∃ c, at_ bands mode freq listen rate = some c ∧ holds (if listen = 0 then freq else listen) c = true := by
  have some_ : ((bands.filter (·.1 == mode)).find? (holds (if listen = 0 then freq else listen))).isSome := by
    rw [List.find?_isSome]
    exact ⟨b, List.mem_filter.mpr ⟨m, by simp [e]⟩, h⟩
  obtain ⟨c, hc⟩ := Option.isSome_iff_exists.mp some_
  exact ⟨c, by simp [at_, hc], List.find?_some hc⟩

/-- Every band has the memory, panel `found`, once: at the end unless its script places it. -/
def panels (found : Nat) (own : List Nat) : List Nat := if found ∈ own then own else own ++ [found]

theorem has_memory (found : Nat) (own : List Nat) : found ∈ panels found own := by
  unfold panels; split <;> simp_all

/-- A band completed twice is the band completed once. -/
theorem completed_once (found : Nat) (own : List Nat) : panels found (panels found own) = panels found own := by
  rw [panels, ite_eq_left (has_memory found own)]

theorem named_once (found : Nat) (own : List Nat) (d : own.Nodup) : (panels found own).Nodup := by
  unfold panels; split
  · exact d
  · next h => exact List.nodup_append.mpr ⟨d, by simp, fun a ha b hb => by simp at hb; exact fun e => h (hb ▸ e ▸ ha)⟩

/-- FM broadcast, the airband, PMR446 and a band without edges. -/
def four : List Band := [(0, 98000000, some (87500000, 108000000)), (1, 125000000, some (108000000, 137000000)), (2, 446100000, some (446006250, 446193750)), (2, 433920000, none)]

-- what the page's own code is held to as well (test/guards.mjs)
#guard at_ four 0 98000000 106700000 8000000 = some (0, 98000000, some (87500000, 108000000))
#guard at_ four 0 109000000 106700000 8000000 = some (0, 98000000, some (87500000, 108000000))
#guard at_ four 0 200000000 0 8000000 = none
#guard at_ four 1 105000000 0 8000000 = none
#guard at_ four 1 108000000 0 2400000 = some (1, 125000000, some (108000000, 137000000))
#guard at_ four 2 446100000 446006250 2000000 = some (2, 446100000, some (446006250, 446193750))
#guard at_ four 2 446100000 446193750 2000000 = some (2, 446100000, some (446006250, 446193750))
#guard at_ four 2 447000000 447100000 8000000 = some (2, 446100000, some (446006250, 446193750))
#guard at_ four 2 434000000 434100000 2000000 = some (2, 433920000, none)
#guard at_ four 2 436000000 0 2000000 = none
#guard panels 9 [] = [9]
#guard panels 9 [3, 1] = [3, 1, 9]
#guard panels 9 [9, 1] = [9, 1]
#guard panels 9 [1, 9, 2] = [1, 9, 2]

end Waveglass.Bands
