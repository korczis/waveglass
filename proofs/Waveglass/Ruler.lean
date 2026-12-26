/-! A band's mark on the ruler of the whole spectrum: `fitted` of src/finder.js, in thousandths of its
length. A narrow band is drawn wider than it is, and still where it is. -/
namespace Waveglass.Ruler

def width (least a b : Nat) : Nat := max least (b - a)
def start (length least a b : Nat) : Nat :=
  min (a - (width least a b - (b - a)) / 2) (length - width least a b)

/-- No mark leaves the ruler. -/
theorem inside (length least a b : Nat) (hl : least ≤ length) (hb : b ≤ length) :
    start length least a b + width least a b ≤ length := by
  unfold start width; omega

/-- A mark holds all of its band, however narrow. -/
theorem holds (length least a b : Nat) (hab : a ≤ b) (hb : b ≤ length) :
    start length least a b ≤ a ∧ b ≤ start length least a b + width least a b := by
  unfold start width; omega

/-- A band that is wide enough is drawn as it is. -/
theorem exact (length least a b : Nat) (hab : a ≤ b) (hb : b ≤ length) (hw : least ≤ b - a) :
    start length least a b = a ∧ width least a b = b - a := by
  unfold start width; omega

/-- Of two bands, the lower one is drawn lower: its middle is never past the other's, but for one
thousandth of rounding. -/
theorem ordered (length least a b c d : Nat) (hac : a ≤ c) (hbd : b ≤ d) (hab : a ≤ b) (hcd : c ≤ d)
    (hd : d ≤ length) (hl : least ≤ length) :
    2 * start length least a b + width least a b ≤ 2 * start length least c d + width least c d + 1 := by
  unfold start width; omega

end Waveglass.Ruler
