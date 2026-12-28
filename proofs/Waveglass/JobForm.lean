/-
The form of a radio's job (src/job-model.js, src/gear/params.js): which switches it offers, that one field leaves the
others alone, and that a number that is written in a unit of its own is the one that was held.
-/
import Waveglass.Jobs

namespace Waveglass.JobForm

/-- The switches a job's form offers: those that put no voltage on the antenna. -/
def offered (switches : List Bool) : List Bool := switches.filter (!·)

/-- Whatever a reader sets in the form, the job it writes is one no server refuses for a voltage on the antenna. -/
theorem the_form_powers_nothing (switches : List Bool) (said : Bool → Jobs.Said) :
    Jobs.powers ((offered switches).map fun m => ⟨m, said m⟩) = false := by
  simp [Jobs.powers, offered]

/-- A job as what it says at each place. -/
def put (job : String → Option Int) (place : String) (value : Option Int) : String → Option Int :=
  fun at_ => if at_ = place then value else job at_

theorem put_is_read_back (job : String → Option Int) (place : String) (v : Option Int) : put job place v place = v := by
  simp [put]

theorem put_leaves_the_rest (job : String → Option Int) (place other : String) (v : Option Int) (h : other ≠ place) :
    put job place v other = job other := by
  simp [put, h]

/-- How fine a number is written: nine places. -/
def places : Nat := 1000000000

/-- What is held, in the unit it is written in, in units of its last place. -/
def written (scale v : Nat) : Nat := (2 * (v * places) + scale) / (2 * scale)

/-- And what is held of what was written. -/
def typed (scale w : Nat) : Nat := (2 * (w * scale) + places) / (2 * places)

/-- A form that is opened and saved changes no number, in MHz, in hours or in any unit up to 10^9 of what is held. -/
theorem a_number_survives_the_form (scale v : Nat) (h0 : 0 < scale) (h : scale < places) :
    typed scale (written scale v) = v := by
  unfold typed written
  generalize hq : (2 * (v * places) + scale) / (2 * scale) = q
  have pos : 0 < 2 * scale := by omega
  have low : q * (2 * scale) ≤ 2 * (v * places) + scale := by rw [← hq]; exact Nat.div_mul_le_self _ _
  have high : 2 * (v * places) + scale < (q + 1) * (2 * scale) := by
    rw [← hq]; exact (Nat.div_lt_iff_lt_mul pos).mp (Nat.lt_succ_self _)
  have e : q * (2 * scale) = 2 * (q * scale) := by rw [Nat.mul_left_comm]
  have e' : (q + 1) * (2 * scale) = 2 * (q * scale) + 2 * scale := by rw [Nat.add_mul, e, Nat.one_mul]
  have p : 0 < 2 * places := by decide
  have t : v * (2 * places) = 2 * (v * places) := by rw [Nat.mul_left_comm]
  have t' : (v + 1) * (2 * places) = 2 * (v * places) + 2 * places := by rw [Nat.add_mul, t, Nat.one_mul]
  apply Nat.le_antisymm
  · exact Nat.le_of_lt_succ ((Nat.div_lt_iff_lt_mul p).mpr (by rw [Nat.succ_eq_add_one, t']; omega))
  · exact (Nat.le_div_iff_mul_le p).mpr (by rw [t]; omega)

end Waveglass.JobForm
