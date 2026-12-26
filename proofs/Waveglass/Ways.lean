/-! A caller's connection: the ports tried in `open` and the sound cut in `pump`, both of
native/server/remote.rs. -/
namespace Waveglass.Ways

/-- The `i`-th port tried of `n`, from a first one taken by chance. -/
def tried (first n i : Nat) : Nat := (first % n + i) % n

/-- Every port of the range is tried, wherever it begins, so a free one is found. -/
theorem every_port_is_tried (first n port : Nat) (h : port < n) :
    ∃ i, i < n ∧ tried first n i = port := by
  have hf : first % n < n := Nat.mod_lt _ (by omega)
  by_cases c : first % n ≤ port
  · refine ⟨port - first % n, by omega, ?_⟩
    unfold tried
    rw [show first % n + (port - first % n) = port by omega, Nat.mod_eq_of_lt h]
  · refine ⟨port + n - first % n, by omega, ?_⟩
    unfold tried
    rw [show first % n + (port + n - first % n) = port + n by omega, Nat.add_mod_right,
      Nat.mod_eq_of_lt h]

/-- Bytes sent of those in hand: whole blocks. -/
def whole (block have_ : Nat) : Nat := have_ - have_ % block

/-- Only whole blocks are sent, and less than one waits for the next piece. -/
theorem sound_in_whole_blocks (block have_ : Nat) (h : 0 < block) :
    whole block have_ % block = 0 ∧ have_ - whole block have_ < block := by
  have m := Nat.mod_lt have_ h
  have le := Nat.mod_le have_ block
  unfold whole
  constructor
  · have := Nat.div_add_mod have_ block
    rw [show have_ - have_ % block = block * (have_ / block) by omega, Nat.mul_mod_right]
  · omega

end Waveglass.Ways
