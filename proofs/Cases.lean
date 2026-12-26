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
  for n in List.range 10 do
    IO.println s!"[\"stay\",{n},{Steady.stay 15000 n}]"
  for was in [(0 : Int), 7, 30] do
    for k in List.range 13 do
      let now := was + (k : Int) - 6
      IO.println s!"[\"still\",3,{was},{now},{Order.hold 3 was now}]"
  for n in [(0 : Nat), 1, 127, 128, 300, 16383, 16384, 65536, 4294967295] do
    IO.println s!"[\"varint\",{n},{Flipper.varint n}]"
  for ms in [(0 : Nat), 99, 100, 1000, 10000, 10001, 999999] do
    IO.println s!"[\"hold\",{ms},{Flipper.hold ms}]"
  -- a setting's value, in its own whole units
  for (lo, width, step) in [((0 : Int), (40 : Int), (8 : Int)), (-10, 25, 7), (5, 1, 1), (-100, 300, 100)] do
    for k in List.range 60 do
      let v := lo - 20 + (k : Int) * 7
      IO.println s!"[\"snap\",{lo},{lo + width},{step},{v},{Params.snap lo width step v}]"
  -- a band's mark on the ruler
  for least in [(1 : Nat), 14, 60] do
    for a in List.range 21 do
      for w in [(0 : Nat), 3, 14, 15, 200] do
        let (from_, to_) := (a * 50, Nat.min 1000 (a * 50 + w))
        IO.println s!"[\"mark\",1000,{least},{from_},{to_},{Ruler.start 1000 least from_ to_},{Ruler.width least from_ to_}]"
  -- settings that need others: the place of the needed one, and whether it holds a value that is needed
  for seed in List.range 200 do
    let mut x := seed * 6151 + 1
    let mut l : List Params.Need := []
    for _ in List.range (1 + seed % 9) do
      x := x * 48271 % 2147483647
      l := l ++ [if x % 4 == 0 then none else some (x / 4 % 10, x / 40 % 4 != 0)]
    let needs := l.map fun n => match n with | none => "null" | some (p, met) => s!"[{p},{met}]"
    IO.println s!"[\"needs\",[{String.intercalate "," needs}],{Params.allowed l}]"
  -- runs of any events over three devices, two of which give a spectrum: what is left after each run
  for seed in List.range 300 do
    let mut s := Gear.start
    let mut said : List String := []
    let mut x := seed * 7919 + 1
    for _ in List.range 25 do
      x := x * 48271 % 2147483647
      let id := x % 3
      let (word, e) := ([("seen", Gear.Event.seen id (id < 2)), ("unseen", .unseen id), ("open", .open id), ("trying", .trying id), ("opened", .opened id),
        ("lost", .lost id), ("failed", .failed id), ("closed", .closed id), ("show", .show id), ("tick", .tick)] : List (String × Gear.Event)).getD (x / 3 % 10) ("tick", .tick)
      said := said ++ [s!"[\"{word}\",{id}]"]
      s := Gear.step s e
    let phases := (List.range 3).map fun i => match s.device i with
      | none => "-" | some d => match d.phase with | .idle => "idle" | .opening n => s!"opening{n}" | .on => "on" | .lost => "lost" | .failed => "failed"
    let current := match s.current with | none => "-" | some i => toString i
    IO.println s!"[\"gear\",[{String.intercalate "," said}],\"{String.intercalate " " (phases ++ [current])}\"]"
