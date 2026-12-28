/-! What a driver of one's own may not hide: `sound` and `honest` of native/rhai/driver.rs, and the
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

/-- What a record it stands on guards by its setting, the own record guards by one of the settings they guard it with. -/
def bySetting (known own : List Switch) : Bool :=
  own.all fun s => !(known.any fun k => k.powers && decide (k.setting.key = s.setting.key)) ||
    (s.powers && known.any fun k => k.powers && decide (s.setting = k.setting))

/-- And the id of a guarded switch is one of a guarded switch, whatever it sets: a server elsewhere is sent the id. -/
def byId (known own : List Switch) : Bool :=
  own.all fun s => !(known.any fun k => k.powers && decide (k.id = s.id)) || s.powers

def honest (known own : List Switch) : Bool := byId known own && bySetting known own

/-- The guard: whether turning the switch `id` on needs the admin key. -/
def asksKey (record : List Switch) (id : Nat) : Bool := record.any fun s => s.powers && s.id = id

/-- Whatever an accepted driver calls it, a switch that any record it stands on guards needs the key, writes
what a guarded one writes, and is off until somebody with the key turns it on. -/
theorem guarded_stays_guarded {known own : List Switch} (h : honest known own = true) (d : sound own = true)
    {s : Switch} (hs : s ∈ own) (hk : ∃ k ∈ known, k.powers = true ∧ k.setting.key = s.setting.key) :
    asksKey own s.id = true ∧ s.default = false ∧ ∃ k ∈ known, k.powers = true ∧ s.setting = k.setting := by
  have hh := List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).2 s hs
  have dd := List.all_eq_true.mp d s hs
  obtain ⟨k, km, kp, kk⟩ := hk
  have guarded : (known.any fun k => k.powers && decide (k.setting.key = s.setting.key)) = true :=
    List.any_eq_true.mpr ⟨k, km, by simp [kp, kk]⟩
  rw [guarded] at hh
  simp only [Bool.not_true, Bool.false_or, Bool.and_eq_true] at hh
  obtain ⟨k', km', e⟩ := List.any_eq_true.mp hh.2
  simp only [Bool.and_eq_true, decide_eq_true_eq] at e
  refine ⟨List.any_eq_true.mpr ⟨s, hs, by simp [hh.1]⟩, ?_, k', km', e.1, e.2⟩
  simpa [hh.1] using dd

/-- A switch by the id of a guarded one says that it powers the antenna, needs the key, and is off. -/
theorem guarded_id_stays_guarded {known own : List Switch} (h : honest known own = true) (d : sound own = true)
    {s : Switch} (hs : s ∈ own) (hk : ∃ k ∈ known, k.powers = true ∧ k.id = s.id) :
    s.powers = true ∧ asksKey own s.id = true ∧ s.default = false := by
  have hh := List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).1 s hs
  have dd := List.all_eq_true.mp d s hs
  obtain ⟨k, km, kp, kk⟩ := hk
  have guarded : (known.any fun k => k.powers && decide (k.id = s.id)) = true :=
    List.any_eq_true.mpr ⟨k, km, by simp [kp, kk]⟩
  rw [guarded] at hh
  simp only [Bool.not_true, Bool.false_or] at hh
  exact ⟨hh, List.any_eq_true.mpr ⟨s, hs, by simp [hh]⟩, by simpa [hh] using dd⟩

/-- A default the check accepts is one of the steps a slider can stand on. -/
def onStep (min max step default : Int) : Bool := !(default < min || default > max || (default - min) % step != 0)

theorem a_default_is_a_step {min max step default : Int} (h : onStep min max step default = true) :
    ∃ n : Int, default = min + step * n ∧ min ≤ default ∧ default ≤ max := by
  simp only [onStep, Bool.not_eq_true', Bool.or_eq_false_iff, decide_eq_false_iff_not, Int.not_lt, bne_eq_false_iff_eq, gt_iff_lt] at h
  obtain ⟨⟨lo, hi⟩, m⟩ := h
  exact ⟨(default - min) / step, by have := Int.mul_ediv_add_emod (default - min) step; omega, lo, hi⟩

end Waveglass.Drivers
