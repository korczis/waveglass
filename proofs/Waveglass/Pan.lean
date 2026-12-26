/-! Moving along the band: `along` of src/pan.js, in whole Hz.

`ceilTo a s` is `Math.ceil(a / s) * s` and `floorTo a s` is `Math.floor(a / s) * s`. -/
namespace Waveglass.Pan

def ceilTo (a s : Int) : Int := a + (-a) % s
def floorTo (a s : Int) : Int := a - a % s
def within (lo hi x : Int) : Int := max lo (min hi x)

/-- Where the radio is tuned: the view, or past the station when that is nearer than the guard. -/
def centre (lo hi guard listen view : Int) (down : Bool) : Int :=
  if view - listen < guard ∧ listen - view < guard then
    within lo hi (if down then listen - guard else listen + guard)
  else view

/-- The station: where it was while the receiver reaches it, else taken along on the grid. -/
def station (lo hi reach step listen freq : Int) : Int :=
  within lo hi
    (if freq - listen > reach then ceilTo (freq - reach) step
     else if listen - freq > reach then floorTo (freq + reach) step
     else listen)

theorem within_bounds (lo hi x : Int) (h : lo ≤ hi) :
    lo ≤ within lo hi x ∧ within lo hi x ≤ hi := by
  unfold within; omega

theorem ceilTo_on_grid (a s : Int) : ceilTo a s % s = 0 := by
  unfold ceilTo
  rw [Int.add_emod, Int.emod_emod, ← Int.add_emod, Int.add_right_neg, Int.zero_emod]

theorem floorTo_on_grid (a s : Int) : floorTo a s % s = 0 := by
  unfold floorTo
  rw [Int.sub_emod, Int.emod_emod, ← Int.sub_emod, Int.sub_self, Int.zero_emod]

/-- The radio is never asked for a frequency it does not have. -/
theorem centre_in_range (lo hi guard listen view : Int) (down : Bool)
    (h : lo ≤ view ∧ view ≤ hi) :
    lo ≤ centre lo hi guard listen view down ∧ centre lo hi guard listen view down ≤ hi := by
  unfold centre
  split
  · exact within_bounds lo hi _ (by omega)
  · exact h

/-- What the server refuses never leaves the page: the station stays within the receiver's reach. -/
theorem station_in_reach (lo hi reach step listen freq : Int)
    (hs : 0 < step) (hr : step ≤ 2 * reach) (h : lo ≤ freq ∧ freq ≤ hi) :
    station lo hi reach step listen freq - freq ≤ reach ∧
    freq - station lo hi reach step listen freq ≤ reach := by
  have h1 := Int.emod_nonneg (-(freq - reach)) (by omega : step ≠ 0)
  have h2 := Int.emod_lt_of_pos (-(freq - reach)) hs
  have h3 := Int.emod_nonneg (freq + reach) (by omega : step ≠ 0)
  have h4 := Int.emod_lt_of_pos (freq + reach) hs
  unfold station within ceilTo floorTo
  split
  · omega
  · split <;> omega

/-- A station the receiver still reaches is not touched. -/
theorem station_stays (lo hi reach step listen freq : Int)
    (hl : lo ≤ listen ∧ listen ≤ hi) (h : freq - listen ≤ reach ∧ listen - freq ≤ reach) :
    station lo hi reach step listen freq = listen := by
  unfold station within
  rw [ite_eq_right (by omega), ite_eq_right (by omega)]
  omega

/-- Off the radio's own spike, wherever the range leaves room for it. -/
theorem centre_off_spike (lo hi guard listen view : Int) (down : Bool)
    (hlo : lo ≤ listen - guard) (hhi : listen + guard ≤ hi) :
    let c := centre lo hi guard listen view down
    guard ≤ c - listen ∨ guard ≤ listen - c := by
  simp only [centre, within]
  split
  · cases down <;> simp <;> omega
  · omega

/-- The centre a station is asked for with: the one wanted, or the nearest that reaches it. -/
def placed (lo hi reach listen freq : Int) : Int :=
  within lo hi (max (listen - reach) (min (listen + reach) freq))

/-- Whatever centre was wanted, the receiver reaches the station from the one asked for, and the radio has it. -/
theorem placed_reaches (lo hi reach listen freq : Int) (hr : 0 ≤ reach) (h : lo ≤ listen ∧ listen ≤ hi) :
    let c := placed lo hi reach listen freq
    c - listen ≤ reach ∧ listen - c ≤ reach ∧ lo ≤ c ∧ c ≤ hi := by
  simp only [placed, within]; omega

/-- A centre that does already stays. -/
theorem placed_stays (lo hi reach listen freq : Int) (h : lo ≤ freq ∧ freq ≤ hi)
    (k : freq - listen ≤ reach ∧ listen - freq ≤ reach) : placed lo hi reach listen freq = freq := by
  unfold placed within; omega

/-- The centre for a station picked in the view: `centred` of src/pan.js, away from the ends of the range and
before the whole kHz. -/
def centred (far guard listen freq : Int) : Int :=
  if listen - freq > far then listen - far
  else if freq - listen > far then listen + far
  else if listen - freq < guard ∧ freq - listen < guard then
    (if listen < freq then listen + guard else listen - guard)
  else freq

/-- The receiver reaches it, and the radio's own spike is not on it. -/
theorem centred_receives (far guard listen freq : Int) (h : 0 ≤ guard ∧ guard ≤ far) :
    let c := centred far guard listen freq
    (c - listen ≤ far ∧ listen - c ≤ far) ∧ (guard ≤ c - listen ∨ guard ≤ listen - c) := by
  simp only [centred]; split <;> (try split) <;> (try split) <;> (try split) <;> omega

/-- The picture stays under the pointer: a pick inside the view (`half` a span from its centre) moves it by the
guard or by the rim the receiver does not reach, whichever is more, and never further. -/
theorem centred_moves_little (far guard half listen freq : Int) (hg : 0 ≤ guard) (hf : far ≤ half)
    (h : listen - freq ≤ half ∧ freq - listen ≤ half) :
    let c := centred far guard listen freq
    c - freq ≤ max guard (half - far) ∧ freq - c ≤ max guard (half - far) := by
  simp only [centred]; split <;> (try split) <;> (try split) <;> (try split) <;> omega

def accepted (latest ticket : Nat) (dial echo : Int) : Int :=
  if ticket = latest then echo else dial

theorem stale_echo_stays (latest ticket : Nat) (dial echo : Int)
    (h : ticket < latest) : accepted latest ticket dial echo = dial := by
  simp [accepted, Nat.ne_of_lt h]

theorem newest_stays (latest : Nat) (dial applied : Int)
    (older : List (Nat × Int)) (h : ∀ a ∈ older, a.1 < latest) :
    older.foldl (fun x a => accepted latest a.1 x a.2)
      (accepted latest latest dial applied) = applied := by
  simp only [accepted, ↓reduceIte]
  induction older with
  | nil => rfl
  | cons a rest ih =>
    rw [List.foldl_cons, ite_eq_right (Nat.ne_of_lt (h a (by simp)))]
    exact ih (fun b hb => h b (by simp [hb]))

end Waveglass.Pan
