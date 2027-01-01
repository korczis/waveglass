import Waveglass
/-! What the proven definitions answer, one JSON array a line, for scripts/proven.mjs to hold the
page's own code to: `lake env lean --run Cases.lean`. The cases of Rust are kept in
the files RUST_CASES of that script names, which its tests read. -/
open Waveglass

/-- Data words of all kinds: single bits, runs of them, and a walk through the rest. -/
def words : List Nat := (List.range 16).map (2 ^ ·) ++ (List.range 17).map (2 ^ · - 1) ++ (List.range 60).map (· * 40503 % 65536)

def told : Evidence.Use → String
  | .unseen => "0,0"
  | .tooFewLooks k => s!"1,{k}"
  | .quiet u => s!"2,{u}"
  | .heard h _ => s!"3,{h}"

def joined : Block.Join → String
  | .next => "0,0"
  | .gap n => s!"1,{n}"
  | .retuned n => s!"2,{n}"
  | .restarted => "3,0"
  | .behind n => s!"4,{n}"

/-- A value as JSON has it. -/
def valued : Drivers.Value → String
  | .off => "false"
  | .on => "true"
  | .at n => toString n
  | .null => "null"

def word : Option Bool → String
  | none => "null"
  | some b => toString b

/-- What a tuning says of the setting `name`. -/
def sent (name : String) (s : Drivers.Sent) : String :=
  let flat := s.flat.toList.map fun v => s!"\"{name}\":{valued v}"
  let among := s.among.toList.map fun v => s!"\"settings\":\{\"{name}\":{valued v}}"
  "{" ++ String.intercalate "," (flat ++ among) ++ "}"

/-- What a tuning says of the switch `name`. -/
def turned (name : String) (s : Drivers.Sent) : String :=
  let flat := s.flat.toList.map fun v => s!"\"{name}\":{valued v}"
  let among := s.among.toList.map fun v => s!"\"switches\":\{\"{name}\":{valued v}}"
  "{" ++ String.intercalate "," (flat ++ among) ++ "}"

def main : IO Unit := do
  -- who may send a setting that a radio describes itself, and what the page draws of it
  let values : List Drivers.Value := [.off, .on, .at 5, .at 12, .null]
  let says : List Drivers.Sent := ⟨none, none⟩ :: (values.map fun v => ⟨some v, none⟩) ++ (values.map fun v => ⟨none, some v⟩) ++
    [⟨some .off, some .on⟩, ⟨some .on, some .off⟩, ⟨some (.at 5), some (.at 5)⟩, ⟨some (.at 12), some (.at 5)⟩, ⟨some .off, some (.at 5)⟩]
  for (name, gate) in ([("many", .many false), ("many-admin", .many true), ("bridge", .bridge false), ("bridge-power", .bridge true), ("relay", .relay)] : List (String × Drivers.Gate)) do
    -- `biastee` is what the shipped record of the RTL-SDR knows as a switch that powers the antenna
    for (key, said) in ([("feed", none), ("feed", some (none, false)), ("feed", some (some true, false)), ("feed", some (some false, false)), ("biastee", some (some false, true)), ("biastee", some (none, true))] : List (String × Drivers.Said)) do
      for stands in values do
        let answers := says.map fun s =>
          let v := match Drivers.judge gate said stands s with | .passes => "passes" | .without => "without" | .refused => "refused"
          s!"[{sent key s},\"{v}\"]"
        let told := match said with | none => "\"undescribed\"" | some (w, _) => word w
        IO.println s!"[\"described\",\"{name}\",\"{key}\",{told},{valued stands},[{String.intercalate "," answers}]]"
    -- a switch that powers the antenna; "rate" is a word of the tuning's own, and `null` is what a radio does not say
    for (name', own) in [("supply", false), ("rate", true)] do
      for stands in ([.on, .off, .null] : List Drivers.Value) do
        let answers := says.map fun s =>
          let v := match Drivers.judgeSwitch gate own (stands = .on) s with | .passes => "passes" | .without => "without" | .off => "off" | .refused => "refused"
          s!"[{turned name' s},\"{v}\"]"
        IO.println s!"[\"switched\",\"{name}\",\"{name'}\",{valued stands},[{String.intercalate "," answers}]]"
  for w in [none, some true, some false] do
    for isSwitch in [false, true] do
      IO.println s!"[\"drawn\",{word w},{isSwitch},{word (Drivers.drawn w isSwitch)}]"
  for sizes in [[1], [3, 1, 4, 1, 5], [2, 2, 2, 2], [7, 1, 1, 9, 2, 6]] do
    for room in List.range 24 do
      let kept := Ring.keep room sizes.reverse
      for n in [0, 1, 3, 8, 40] do
        IO.println s!"[\"ring\",{sizes},{room},{n},{kept.sum},{(Ring.cut n kept).reverse}]"
  for first in [(0 : Nat), 1, 99, 100, 101, 5000, 9007199254740991] do
    for (epoch, rate, centre) in [((0 : Nat), (2000000 : Nat), (433920000 : Int)), (1, 2000000, 433920000), (0, 8000000, 433920000), (0, 2000000, 868300000)] do
      let a : Block.Block := { epoch := 0, first := 0, count := 100, rate := 2000000, centre := 433920000 }
      let b : Block.Block := { epoch, first, count := 100, rate, centre }
      IO.println s!"[\"join\",{epoch},{first},{rate},{centre},{joined (Block.join a b)}]"
  for (low, half) in [((88000000 : Int), (960000 : Int)), (24000000, 960000), (1000000, 3200000), (0, 1)] do
    for i in [(0 : Int), 1, 2, 17, 453] do
      for moved in [false, true] do
        IO.println s!"[\"centre\",{low},{half},{if moved then 1 else 0},{i},{Plan.centre low half moved i}]"
  for v in List.range 45 ++ [100, 999, 1000, 1001, 3000, 3001, 70000] do
    for h in [0, 1, 7] do
      IO.println s!"[\"use\",{v},{h},{told (Evidence.usage v h)}]"
  -- the centre of a band at every rate a radio offers and two that suit nobody, and what is read from there
  for (carrier, need) in [((1090000000 : Int), (1000000 : Int)), (433920000, 150000)] do
    for rate in [(250000 : Int), 1200000, 1600000, 2000000, 2400000, 4000000, 8000000, 10000000, 16000000] do
      for off in [(-2000000 : Int), -1000000, -200001, -200000, 0, 1, 200000, 200001, 850000, 2000000, 3000001] do
        let centre := carrier + off
        let read := decide (Carrier.reads 10000000 rate need carrier centre)
        IO.println s!"[\"reads\",{carrier},{need},{rate},{centre},{read}]"
        if 2 * need ≤ rate ∧ rate ≤ 10000000 then
          IO.println s!"[\"opened\",{carrier},{need},{rate},{centre},{Carrier.place rate need carrier centre}]"
  for (least, most, step) in [(100000, 260000, 10000), (4000, 16000, 500), (2000, 16000, 500)] do
    for k in List.range 60 do
      let width := least + k * (most - least) / 59
      IO.println s!"[\"width\",{least},{width},{Width.onStep step width}]"
  for d in words do
    for o in [0x0FC, 0x198, 0x168, 0x1B4] do
      IO.println s!"[\"rds\",{d},{o},{(Rds.block (BitVec.ofNat 26 (d * 1024)) (BitVec.ofNat 26 o)).toNat}]"
  for asked in [(0 : Int), 1, 24000000, 99100000, 433920000, 1090000000, 5999999999] do
    for p in [(-200000 : Int), -37251, -1500, -1, 0, 1, 500, 20000, 199999, 200000] do
      IO.println s!"[\"crystal\",{asked},{p},{Crystal.hardware asked p}]"
  for hz in [(-3999999 : Int), -80000, 0, 19000, 660, 9999999] do
    for rate in [(2000000 : Int), 2400000, 20000000] do
      for k in [(0 : Int), 1, 1999999, 28800000123, 1728000000077] do
        IO.println s!"[\"turn\",{hz},{k},{rate},{Turn.turn hz k rate}]"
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
  -- the tuning grid: CB off its zero, PMR446 on 12.5 kHz from 6.25, broadcast on it
  for (o, s) in [((5000 : Int), (10000 : Int)), (6250, 12500), (0, 100000)] do
    for x in [(26965000 : Int), 26970000, 26970001, 26964999, 27405000, 446006250, 99150000] do
      IO.println s!"[\"raster\",{o},{s},{x},{Raster.up o s x},{Raster.down o s x},{Raster.snap o s x}]"
  -- frames at 30, 24 and 10 a second, two at once, a pause, and a clock set back
  let mut ms : Int := 1766700000123
  let mut next := Rows.row ms - 1
  for k in List.range 400 do
    let (rows, after) := Rows.fill next (Rows.row ms)
    IO.println s!"[\"rows\",{ms},{rows}]"
    next := after
    let step : Int := if k % 97 = 96 then -5000 else if k % 61 = 60 then 700 else if k % 23 = 22 then 1
      else if k < 150 then 27 + Int.ofNat (k * 7 % 14) else if k < 280 then 42 else 93 + Int.ofNat (k * 5 % 15)
    ms := ms + step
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
  for took in [(0 : Nat), 1, 28, 33, 40, 99, 100, 101, 5000] do
    for owed in [(-100 : Int), -7, 0] do
      let o := KeepUp.owes owed took 33
      IO.println s!"[\"rest\",{owed},{took},33,{o},{KeepUp.rest o}]"
  -- what waits after some frames came: each is a look (an even one) or only to draw
  for seed in List.range 40 do
    let came := (List.range (1 + seed % 6)).map (fun k => (seed * 7 + k * k * 5 + k * seed) % 20)
    let waits := (came.map (fun k => (k % 2 == 0, k))).foldl KeepUp.held []
    IO.println s!"[\"waits\",{came},{waits.map (fun p => p.2)}]"
  let mut t := 28800
  for e in "dddccdcccdddddddccccccccccccccccccccccccccccc".toList do
    t := if e == 'd' then Cushion.dry 72000 t else Cushion.calm 28800 t
    IO.println s!"[\"cushion\",\"{e}\",{t},{Cushion.excess 24000 t (t + 24000)},{Cushion.excess 24000 t (t + 24001)}]"
  for (d, room) in Cushion.delays.flatMap (fun d => [7200, 24000, 48000, 72000].map (d, ·)) do
    let mut deep := d.least
    IO.println s!"[\"delay\",\"{d.name}\",{room},\"\",{deep},{Cushion.excess room deep (deep + room)},{Cushion.excess room deep (deep + room + 1)}]"
    for e in "dddcdcccccccccccccccccc".toList do
      deep := if e == 'd' then Cushion.dry d.most deep else Cushion.calm d.least deep
      IO.println s!"[\"delay\",\"{d.name}\",{room},\"{e}\",{deep},{Cushion.excess room deep (deep + room)},{Cushion.excess room deep (deep + room + 1)}]"
  for n in List.range 10 do
    IO.println s!"[\"stay\",{n},{Steady.stay 15000 n}]"
  for (d, tol, r, xs) in [((960 : Int), (30 : Int), (125 : Int), ([0, 960, 1920, 2880, 3840] : List Int)), (960, 30, 125, [0, 960, 1920, 2880]),
      (960, 30, 125, [0, 975, 1900, 2890, 4810]), (960, 30, 125, [0, 960, 1920, 2880, 5760]), (1000, 30, 125, [0, 1000, 2000, 3000, 4000]),
      (960, 30, 480, [7, 967, 1927, 2887, 3847]), (1000, 30, 125, [31, 1031, 2031, 3031, 4031, 5031]),
      (500, 30, 1250, (List.range 6).map (fun (k : Nat) => 500 * (k : Int))), (500, 30, 1250, (List.range 7).map (fun (k : Nat) => 500 * (k : Int))),
      (500, 30, 1250, (List.range 11).map (fun (k : Nat) => 500 * (k : Int))), (500, 30, 1250, (List.range 12).map (fun (k : Nat) => 500 * (k : Int))),
      (960, 30, 1250, (List.range 11).map (fun (k : Nat) => 960 * (k : Int)))] do
    for who in ["even", "server-even"] do
      for among in [xs.length, 6, 7, 12, 13, 42] do
        IO.println s!"[\"{who}\",{d},{tol},{r},{xs},{among},{EvenRow.isRow d tol xs.head! xs.getLast! [r] xs among}]"
  for was in [(0 : Int), 7, 30] do
    for k in List.range 13 do
      let now := was + (k : Int) - 6
      IO.println s!"[\"still\",3,{was},{now},{Order.hold 3 was now}]"
  -- the numbers taken of one name: 0 is the name itself, n is the name and n + 1
  for taken in [([] : List Nat), [0], [0, 1], [1], [0, 2], [0, 1, 2, 3], [3, 1, 0]] do
    if let some i := Setup.pick (List.range (taken.length + 1)) taken then
      IO.println s!"[\"id\",{taken},{i}]"
  -- a reader's queue after some items came, for every small room
  for room in List.range 5 do
    for n in List.range 9 do
      let came := (List.range n).map (fun k => (k * 7 + room) % 10)
      IO.println s!"[\"fan\",{room},{came},{came.foldl (Fan.push room) []}]"
  -- the steps of a HackRF's stages and of one that starts under zero, and levels beside them
  for (min, max, step) in [((0 : Int), (40 : Int), (8 : Int)), (0, 62, 2), (0, 49, 1), (-10, 20, 5)] do
    for k in List.range 90 do
      let db : Int := Int.ofNat k - 15
      IO.println s!"[\"step\",{min},{max},{step},{db},{Tuning.takes min max step db}]"
  -- a radio's job after every run of two events from each place, and after long runs of any
  let ats : List Jobs.At := [.off, .due, .stranded, .waiting, .tuning, .running, .paused, .elsewhere, .deaf, .refused]
  let events : List Jobs.Event := [.save, .start, .stop, .up, .down, .lose, .free, .own, .other, .late, .broke, .refuse, .again, .take, .give]
  for a in ats do
    for e in events do
      let to := Jobs.after a e
      IO.println s!"[\"job\",\"{a.name}\",\"{e.name}\",\"{to.name}\",\"{to.word}\",{to.reads}]"
  -- whether a job goes on to another band after a frame of its own, from each place
  for a in ats do
    for quiet in [false, true] do
      for wants in [false, true] do
        IO.println s!"[\"steps\",\"{a.name}\",{quiet},{wants},{Jobs.steps (Jobs.after a .own) quiet wants}]"
  -- when a radio that was taken over goes back, with 60 and 3600 as the two bounds
  for tuned in [0, 59, 60, 61, 3599, 3600, 9000] do
    for quiet in ([none, some 0, some 59, some 60, some 3600] : List (Option Nat)) do
      let q := match quiet with | some x => toString x | none => "null"
      IO.println s!"[\"returns\",{tuned},{q},{Jobs.returns tuned quiet 60 3600}]"
  -- what of a tuning moves a band at 100 with a rate of 20
  let show_ := fun (x : Option Int) => match x with | some v => toString v | none => "null"
  for freq in ([none, some 100, some 101] : List (Option Int)) do
    for rate in ([none, some 20, some 21] : List (Option Int)) do
      IO.println s!"[\"moves\",{show_ freq},{show_ rate},{Jobs.moves freq rate (some (100, 20))},{Jobs.moves freq rate none},{Jobs.takes freq rate (some 105) (some (100, 20)) true},{Jobs.takes freq rate (some 0) (some (100, 20)) true}]"
  -- a tuning beside a job that listens at 105 with the receiver 1
  for listen in ([none, some 105, some 106] : List (Option Int)) do
    for receiver in ([none, some 1, some 2] : List (Option Int)) do
      IO.println s!"[\"leaves\",{show_ listen},{show_ receiver},{Jobs.leaves listen receiver (105, 1)}]"
  -- a tuning against the switches of a record: said off, on, something else, or not at all
  for marked in [false, true] do
    for said in ([.unsaid, .off, .on, .odd] : List Jobs.Said) do
      IO.println s!"[\"power\",{marked},\"{said.name}\",{Jobs.powers [⟨marked, said⟩]}]"
  -- how a job begins: a switch, whether the radio starts with it on, what the job says; refused or not, and then on or not
  for marked in [false, true] do
    for start in [false, true] do
      for said in ([.unsaid, .off, .on] : List Jobs.Said) do
        let on := (Jobs.begins [(⟨marked, said⟩, start)]).any (·.2)
        IO.println s!"[\"begins\",{marked},{start},\"{said.name}\",{Jobs.powers [⟨marked, said⟩]},{on}]"
  -- the width a job's receiver begins with, 12000 by itself: named or not, what the job says, what the radio is saved with
  for named in [false, true] do
    for job in ([none, some 6000] : List (Option Int)) do
      for saved in ([none, some 8000] : List (Option Int)) do
        IO.println s!"[\"setting\",{named},{show_ job},{show_ saved},12000,{Jobs.setting named job saved 12000}]"
  for db in [([] : List Int), [-40], [-40, -30, -50], [-30, -30], [-90, -80, -70], [-1, -2, -3]] do
    let best := match Jobs.strongest db with | some x => toString x | none => "null"
    IO.println s!"[\"strongest\",{db},{best}]"
  -- what a decode job keeps of the readings that came at these times, at 100
  for came in [([] : List Nat), [100], [50, 60, 70, 80, 90, 100], [100, 90, 95, 95, 20], [10, 20]] do
    for number in [1, 3, 100] do
      for age in [10, 1000] do
        let kept := Readings.keep number age 100 (came.foldl (fun all t => Readings.put t all) [])
        IO.println s!"[\"keep\",{number},{age},100,{came},{kept}]"
  -- where a window of a scan is tuned to, inside the range and past either end
  for c in [(-3 : Int), 9, 10, 11, 19, 20, 21, 400] do
    IO.println s!"[\"held\",{c},10,20,{Scan.held c 10 20}]"
  -- a frame's levels as a row of at most so many values
  for n in [0, 1, 3, 4, 5, 10, 37] do
    for most in [1, 4, 64] do
      let db : List Int := (List.range n).map fun k => -100 + Int.ofNat ((k * 31) % 47)
      let told := (Jobs.row db most).map fun v => match v with | some x => toString x | none => "null"
      IO.println s!"[\"row\",{db},{most},{told}]"
  for n in [(0 : Nat), 1, 127, 128, 300, 16383, 16384, 65536, 4294967295] do
    IO.println s!"[\"varint\",{n},{Flipper.varint n}]"
  for n in [0, 1, 2, 5, 32] do
    for pos in List.range (n + 1) do
      let i := Int.ofNat pos - 1
      for (key, name) in [(Radios.Key.home, "Home"), (.last, "End"),
          (.up, "ArrowUp"), (.down, "ArrowDown"), (.other, "Tab")] do
        let to := Radios.destination key i n
        IO.println s!"[\"selector\",\"{name}\",{i},{n},{to}]"
  for held in [(0 : Nat), 99, 100, 1000, 10000, 10001, 999999] do
    IO.println s!"[\"hold\",{held},{Flipper.hold held}]"
  -- where a tone appears, at even and odd rates, on both sides of the centre
  for r in [(1 : Int), 2, 7, 50, 200, 400] do
    for k in List.range 41 do
      let f : Int := (Int.ofNat k - 20) * 37
      IO.println s!"[\"alias\",{f},{r},{Alias.alias f r}]"
  -- the gain a band asks for on each stage of drivers/*.json, and what the stage gets when the band is left
  for (least, most, step) in [((0 : Int), (40 : Int), (8 : Int)), (0, 62, 2), (0, 49, 1), (-3, 20, 5)] do
    for db in [(0 : Int), 1, 7, 8, 32, 39, 50, 62, 63, 100] do
      let set := BandGain.stage least most step db
      IO.println s!"[\"stage\",{least},{most},{step},{db},{set},{BandGain.back set set (least + step)},{BandGain.back (set + step) set (least + step)}]"
  -- a band against a radio's range: apart, touching, inside, across either end, and one frequency
  for (lo, hi) in [((24000000 : Int), (1766000000 : Int)), (100000000, 446006250), (2400000000, 2400000000)] do
    for (a, b) in [((87500000 : Int), (108000000 : Int)), (446000000, 446200000), (1090000000, 1090000000), (2400000000, 2483500000), (1766000000, 1800000000)] do
      for centre in [a, (a + b) / 2, b + 2000000] do
        let opened := match Bands.opens lo hi a b centre with | some f => toString f | none => "null"
        IO.println s!"[\"band\",{lo},{hi},{a},{b},{centre},\"{(Bands.reach lo hi a b).said}\",{opened}]"
  -- which of two bands has the frequency, for every origin and hold of both
  for (p, q) in [(false, false), (false, true), (true, false), (true, true)] do
    for g in [(0 : Nat), 1, 2] do
      for h in [(0 : Nat), 1, 2] do
        for (s, v) in [(false, false), (false, true), (true, false)] do
          let a : Modules.Candidate := ⟨p, g, s⟩
          let b : Modules.Candidate := ⟨q, h, v⟩
          let first := if Modules.rank b < Modules.rank a then 1 else 0
          IO.println s!"[\"module\",{p},{g},{s},{q},{h},{v},{first}]"
  -- the receiver after a tune, and whether there is anything to hear: receivers 0 to 2 are in the radio, 2 is mute
  for hand in [false, true] do
    for now in [0, 1, 2, 3] do
      for mode in [0, 1, 2, 3] do
        for audible in [false, true] do
          let has := fun r => decide (r < 3)
          let band := some (AutoReceiver.Band.mk mode audible)
          IO.println s!"[\"receiver\",{hand},{now},{mode},{audible},{AutoReceiver.after has hand now band},{AutoReceiver.silent (fun r => decide (r < 2)) hand now band},{AutoReceiver.theirs has (if hand then 1 else 0) now band}]"
  -- a listener's sound and a tuning of the shared radio, over no frequency and two of them
  for waits in [0, 1, 2] do
    for plays in [false, true] do
      for (own, moved) in [(false, false), (false, true), (true, false), (true, true)] do
        for was in [0, 1, 2] do
          for (now, hears) in [(0, false), (1, false), (1, true), (2, true)] do
            let a := ListeningAgain.next waits plays ⟨own, moved, was, now, hears⟩
            let act := match a.act with | .none => "" | .start => "start" | .stop => "stop"
            let told := match a.told with | .none => "" | .gone => "gone" | .elsewhere => "elsewhere"
            IO.println s!"[\"again\",{waits},{plays},{own},{moved},{was},{now},{hears},{a.waits},\"{act}\",\"{told}\"]"
  -- blocks of numbered sound: how one follows another, in one run and in two
  let a : Whole.Head := ⟨7, 960, 9600, 5000000⟩
  for run in [7, 8] do
    for count in [1, 960, 4800] do
      for first in [0, 9599, 9600, 10559, 10560, 10561, 58560] do
        for clock in [4000000, 5020000, 5020021, 6300000] do
          let s := Whole.step a ⟨run, count, first, clock⟩ 48000
          IO.println s!"[\"follows\",{a.run},{a.count},{a.first},{a.at_},{run},{count},{first},{clock},{s.gap},{s.about},{s.had}]"
  -- samples nobody made sound of, at the rates of radios
  for r in [2000000, 2400000, 8000000, 1024000] do
    for ns in ([[1], [41, 1], [8192, 8192, 1000], [1, 1, 1, 131072]] : List (List Nat)) do
      IO.println s!"[\"passed\",48000,{r},{ns},{(ns.foldl (Whole.pass 48000 r) (0, 0)).1}]"
  -- what a listener may have of a piece, by the sample they began at
  for began in [0, 99, 100, 101, 149, 150, 900] do
    let p := Whole.since 100 150 began
    IO.println s!"[\"since\",100,50,{began},{p.1},{p.2}]"
  -- the verdict over a file of blocks (run, first, count), at every end the radio may give
  for bs in ([[], [(7, 100, 50)], [(7, 100, 50), (7, 150, 10)], [(7, 100, 50), (7, 151, 10)], [(7, 100, 50), (7, 149, 10)], [(7, 100, 50), (8, 150, 10)], [(7, 100, 50), (7, 100, 50)]] : List (List (Nat × Nat × Nat))) do
    let s := (bs.map fun b => (⟨b.1, b.2.2, b.2.1, 0⟩ : Whole.Head)).foldl Whole.write ⟨0, false, 0, 0⟩
    let blocks := String.intercalate "," (bs.map fun b => s!"[{b.1},{b.2.1},{b.2.2}]")
    IO.println s!"[\"audited\",[{blocks}],null,null,{Whole.audit s none}]"
    for run in [7, 8] do
      for first in [99, 150, 151, 160, 161] do
        IO.println s!"[\"audited\",[{blocks}],{run},{first},{Whole.audit s (some (run, first))}]"
  -- the block of a frequency, at every edge of a small plan and beyond both its ends
  let plan : List Allocations.Span := [⟨9000, 11300⟩, ⟨11300, 14000⟩, ⟨14000, 14001⟩, ⟨14001, 20050⟩]
  let ends := plan.map fun s => [s.lo, s.hi]
  for x in [8999, 9000, 11299, 11300, 13999, 14000, 14001, 20049, 20050, 99999] do
    let found := match Allocations.find x plan with | some i => toString i | none => "null"
    IO.println s!"[\"block\",{ends},{x},{found}]"
  for n in [1, 2, 3, 4] do
    for opened in [false, true] do
      for connected in [false, true] do
        for name in ["NetworkError", "SecurityError", "InvalidStateError", "Error"] do
          let again := Flipper.retry n opened connected name
          IO.println s!"[\"retry\",{n},{opened},{connected},\"{name}\",{again}]"
  for kind in [4, 22, 33] do
    for id in [0, 1, 300] do
      for pending in [0, 1, 300] do
        let to := Flipper.route kind id pending
        IO.println s!"[\"route\",{kind},{id},{pending},\"{to}\"]"
  -- a setting's value, in its own whole units
  for (lo, width, step) in [((0 : Int), (40 : Int), (8 : Int)), (-10, 25, 7), (5, 1, 1), (-100, 300, 100)] do
    for k in List.range 60 do
      let v := lo - 20 + (k : Int) * 7
      IO.println s!"[\"snap\",{lo},{lo + width},{step},{v},{Params.snap lo width step v}]"
  -- the form of a job: the switches it offers, and a number written in a unit of its own and read again
  for l in ([[], [true], [false], [true, false], [false, true, false], [true, true]] : List (List Bool)) do
    IO.println s!"[\"offered\",{l},{JobForm.offered l}]"
  for scale in [1, 3600, 1000000] do
    for v in [0, 1, 7, 1000, 86400, 99100000, 433920000, 1090000001, 5999999999] do
      IO.println s!"[\"form\",{scale},{v},{JobForm.written scale v}]"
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
  -- wishes of three guests about two devices, and the owner's words about them: which buttons are pressed
  for seed in List.range 300 do
    let mut h : Share.Host := ⟨[], 0, fun _ => 0⟩
    let mut said : List String := []
    let mut out : List String := []
    let mut x := seed * 7919 + 1
    for n in List.range 40 do
      x := x * 48271 % 2147483647
      let (a, b, c) := (x / 16 % 3, x / 64 % 2, x / 256 % 3)
      let i := if h.count = 0 then 0 else h.count - x / 1024 % 2
      let e : Share.Event := match x % 16 with
        | 0 | 1 | 2 | 3 => .wish a b c (n + x / 4096 % 20) (x / 256 % 4)
        | 4 | 5 => .picture b (x / 256 % 4)
        | 6 | 7 | 8 => .shown i
        | 9 | 10 => .looked i
        | 11 | 12 | 13 | 14 => .confirm i n
        | _ => if x / 1024 % 8 = 0 then .revoke else .drop i
      said := said ++ [match e with
        | .wish g d k t o => s!"[\"wish\",{g},{d},{k},{t},{o}]"
        | .picture d p => s!"[\"picture\",{d},{p}]"
        | .shown j => s!"[\"shown\",{j}]"
        | .looked j => s!"[\"looked\",{j}]"
        | .confirm j t => s!"[\"confirm\",{j},{t}]"
        | .drop j => s!"[\"drop\",{j}]"
        | .revoke => "[\"revoke\"]"]
      let (after, press) := Share.step h e
      if let some (g, d, k, j) := press then out := out ++ [s!"[{g},{d},{k},{j}]"]
      h := after
    IO.println s!"[\"share\",[{String.intercalate "," said}],[{String.intercalate "," out}]]"
  -- the same three guests, and an owner who changes between presses at once, each one confirmed, and none
  for seed in List.range 300 do
    let mut p : Share.Page := ⟨⟨[], 0, fun _ => 0⟩, .press, [], fun _ => 0, fun _ => 0, 1⟩
    let mut had : Option Share.Sent := none -- the press that had its turn last
    let mut said : List String := []
    let mut out : List String := []
    let mut x := seed * 6011 + 3
    for n in List.range 60 do
      x := x * 48271 % 2147483647
      let (a, b, c) := (x / 16 % 3, x / 64 % 2, x / 256 % 3)
      let i := if p.host.count = 0 then 0 else p.host.count - x / 1024 % 2
      let odd := x / 4096 % 9 -- most guests count as they should
      let s : Share.Sent := ⟨a, b, c, n - x / 65536 % 8, if odd = 0 then x / 1024 % 3 else p.miss a, if odd = 1 then x / 1024 % 4 else p.turn a + 1, if odd = 2 then p.era - 1 else p.era⟩
      if let (15, some h) := (x % 16, had) then
        said := said ++ [s!"[\"still\",{h.at'},{h.era},{n}]"]
        out := out ++ [s!"[{if Share.still p h n then 1 else 0}]"]
        continue
      let e : Share.Act := match x % 16 with
        | 0 | 1 | 2 | 3 | 4 | 5 => .sent s (n + x / 4096 % 20) (x / 256 % 4) n
        | 6 | 7 | 8 => .next n
        | 9 => if x / 1024 % 4 = 0 then .failed a else .next n
        | 10 => if x / 1024 % 3 = 0 then .choose ([Share.Mode.press, .ask, .none].getD c .none) else .next n
        | 11 => .owner (.picture b (x / 256 % 4))
        | 12 => .owner (.shown i)
        | 13 => .owner (.looked i)
        | _ => .owner (.confirm i n)
      said := said ++ [match e with
        | .sent s t o _ => s!"[\"sent\",{s.guest},{s.device},{s.key},{s.at'},{s.miss},{s.turn},{s.era},{t},{o},{n}]"
        | .next t => s!"[\"next\",{t}]"
        | .failed g => s!"[\"failed\",{g}]"
        | .choose m => s!"[\"choose\",\"{match m with | .press => "press" | .ask => "ask" | .none => "none"}\"]"
        | .owner (.picture d q) => s!"[\"picture\",{d},{q}]"
        | .owner (.shown j) => s!"[\"shown\",{j}]"
        | .owner (.looked j) => s!"[\"looked\",{j}]"
        | .owner (.confirm j t) => s!"[\"confirm\",{j},{t}]"
        | .owner _ => "[]"]
      let (after, o) := Share.act p e
      match o with
      | some (.direct s) =>
        had := some s
        out := out ++ [s!"[{s.guest},{s.device},{s.key}]"]
      | some (.word (g, d, k, j)) => out := out ++ [s!"[{g},{d},{k},{j}]"]
      | none => pure ()
      p := after
    IO.println s!"[\"presses\",[{String.intercalate "," said}],[{String.intercalate "," out}]]"
  -- All names below are fixed test symbols, including the empty (missing) value.
  for previous in ["", "A"] do
    for ticket in [1, 2, 3] do
      for candidate in ["", "A", "B"] do
        for verified in [false, true] do
          for forget in [false, true] do
            let k := RemoteKeys.after previous 2 ticket candidate verified forget
            IO.println (s!"[\"remoteKey\",\"{previous}\",2,{ticket},\"{candidate}\"," ++
              s!"{verified},{forget},\"{k}\"]")
  for ticket in [1, 2, 3] do
    let at_ := Pan.accepted 3 ticket 90200000 89600000
    IO.println s!"[\"echo\",3,{ticket},90200000,89600000,{at_}]"
