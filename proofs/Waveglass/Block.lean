/-! Which samples follow which: `Joint::take` of native/core/block.rs, for one source, without the
bound of a 64-bit number. -/
namespace Waveglass.Block

structure Block where
  epoch : Nat
  first : Nat
  count : Nat
  rate : Nat
  centre : Int

def Block.end_ (b : Block) : Nat := b.first + b.count

inductive Join where
  | next
  | gap (n : Nat)
  | retuned (n : Nat)
  | restarted
  | behind (n : Nat)
deriving DecidableEq

def Join.missing : Join → Nat
  | .gap n => n
  | .retuned n => n
  | _ => 0

def join (a b : Block) : Join :=
  if a.epoch ≠ b.epoch ∨ a.rate ≠ b.rate then .restarted
  else if b.first < a.end_ then .behind (a.end_ - b.first)
  else if a.centre ≠ b.centre then .retuned (b.first - a.end_)
  else if b.first > a.end_ then .gap (b.first - a.end_)
  else .next

/-- State is kept over exactly one kind of joint: the next sample of the same tuning. -/
theorem next_iff (a b : Block) :
    join a b = .next ↔ a.epoch = b.epoch ∧ a.rate = b.rate ∧ a.centre = b.centre ∧ b.first = a.end_ := by
  unfold join
  repeat' split
  all_goals simp_all
  all_goals omega

/-- A gap is never empty, and it is exactly what lies between the two. -/
theorem gap_exact (a b : Block) (n : Nat) (h : join a b = .gap n) : 0 < n ∧ a.end_ + n = b.first := by
  unfold join at h
  repeat' split at h
  all_goals simp_all
  all_goals omega

/-- What is taken within an epoch begins where the last one ended, plus what is missing. -/
theorem taken_exact (a b : Block) (hr : join a b ≠ .restarted) (hb : ∀ n, join a b ≠ .behind n) :
    a.end_ + (join a b).missing = b.first := by
  unfold join at *
  repeat' split at *
  all_goals simp_all [Join.missing]
  all_goals omega

/-- Blocks each taken after the one before, within an epoch. -/
def Taken : Block → List Block → Prop
  | _, [] => True
  | a, b :: rest => join a b ≠ .restarted ∧ (∀ n, join a b ≠ .behind n) ∧ Taken b rest

def received : List Block → Nat
  | [] => 0
  | b :: rest => b.count + received rest

def missing : Block → List Block → Nat
  | _, [] => 0
  | a, b :: rest => (join a b).missing + missing b rest

def last : Block → List Block → Block
  | a, [] => a
  | _, b :: rest => last b rest

/-- No sample is unaccounted for: received and missing make the whole way from the first to the last. -/
theorem all_accounted (a : Block) (bs : List Block) (h : Taken a bs) :
    a.end_ + received bs + missing a bs = (last a bs).end_ := by
  induction bs generalizing a with
  | nil => simp [received, missing, last]
  | cons b rest ih =>
    obtain ⟨hr, hb, ht⟩ := h
    have step := taken_exact a b hr hb
    have rest_ := ih b ht
    simp only [received, missing, last]
    simp only [Block.end_] at *
    omega

end Waveglass.Block
