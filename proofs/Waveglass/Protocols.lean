/-! Protocols of one's own beside the shipped ones: the loop of `read` in native/server/protocols.rs, which takes a
folder's record or leaves it out, and `usual` of native/rhai/panel.rs, which keeps the parts a device can fill. -/
namespace Waveglass.Protocols

variable {α : Type} {β : Type} [DecidableEq β]

/-- One folder: its record joins those installed when it holds beside them and its name is free. -/
def take (name : α → β) (holds : List α → α → Bool) (all : List α) (r : α) : List α :=
  if name r ∈ all.map name ∨ holds all r = false then all else all ++ [r]

/-- Every folder in turn. -/
def installed (name : α → β) (holds : List α → α → Bool) (shipped own : List α) : List α :=
  own.foldl (take name holds) shipped

theorem take_keeps (name : α → β) (holds : List α → α → Bool) (all : List α) (r : α) :
    all <+: take name holds all r := by
  unfold take; split
  · exact List.prefix_refl _
  · exact List.prefix_append _ _

/-- Whatever stands in the folders, the shipped protocols are all there, first and in their order. -/
theorem shipped_stay (name : α → β) (holds : List α → α → Bool) (shipped own : List α) :
    shipped <+: installed name holds shipped own := by
  unfold installed
  induction own generalizing shipped with
  | nil => exact List.prefix_refl _
  | cons r rest ih => exact (take_keeps name holds shipped r).trans (ih _)

/-- No name is taken twice, so no script of one's own answers for a shipped device. -/
theorem names_stay_single (name : α → β) (holds : List α → α → Bool) (shipped own : List α)
    (h : (shipped.map name).Nodup) : ((installed name holds shipped own).map name).Nodup := by
  unfold installed
  induction own generalizing shipped with
  | nil => exact h
  | cons r rest ih =>
    refine ih _ ?_
    unfold take; split
    · exact h
    · rename_i no
      have free : name r ∉ shipped.map name := fun m => no (Or.inl m)
      rw [List.map_append, List.nodup_append]
      refine ⟨h, by simp, ?_⟩
      intro a ha b hb e
      simp only [List.map_cons, List.map_nil, List.mem_singleton] at hb
      exact free (hb ▸ e ▸ ha)

/-- A panel made for a device from its category's shows nothing the device cannot fill, and asked again is the same. -/
theorem usual_fits (fits : α → Bool) (level : List α) : ∀ p ∈ level.filter fits, fits p = true :=
  fun _ h => (List.mem_filter.mp h).2
theorem usual_twice (fits : α → Bool) (level : List α) : (level.filter fits).filter fits = level.filter fits := by
  simp

end Waveglass.Protocols
