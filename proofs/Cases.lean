import Waveglass
/-! What the proven definitions answer, one JSON array a line, for scripts/proven.mjs to hold the
page's own code to: `lake env lean --run Cases.lean`. -/
open Waveglass

def main : IO Unit := do
  let lo := 24000000; let hi := 1766000000
  for (rate, step, guard) in [((2400000 : Int), (100000 : Int), (0 : Int)), (8000000, 100000, 150000), (2000000, 12500, 30000)] do
    let reach := rate * 9 / 20
    for listen in [(24100000 : Int), 99200000, 446006250, 1765900000] do
      for k in List.range 41 do
        let view := Pan.within lo hi ((listen + (k - 20 : Int) * 137000) / 1000 * 1000)
        for down in [false, true] do
          let freq := Pan.centre lo hi guard listen view down
          let at_ := Pan.station lo hi reach step listen freq
          IO.println s!"[\"pan\",{view},{rate},{listen},{lo},{hi},{step},{guard},{if down then -1 else 1},{freq},{at_}]"
  let mut t := 14400
  for e in "dddccdcccdddddddccccccccccccccccccccccccccccc".toList do
    t := if e == 'd' then Cushion.dry 72000 t else Cushion.calm 14400 t
    IO.println s!"[\"cushion\",\"{e}\",{t},{Cushion.excess 24000 t (t + 24000)},{Cushion.excess 24000 t (t + 24001)}]"
