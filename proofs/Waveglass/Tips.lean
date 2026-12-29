/-! Where a tip stands: `place` of src/tips.js, in half pixels, so that a middle is a whole number. -/
namespace Waveglass.Tips

def gap : Int := 16

/-- The left edge of a tip `w` wide, for a control at `x` that is `cw` wide. `cw` and `w` are even. -/
def left (inner x cw w : Int) : Int := max gap (min (inner - w - gap) (x + cw / 2 - w / 2))
/-- The upper edge of a tip `h` high, for a control from `top` to `bottom`. -/
def upper (inner top bottom h : Int) : Int :=
  if bottom + gap + h > inner then max gap (top - gap - h) else bottom + gap

/-- It never begins past an edge, and ends inside the window whenever it fits into it. -/
theorem across (inner x cw w : Int) :
    gap ≤ left inner x cw w ∧ (w + 2 * gap ≤ inner → left inner x cw w + w ≤ inner - gap) := by
  unfold left gap; omega

/-- It stands in the middle of its control where there is room on both sides. -/
theorem in_the_middle (inner x cw w : Int) (a : gap ≤ x + cw / 2 - w / 2) (b : x + cw / 2 - w / 2 + w ≤ inner - gap) :
    left inner x cw w = x + cw / 2 - w / 2 := by
  unfold left gap at *; omega

/-- Where there is room under the control or over it, the tip is whole in the window and leaves its
control free. -/
theorem beside_its_control (inner top bottom h : Int) (o : top ≤ bottom) (t : 0 ≤ top)
    (room : bottom + gap + h ≤ inner ∨ gap ≤ top - gap - h) (c : top ≤ inner) :
    let y := upper inner top bottom h
    0 ≤ y ∧ y + h ≤ inner ∧ (bottom < y ∨ y + h < top) := by
  unfold upper gap at *
  dsimp only
  split <;> omega

-- what the page's own code is held to as well (test/guards.mjs)
#guard left 780 100 60 200 = 30
#guard left 780 0 60 200 = 16
#guard left 780 700 60 200 = 564
#guard left 780 700 60 900 = 16
#guard left 2560 1000 88 300 = 894
#guard upper 1600 100 188 60 = 204
#guard upper 1600 1500 1588 60 = 1424
#guard upper 1600 1448 1524 60 = 1540
#guard upper 1600 1449 1525 60 = 1373
#guard upper 1600 10 1590 60 = 16

end Waveglass.Tips
