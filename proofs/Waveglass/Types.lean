/-! How a type of radio can be connected here: `ways` and `first` of src/gear/types.js. A way is named by
its kind, and `usable` says whether the page can take it (the module gives the reason where it cannot). -/
namespace Waveglass.Types

inductive Kind where
  | browser (api : Nat)
  | server
  | address
deriving DecidableEq

structure Way where
  kind : Kind
  usable : Bool
deriving DecidableEq

/-- What the page is told: which protocols it has code for, which APIs the browser has, and the server. -/
structure Here where
  speaks : Nat → Nat → Bool
  has : Nat → Bool
  serves : Bool

/-- A record's part for a browser: the name of the code, and the API it goes over. -/
structure Entry where
  code : Nat
  api : Nat

def ofEntry (h : Here) (e : Entry) : Way := ⟨.browser e.api, h.speaks e.code e.api && h.has e.api⟩

/-- The ways of a record: `radio` says that a server can run it. -/
def ways (h : Here) (entries : List Entry) (radio : Bool) : List Way :=
  entries.map (ofEntry h) ++ if radio then [⟨.server, h.serves⟩, ⟨.address, true⟩] else []

def first (l : List Way) : Option Way := l.find? (·.usable)

/-- What is offered first is one of the ways, and can be used. -/
theorem first_is_usable {l : List Way} {w : Way} (h : first l = some w) : w ∈ l ∧ w.usable = true :=
  ⟨List.mem_of_find?_eq_some h, List.find?_some h⟩

/-- Nothing is offered only when nothing can be used. -/
theorem none_means_none {l : List Way} (h : first l = none) : ∀ w ∈ l, w.usable = false := by
  intro w hw
  simpa using List.find?_eq_none.mp h w hw

/-- A radio can always be connected somehow, in whatever browser and with no server of the page's own. -/
theorem a_radio_has_a_way (h : Here) (entries : List Entry) : (first (ways h entries true)).isSome = true := by
  cases f : first (ways h entries true) with
  | some _ => rfl
  | none => exact absurd (none_means_none f ⟨.address, true⟩ (by simp [ways])) (by simp)

/-- A record alone opens no device: a way over a browser's API can be used only with the page's own code for it. -/
theorem a_record_is_no_code {h : Here} {entries : List Entry} {radio : Bool} {w : Way} {api : Nat}
    (hw : w ∈ ways h entries radio) (hk : w.kind = .browser api) (hu : w.usable = true) :
    ∃ e ∈ entries, e.api = api ∧ h.speaks e.code e.api = true ∧ h.has e.api = true := by
  rcases List.mem_append.mp hw with m | m
  · obtain ⟨e, he, rfl⟩ := List.mem_map.mp m
    simp only [ofEntry, Kind.browser.injEq, Bool.and_eq_true] at hk hu
    exact ⟨e, he, hk, hu.1, hu.2⟩
  · cases radio <;> simp at m
    rcases m with rfl | rfl <;> cases hk

end Waveglass.Types
