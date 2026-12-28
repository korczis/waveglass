/-
Which samples of a radio that was just told another frequency are surely of that frequency (native/core/settle.rs).

The reads after the setting are pairs: how many samples came so far, and how many the radio can have made since. `old`
of them were made before the setting; a radio makes no more than its rate gives, so what came is at most old + made.
-/
namespace Settle

/-- The most that may be old, after these reads: the driver's buffer, or what came too fast to be new. -/
def most (buffer : Nat) (reads : List (Nat × Nat)) : Nat := reads.foldl (fun m r => max m (r.1 - r.2)) buffer

/-- Sample number `k` is given out. -/
def given (buffer settles : Nat) (reads : List (Nat × Nat)) (k : Nat) : Prop := most buffer reads + settles ≤ k

theorem buffer_le (reads : List (Nat × Nat)) (b : Nat) : b ≤ most b reads := by
  induction reads generalizing b with
  | nil => simp [most]
  | cons r rs ih =>
    have := ih (max b (r.1 - r.2))
    simp only [most, List.foldl_cons] at this ⊢
    omega

theorem haste_le (reads : List (Nat × Nat)) (b : Nat) (r : Nat × Nat) (h : r ∈ reads) : r.1 - r.2 ≤ most b reads := by
  induction reads generalizing b with
  | nil => cases h
  | cons x rs ih =>
    simp only [most, List.foldl_cons]
    cases h with
    | head => have := buffer_le rs (max b (r.1 - r.2)); simp only [most] at this; omega
    | tail _ t => exact ih _ t

/-- What is given out was made when the radio had settled, if no more was old than the buffer being filled, or if
one read showed how much more it was: the radio had made `settles` samples since the setting before it. -/
theorem nothing_old_is_given (buffer settles old k : Nat) (reads : List (Nat × Nat))
    (h : old ≤ buffer ∨ ∃ r ∈ reads, old ≤ r.1 - r.2) (g : given buffer settles reads k) : settles ≤ k - old := by
  unfold given at g
  rcases h with h | ⟨r, hr, h⟩
  · have := buffer_le reads buffer; omega
  · have := haste_le reads buffer r hr; omega

/-- And no more is passed over than that: a radio is never taken for hastier than it was. -/
theorem no_more_than_that (buffer old : Nat) (reads : List (Nat × Nat)) (h : ∀ r ∈ reads, r.1 ≤ old + r.2) :
    most buffer reads ≤ max buffer old := by
  induction reads generalizing buffer with
  | nil => simp only [most, List.foldl_nil]; omega
  | cons r rs ih =>
    have one := h r (List.mem_cons_self ..)
    have rest := ih (max buffer (r.1 - r.2)) (fun x hx => h x (List.mem_cons_of_mem _ hx))
    simp only [most, List.foldl_cons] at rest ⊢
    omega

#guard most 131072 [(131072, 120000), (262144, 240000)] + 240000 = 371072
#guard most 131072 [(262144, 2000), (524288, 2000), (557056, 34768)] + 240000 = 762288

end Settle
