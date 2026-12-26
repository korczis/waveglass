/-! A signal's share of the time: `Watch` of native/server/watch.rs and src/watch.js. A frame may show
one signal as several peaks; it counts once a frame. -/
namespace Waveglass.Watch

structure Seen where
  frames : Nat
  last : Nat

/-- One peak of the signal in frame `now`. -/
def sight (now : Nat) (s : Seen) : Seen := if s.last = now then s else ⟨s.frames + 1, now⟩

/-- `peaks` of it in one frame. -/
def frame (now : Nat) : Nat → Seen → Seen
  | 0, s => s
  | n + 1, s => frame now n (sight now s)

/-- What each frame showed of it, from frame `now` on. -/
def watch (now : Nat) : List Nat → Seen → Seen
  | [], s => s
  | p :: rest, s => watch (now + 1) rest (frame now p s)

theorem again (now n : Nat) (s : Seen) (h : s.last = now) : frame now n s = s := by
  induction n with
  | zero => rfl
  | succ n ih => simp [frame, sight, h, ih]

theorem once (now n : Nat) (s : Seen) (h : s.frames ≤ s.last) (l : s.last < now) :
    (frame now n s).frames ≤ (frame now n s).last ∧ (frame now n s).last ≤ now := by
  cases n with
  | zero => exact ⟨h, Nat.le_of_lt l⟩
  | succ n =>
    have e : s.last ≠ now := Nat.ne_of_lt l
    simp only [frame, sight, e, ite_false]
    rw [again now n ⟨s.frames + 1, now⟩ rfl]
    exact ⟨by simp only; omega, Nat.le_refl _⟩

theorem bounded (peaks : List Nat) (now : Nat) (s : Seen) (h : s.frames ≤ s.last) (l : s.last < now) :
    (watch now peaks s).frames + 1 ≤ now + peaks.length := by
  induction peaks generalizing now s with
  | nil => simp only [watch, List.length_nil]; omega
  | cons p rest ih =>
    have o := once now p s h l
    have := ih (now + 1) (frame now p s) o.1 (by omega)
    simp only [watch, List.length_cons]; omega

/-- However many peaks a frame shows of it, a signal is present in at most as many frames as came. -/
theorem never_above_the_whole (peaks : List Nat) : (watch 1 peaks ⟨0, 0⟩).frames ≤ peaks.length := by
  have := bounded peaks 1 ⟨0, 0⟩ (Nat.le_refl _) (by simp)
  omega

end Waveglass.Watch
