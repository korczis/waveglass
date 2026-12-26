import Waveglass
/-! What the proven definitions answer, one JSON array a line, for scripts/proven.mjs to hold the
page's own code to: `lake env lean --run Cases.lean`. -/
open Waveglass

def main : IO Unit := do
  let lo := 24000000; let hi := 1766000000
  for (rate, step, guard) in [((2400000 : Int), (100000 : Int), (0 : Int)), (8000000, 100000, 150000), (2000000, 12500, 30000)] do
    let reach := min (rate * 9 / 20) (rate / 2 - 190000)
    for listen in [(24100000 : Int), 99200000, 446006250, 1765900000] do
      for k in List.range 41 do
        let view := Pan.within lo hi ((listen + (k - 20 : Int) * 137000) / 1000 * 1000)
        for down in [false, true] do
          let freq := Pan.centre lo hi guard listen view down
          let at_ := Pan.station lo hi reach step listen freq
          IO.println s!"[\"pan\",{view},{rate},{listen},{lo},{hi},{step},{guard},{if down then -1 else 1},{freq},{at_}]"
  -- the stages of a HackRF and of an RTL-SDR in tenths of a decibel, then climbs of every kind
  for (min, step, steps) in [((0 : Nat), (8 : Nat), (5 : Nat)), (0, 2, 31), (0, 14, 1), (10, 5, 93)] do
    let at_ := (List.range 14).map (AutoGain.level min step steps 13)
    IO.println s!"[\"gain\",{min},{step},{min + steps * step},{at_}]"
  for seed in List.range 200 do
    let noise := fun k => ((seed * 7919 + k * 104729 + seed * k * 31) % 1009 : Nat)
    let seen := (List.range (1 + seed % 14)).map fun k =>
      ((-(90 : Int) + (noise k % (3 + seed % 9) : Nat) + (if k > seed % 11 then 2 * (k - seed % 11 : Nat) else 0),
        -(70 : Int) + (noise (k + 50) % (20 + seed % 60) : Nat)) : Int × Int)
    match AutoGain.climb [] none 0 seen with
    | some (k, why) =>
      IO.println s!"[\"climb\",{seen.map (fun p => [p.1, p.2])},{k},\"{why.said}\"]"
    | none => IO.println s!"[\"climb\",[],null,null]"
  for n in List.range 9 do
    for u in [(0 : Nat), 1, 250, 499, 998, 999] do
      IO.println s!"[\"pause\",{n},{u},{Patience.pause n u}]"
  let mut t := 28800
  for e in "dddccdcccdddddddccccccccccccccccccccccccccccc".toList do
    t := if e == 'd' then Cushion.dry 72000 t else Cushion.calm 28800 t
    IO.println s!"[\"cushion\",\"{e}\",{t},{Cushion.excess 24000 t (t + 24000)},{Cushion.excess 24000 t (t + 24001)}]"
  for n in [(0 : Nat), 1, 127, 128, 300, 16383, 16384, 65536, 4294967295] do
    IO.println s!"[\"varint\",{n},{Flipper.varint n}]"
  for ms in [(0 : Nat), 99, 100, 1000, 10000, 10001, 999999] do
    IO.println s!"[\"hold\",{ms},{Flipper.hold ms}]"
  -- a band against a radio's range: apart, touching, inside, across either end, and one frequency
  for (lo, hi) in [((24000000 : Int), (1766000000 : Int)), (100000000, 446006250), (2400000000, 2400000000)] do
    for (a, b) in [((87500000 : Int), (108000000 : Int)), (446000000, 446200000), (1090000000, 1090000000), (2400000000, 2483500000), (1766000000, 1800000000)] do
      for centre in [a, (a + b) / 2, b + 2000000] do
        let opened := match Bands.opens lo hi a b centre with | some f => toString f | none => "null"
        IO.println s!"[\"band\",{lo},{hi},{a},{b},{centre},\"{(Bands.reach lo hi a b).said}\",{opened}]"
  -- the block of a frequency, at every edge of a small plan and beyond both its ends
  let plan : List Allocations.Span := [⟨9000, 11300⟩, ⟨11300, 14000⟩, ⟨14000, 14001⟩, ⟨14001, 20050⟩]
  let ends := plan.map fun s => [s.lo, s.hi]
  for x in [8999, 9000, 11299, 11300, 13999, 14000, 14001, 20049, 20050, 99999] do
    let found := match Allocations.find x plan with | some i => toString i | none => "null"
    IO.println s!"[\"block\",{ends},{x},{found}]"
