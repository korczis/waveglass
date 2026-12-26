/-! What a driver of one's own may not hide: `sound` and `honest` of native/server/drivers.rs, and the
guard `powers` of front.rs. A setting is its key and what it writes for on and for off. -/
namespace Waveglass.Drivers

structure Setting where
  key : Nat
  on : Nat
  off : Nat
deriving DecidableEq

structure Switch where
  id : Nat
  setting : Setting
  powers : Bool
  default : Bool

/-- No switch that powers the antenna is on by default. -/
def sound (own : List Switch) : Bool := own.all fun s => !(s.powers && s.default)

/-- What the shipped record guards, the own record guards by the same setting. -/
def honest (known own : List Switch) : Bool :=
  own.all fun s => match known.find? (fun k => k.powers && k.setting.key = s.setting.key) with
    | some k => s.powers && decide (s.setting = k.setting)
    | none => true

/-- The guard: whether turning the switch `id` on needs the admin key. -/
def asksKey (record : List Switch) (id : Nat) : Bool := record.any fun s => s.powers && s.id = id

/-- Whatever an accepted driver calls it, the switch the shipped record guards needs the key, writes
what the shipped one writes, and is off until somebody with the key turns it on. -/
theorem guarded_stays_guarded {known own : List Switch} (h : honest known own = true) (d : sound own = true)
    {s : Switch} (hs : s ∈ own) (hk : ∃ k ∈ known, k.powers = true ∧ k.setting.key = s.setting.key) :
    asksKey own s.id = true ∧ s.default = false ∧ ∃ k ∈ known, s.setting = k.setting := by
  have hh := List.all_eq_true.mp h s hs
  have dd := List.all_eq_true.mp d s hs
  obtain ⟨k, km, kp, kk⟩ := hk
  cases f : known.find? (fun k => k.powers && k.setting.key = s.setting.key) with
  | none => exact absurd (List.find?_eq_none.mp f k km) (by simp [kp, kk])
  | some k' =>
    rw [f] at hh
    simp only [Bool.and_eq_true, decide_eq_true_eq] at hh
    refine ⟨List.any_eq_true.mpr ⟨s, hs, by simp [hh.1]⟩, ?_, k', List.mem_of_find?_eq_some f, hh.2⟩
    simpa [hh.1] using dd

/-- A default the check accepts is one of the steps a slider can stand on. -/
def onStep (min max step default : Int) : Bool := !(default < min || default > max || (default - min) % step != 0)

theorem a_default_is_a_step {min max step default : Int} (h : onStep min max step default = true) :
    ∃ n : Int, default = min + step * n ∧ min ≤ default ∧ default ≤ max := by
  simp only [onStep, Bool.not_eq_true', Bool.or_eq_false_iff, decide_eq_false_iff_not, Int.not_lt, bne_eq_false_iff_eq, gt_iff_lt] at h
  obtain ⟨⟨lo, hi⟩, m⟩ := h
  exact ⟨(default - min) / step, by have := Int.mul_ediv_add_emod (default - min) step; omega, lo, hi⟩

end Waveglass.Drivers
