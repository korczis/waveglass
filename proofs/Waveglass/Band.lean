/-! The panels a band has: `complete` of src/bands.js. Which band has a frequency: Modules.lean. -/
namespace Waveglass.Band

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

-- what the page's own code is held to as well (test/guards.mjs)
#guard panels 9 [] = [9]
#guard panels 9 [3, 1] = [3, 1, 9]
#guard panels 9 [9, 1] = [9, 1]
#guard panels 9 [1, 9, 2] = [1, 9, 2]

end Waveglass.Band
