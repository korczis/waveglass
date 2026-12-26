/-! The gains and switches of a radio in the page's address: `toUrl` and `fromUrl` of src/front-end.js.
A stage is a number here, and so is its value (a switch is 0 or 1). -/
namespace Waveglass.Query

abbrev Query := List (Nat × Int)
def get (q : Query) (id : Nat) : Option Int := q.lookup id
def drop (q : Query) (id : Nat) : Query := q.filter (·.1 != id)
def set (q : Query) (v : Nat × Int) : Query := v :: drop q v.1

/-- What the address says after the radio wrote its `values`; `past` are the stages of radios before it. -/
def toUrl (past : List Nat) (values : Query) (q : Query) : Query := values.foldl set (past.foldl drop q)
/-- What it asks of a radio with the stages `ids`. -/
def fromUrl (ids : List Nat) (q : Query) : List (Option Int) := ids.map (get q)

theorem get_drop (q : Query) (id x : Nat) : get (drop q id) x = if x = id then none else get q x := by
  induction q with
  | nil => simp [get, drop]
  | cons v rest ih =>
    simp only [get, drop] at ih ⊢
    by_cases h : v.1 = id
    · rw [List.filter_cons_of_neg (by simp [h]), ih]
      split
      · rfl
      · next n => rw [List.lookup_cons, show (x == v.1) = false by simp; omega]
    · rw [List.filter_cons_of_pos (by simp [h]), List.lookup_cons, List.lookup_cons, ih]
      split
      · next e => have : x = v.1 := by simpa using e
                  rw [ite_eq_right (by omega)]
      · rfl

theorem get_set (q : Query) (v : Nat × Int) (x : Nat) : get (set q v) x = if x = v.1 then some v.2 else get q x := by
  have := get_drop q v.1 x
  simp only [get, set] at this ⊢
  rw [List.lookup_cons, this]
  by_cases h : x = v.1
  · simp [h]
  · simp [h, show (x == v.1) = false by simpa using h]

theorem others_stand (values : Query) (q : Query) (x : Nat) (h : ∀ v ∈ values, v.1 ≠ x) :
    get (values.foldl set q) x = get q x := by
  induction values generalizing q with
  | nil => rfl
  | cons v rest ih =>
    rw [List.foldl_cons, ih _ fun w m => h w (List.mem_cons_of_mem _ m), get_set,
      ite_eq_right (fun e => h v (List.mem_cons_self ..) e.symm)]

/-- What a radio with the stages `ids` reads once this one wrote its own. -/
def travels (past : List Nat) (values q : Query) (ids : List Nat) : List (Option Int) := fromUrl ids (toUrl past values q)

/-- What a radio writes into the address is what it reads from it. -/
theorem round_trip (past : List Nat) (values q : Query) (d : (values.map (·.1)).Nodup) :
    fromUrl (values.map (·.1)) (toUrl past values q) = values.map (some ·.2) := by
  unfold fromUrl toUrl
  rw [List.map_map]
  apply List.map_congr_left
  intro v m
  generalize past.foldl drop q = q
  simp only [Function.comp]
  induction values generalizing q with
  | nil => simp at m
  | cons w rest ih =>
    simp only [List.map_cons, List.nodup_cons] at d
    rw [List.foldl_cons]
    rcases List.mem_cons.mp m with e | e
    · subst e
      rw [others_stand _ _ _ fun w n e => d.1 (List.mem_map.mpr ⟨w, n, e⟩), get_set, ite_eq_left rfl]
    · exact ih d.2 e _

/-- What an earlier radio wrote, and this one has not, is gone: it is not asked of this one. -/
theorem past_is_gone (past : List Nat) (values q : Query) (x : Nat) (m : x ∈ past) (h : ∀ v ∈ values, v.1 ≠ x) :
    get (toUrl past values q) x = none := by
  unfold toUrl
  rw [others_stand _ _ _ h]
  have gone : ∀ (past : List Nat) (q : Query), get q x = none → get (past.foldl drop q) x = none := by
    intro past
    induction past with
    | nil => exact fun _ h => h
    | cons y rest ih => exact fun q h => ih _ (by rw [get_drop, h]; split <;> rfl)
  induction past generalizing q with
  | nil => simp at m
  | cons y rest ih =>
    rw [List.foldl_cons]
    rcases List.mem_cons.mp m with e | e
    · exact gone rest _ (by rw [get_drop, ite_eq_left e])
    · exact ih _ e

/-- Everything else in the address stands. -/
theorem rest_stands (past : List Nat) (values q : Query) (x : Nat) (n : x ∉ past) (h : ∀ v ∈ values, v.1 ≠ x) :
    get (toUrl past values q) x = get q x := by
  unfold toUrl
  rw [others_stand _ _ _ h]
  induction past generalizing q with
  | nil => rfl
  | cons y rest ih =>
    simp only [List.mem_cons, not_or] at n
    rw [List.foldl_cons, ih _ n.2, get_drop, ite_eq_right n.1]

-- what the page's own code is held to as well (test/guards.mjs)
#guard travels [] [(1, 24), (2, 20), (3, 0)] [(9, 7)] [1, 2, 3, 9] = [some 24, some 20, some 0, some 7]
#guard travels [] [(1, 24), (2, 20), (3, 1)] [(1, 8), (4, 30)] [1, 2, 3, 4] = [some 24, some 20, some 1, some 30]
#guard travels [4, 5] [(1, 24)] [(4, 30), (5, 1), (9, 7)] [1, 4, 5, 9] = [some 24, none, none, some 7]
#guard travels [4, 1] [(1, 16), (2, 0)] [(1, 8), (4, 30)] [1, 2, 4] = [some 16, some 0, none]

end Waveglass.Query
