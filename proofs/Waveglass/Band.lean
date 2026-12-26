/-! The band a tuning is in, and the panels a band has: `at` and `complete` of src/bands.js. -/
namespace Waveglass.Band

/-- A band: its mode, its centre, its lowest and highest edge in Hz, where it says any, whether it is heard,
and the mode it is heard in when somebody listens to a band one looks at. -/
abbrev Band := Nat × Int × Option (Int × Int) × Bool × Option Nat

/-- Is the band the receiver's: in its own mode, or heard in it? -/
def its (mode : Nat) (b : Band) : Bool := b.1 == mode || b.2.2.2.2 == some mode

def holds (hz : Int) (b : Band) : Bool := match b.2.2.1 with
  | some (lo, hi) => decide (lo ≤ hz ∧ hz ≤ hi)
  | none => false

/-- Is its centre in the middle nine tenths of what the radio sees? -/
def inView (freq rate : Int) (b : Band) : Bool := decide (((b.2.1 - freq).natAbs : Int) * 20 < rate * 9)

/-- The bands a receiver may be in: its own, then those nobody can hear, whatever is received. -/
def open_ (bands : List Band) (mode : Nat) : List Band :=
  bands.filter (its mode) ++ bands.filter (fun b => !its mode b && !b.2.2.2.1)

theorem mem_open (bands : List Band) (mode : Nat) (b : Band) :
    b ∈ open_ bands mode ↔ b ∈ bands ∧ (its mode b = true ∨ b.2.2.2.1 = false) := by
  unfold open_
  rw [List.mem_append, List.mem_filter, List.mem_filter]
  by_cases q : its mode b = true <;> simp [q]

/-- The band of a tuning; `listen` is 0 when no channel is on the dial. -/
def at_ (bands : List Band) (mode : Nat) (freq listen rate : Int) : Option Band :=
  ((open_ bands mode).find? (holds (if listen = 0 then freq else listen))).or ((open_ bands mode).find? (inView freq rate))

/-- The answer is one of the bands, the receiver's own or heard by nobody, and it is there: by its
edges or its centre. -/
theorem is_one (bands : List Band) (mode : Nat) (freq listen rate : Int) (b : Band)
    (h : at_ bands mode freq listen rate = some b) :
    b ∈ bands ∧ (its mode b = true ∨ b.2.2.2.1 = false) ∧
      (holds (if listen = 0 then freq else listen) b = true ∨ inView freq rate b = true) := by
  unfold at_ at h
  simp only [Option.or_eq_some_iff] at h
  rcases h with h | ⟨_, h⟩
  all_goals
    have m := (mem_open bands mode b).mp (List.mem_of_find?_eq_some h)
    have f := List.find?_some h
    exact ⟨m.1, m.2, by simp [f]⟩

/-- A channel inside a band's edges is never said to be outside every band, and what is said then holds it:
the edges come before a centre that is only near. -/
theorem edges_first (bands : List Band) (mode : Nat) (freq listen rate : Int) (b : Band)
    (m : b ∈ bands) (e : its mode b = true ∨ b.2.2.2.1 = false) (h : holds (if listen = 0 then freq else listen) b = true) :
    ∃ c, at_ bands mode freq listen rate = some c ∧ holds (if listen = 0 then freq else listen) c = true := by
  have some_ : ((open_ bands mode).find? (holds (if listen = 0 then freq else listen))).isSome := by
    rw [List.find?_isSome]
    exact ⟨b, (mem_open bands mode b).mpr ⟨m, e⟩, h⟩
  obtain ⟨c, hc⟩ := Option.isSome_iff_exists.mp some_
  exact ⟨c, by simp [at_, hc], List.find?_some hc⟩

/-- A band nobody hears never takes the channel from one of the receiver's own that holds it. -/
theorem own_first (bands : List Band) (mode : Nat) (freq listen rate : Int) (b : Band)
    (m : b ∈ bands) (e : its mode b = true) (h : holds (if listen = 0 then freq else listen) b = true) :
    ∃ c, at_ bands mode freq listen rate = some c ∧ its mode c = true := by
  have some_ : ((bands.filter (its mode)).find? (holds (if listen = 0 then freq else listen))).isSome := by
    rw [List.find?_isSome]
    exact ⟨b, List.mem_filter.mpr ⟨m, e⟩, h⟩
  obtain ⟨c, hc⟩ := Option.isSome_iff_exists.mp some_
  have own := List.mem_filter.mp (List.mem_of_find?_eq_some hc)
  exact ⟨c, by simp [at_, open_, List.find?_append, hc], own.2⟩

/-- A band one looks at is the band of the mode it is heard in as well: it comes before every later band of
that mode which holds the channel too, as the frequency plan's does. -/
theorem heard_is_its_own (b : Band) (rest : List Band) (mode : Nat) (freq listen rate : Int)
    (e : b.2.2.2.2 = some mode) (h : holds (if listen = 0 then freq else listen) b = true) :
    at_ (b :: rest) mode freq listen rate = some b := by
  have own : its mode b = true := by simp [its, e]
  simp [at_, open_, own, h]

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

/-- FM broadcast, the airband, PMR446, a band without edges, the aircraft at 1090 MHz, which nobody hears, a view
of 868 MHz heard in PMR446's mode, and the frequency plan's band around it. -/
def seven : List Band := [(0, 98000000, some (87500000, 108000000), true, none), (1, 125000000, some (108000000, 137000000), true, none), (2, 446100000, some (446006250, 446193750), true, none), (2, 433920000, none, true, none), (1, 1090000000, some (1090000000, 1090000000), false, none), (3, 868300000, some (868000000, 868600000), false, some 2), (2, 866500000, some (863000000, 870000000), true, none)]

-- what the page's own code is held to as well (test/guards.mjs)
#guard at_ seven 0 98000000 106700000 8000000 = some (0, 98000000, some (87500000, 108000000), true, none)
#guard at_ seven 0 109000000 106700000 8000000 = some (0, 98000000, some (87500000, 108000000), true, none)
#guard at_ seven 0 200000000 0 8000000 = none
#guard at_ seven 1 105000000 0 8000000 = none
#guard at_ seven 1 108000000 0 2400000 = some (1, 125000000, some (108000000, 137000000), true, none)
#guard at_ seven 2 446100000 446006250 2000000 = some (2, 446100000, some (446006250, 446193750), true, none)
#guard at_ seven 2 446100000 446193750 2000000 = some (2, 446100000, some (446006250, 446193750), true, none)
#guard at_ seven 2 447000000 447100000 8000000 = some (2, 446100000, some (446006250, 446193750), true, none)
#guard at_ seven 2 434000000 434100000 2000000 = some (2, 433920000, none, true, none)
#guard at_ seven 2 436000000 0 2000000 = none
#guard at_ seven 0 1090000000 0 8000000 = some (1, 1090000000, some (1090000000, 1090000000), false, none)
#guard at_ seven 0 1090500000 0 2400000 = some (1, 1090000000, some (1090000000, 1090000000), false, none)
#guard at_ seven 1 1090000000 0 8000000 = some (1, 1090000000, some (1090000000, 1090000000), false, none)
#guard at_ seven 2 868300000 0 2000000 = some (3, 868300000, some (868000000, 868600000), false, some 2)
#guard at_ seven 3 868300000 0 2000000 = some (3, 868300000, some (868000000, 868600000), false, some 2)
#guard at_ seven 0 868300000 0 2000000 = some (3, 868300000, some (868000000, 868600000), false, some 2)
#guard at_ seven 2 864000000 0 2000000 = some (2, 866500000, some (863000000, 870000000), true, none)
#guard at_ seven 3 864000000 0 2000000 = none
#guard panels 9 [] = [9]
#guard panels 9 [3, 1] = [3, 1, 9]
#guard panels 9 [9, 1] = [9, 1]
#guard panels 9 [1, 9, 2] = [1, 9, 2]

end Waveglass.Band
