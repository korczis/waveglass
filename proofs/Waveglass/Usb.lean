/-! What src/usb.js sends to the radio and hands to the receiver, in whole Hz, dB and blocks. -/
namespace Waveglass.Usb

/-- A tuning request: whole MHz, then the Hz left over. -/
def split (hz : Nat) : Nat × Nat := (hz / 1000000, hz % 1000000)

/-- The radio puts the two together to the frequency asked for, and each fits its 32 bits. -/
theorem split_whole (hz : Nat) (h : hz ≤ 6000000000) :
    (split hz).1 * 1000000 + (split hz).2 = hz ∧ (split hz).1 < 2 ^ 32 ∧ (split hz).2 < 2 ^ 32 := by
  unfold split; omega

/-- A filter's width goes in two halves of 16 bits. -/
def halves (hz : Nat) : Nat × Nat := (hz % 65536, hz / 65536)
theorem halves_whole (hz : Nat) (h : hz < 2 ^ 32) :
    (halves hz).1 + 65536 * (halves hz).2 = hz ∧ (halves hz).1 < 65536 ∧ (halves hz).2 < 65536 := by
  unfold halves; omega

/-- The MAX2837's filters, in kHz. -/
def filters : List Nat := [1750, 2500, 3500, 5000, 5500, 6000, 7000, 8000, 9000, 10000, 12000, 14000, 15000, 20000, 24000, 28000]

/-- The last of `all` that is not above `khz`, else `f`. -/
def last (khz : Nat) (f : Nat) (all : List Nat) : Nat := all.foldl (fun f v => if v ≤ khz then v else f) f
def filterFor (khz : Nat) : Nat := last khz 1750 filters

theorem last_widest (khz : Nat) (all : List Nat) (f : Nat) (up : all.Pairwise (· < ·)) (lo : ∀ v ∈ all, f ≤ v) :
    (last khz f all = f ∨ last khz f all ∈ all ∧ last khz f all ≤ khz) ∧
      f ≤ last khz f all ∧ ∀ v ∈ all, v ≤ khz → v ≤ last khz f all := by
  induction all generalizing f with
  | nil => simp [last]
  | cons a rest ih =>
    have ⟨ha, hr⟩ := List.pairwise_cons.mp up
    have fa := lo a (List.mem_cons_self ..)
    by_cases h : a ≤ khz
    · have ⟨p, q, r⟩ := ih a hr (fun v m => Nat.le_of_lt (ha v m))
      have e : last khz f (a :: rest) = last khz a rest := by simp [last, h]
      rw [e]
      refine ⟨.inr ?_, by omega, ?_⟩
      · rcases p with p | p
        · rw [p]; exact ⟨List.mem_cons_self .., h⟩
        · exact ⟨List.mem_cons_of_mem _ p.1, p.2⟩
      · intro v m w
        rcases List.mem_cons.mp m with rfl | m
        · exact q
        · exact r v m w
    · have ⟨p, q, r⟩ := ih f hr (fun v m => lo v (List.mem_cons_of_mem _ m))
      have e : last khz f (a :: rest) = last khz f rest := by simp [last, h]
      rw [e]
      refine ⟨?_, q, ?_⟩
      · rcases p with p | p
        · exact .inl p
        · exact .inr ⟨List.mem_cons_of_mem _ p.1, p.2⟩
      · intro v m w
        rcases List.mem_cons.mp m with rfl | m
        · omega
        · exact r v m w

/-- The filter is one the chip has: the widest that is not above what is asked for, or the narrowest of all. -/
theorem filter_widest (khz : Nat) :
    filterFor khz ∈ filters ∧ (1750 ≤ khz → filterFor khz ≤ khz) ∧ ∀ v ∈ filters, v ≤ khz → v ≤ filterFor khz := by
  have ⟨p, _, r⟩ := last_widest khz filters 1750 (by decide) (by decide)
  refine ⟨?_, ?_, r⟩
  · rcases p with p | p
    · unfold filterFor; rw [p]; decide
    · exact p.1
  · intro h
    rcases p with p | p
    · unfold filterFor; rw [p]; exact h
    · exact p.2

/-- A gain on the steps of its stage, which begins at 0. -/
def near (step most db : Int) : Int := max 0 (min most ((2 * db + step) / (2 * step) * step))

/-- The stages of a HackRF. -/
def lna (db : Int) : Int := near 8 40 db
def vga (db : Int) : Int := near 2 62 db

/-- Whatever is asked for, the chip gets a level it has. -/
theorem lna_taken (db : Int) : 0 ≤ lna db ∧ lna db ≤ 40 ∧ lna db % 8 = 0 := by unfold lna near; omega
theorem vga_taken (db : Int) : 0 ≤ vga db ∧ vga db ≤ 62 ∧ vga db % 2 = 0 := by unfold vga near; omega
/-- It is the nearest one, half a step away at most, and a level it has stays as it is. -/
theorem lna_near (db : Int) (h : 0 ≤ db ∧ db ≤ 40) : -4 ≤ lna db - db ∧ lna db - db ≤ 4 := by unfold lna near; omega
theorem vga_near (db : Int) (h : 0 ≤ db ∧ db ≤ 62) : -1 ≤ vga db - db ∧ vga db - db ≤ 1 := by unfold vga near; omega
theorem lna_stays (db : Int) : lna (lna db) = lna db := by unfold lna near; omega
theorem vga_stays (db : Int) : vga (vga db) = vga db := by unfold vga near; omega

/-! The blocks on their way to the receiver: 8 at most, a new one is dropped rather than queued. -/

/-- On their way, handed over, dropped. -/
structure Queue where
  way : Nat
  sent : Nat
  lost : Nat
deriving DecidableEq

/-- `true`: the radio brought a block; `false`: the receiver answered one. -/
def step (q : Queue) : Bool → Queue
  | true => if 8 ≤ q.way then { q with lost := q.lost + 1 } else { q with way := q.way + 1, sent := q.sent + 1 }
  | false => { q with way := q.way - 1 }

def after (l : List Bool) : Queue := l.foldl step ⟨0, 0, 0⟩

/-- A receiver that is slow never has more than eight blocks waiting, and every block the radio brought is
counted: handed over or dropped. -/
theorem bounded (l : List Bool) : (after l).way ≤ 8 ∧ (after l).sent + (after l).lost = l.count true := by
  have go : ∀ (l : List Bool) (q : Queue), q.way ≤ 8 →
      (l.foldl step q).way ≤ 8 ∧ (l.foldl step q).sent + (l.foldl step q).lost = q.sent + q.lost + l.count true := by
    intro l
    induction l with
    | nil => intro q h; exact ⟨h, rfl⟩
    | cons b rest ih =>
      intro q h
      have k : (step q b).way ≤ 8 ∧ (step q b).sent + (step q b).lost = q.sent + q.lost + [b].count true := by
        cases b <;> simp only [step] <;> (try split) <;> simp <;> omega
      have := ih (step q b) k.1
      rw [List.foldl_cons, List.count_cons]
      refine ⟨this.1, ?_⟩
      rw [this.2, k.2]
      simp only [List.count_cons, List.count_nil]; omega
  have := go l ⟨0, 0, 0⟩ (by decide)
  simpa [after] using this

/-- [handed over, dropped] when the radio brings `a` blocks, the receiver answers `b` and the radio brings `c`. -/
def handed (a b c : Nat) : Nat × Nat :=
  let q := after (List.replicate a true ++ List.replicate b false ++ List.replicate c true)
  (q.sent, q.lost)

-- what the page's own code is held to as well (test/guards.mjs)
#guard split 98000000 = (98, 0)
#guard split 446006250 = (446, 6250)
#guard split 1000000 = (1, 0)
#guard split 5999999999 = (5999, 999999)
#guard split 6000000000 = (6000, 0)
#guard halves 6000000 = (36224, 91)
#guard halves 1750000 = (46064, 26)
#guard halves 7000000 = (53184, 106)
#guard filterFor 1000 = 1750
#guard filterFor 1750 = 1750
#guard filterFor 2499 = 1750
#guard filterFor 3000 = 2500
#guard filterFor 6000 = 6000
#guard filterFor 7500 = 7000
#guard filterFor 13999 = 12000
#guard filterFor 99000 = 28000
#guard lna (-9) = 0
#guard lna 3 = 0
#guard lna 4 = 8
#guard lna 19 = 16
#guard lna 20 = 24
#guard lna 40 = 40
#guard lna 99 = 40
#guard vga (-1) = 0
#guard vga 1 = 2
#guard vga 20 = 20
#guard vga 61 = 62
#guard vga 99 = 62
#guard handed 3 0 0 = (3, 0)
#guard handed 8 0 1 = (8, 1)
#guard handed 11 2 4 = (10, 5)
#guard handed 9 8 8 = (16, 1)
#guard handed 1 4 9 = (9, 1)

end Waveglass.Usb
