// A band with a plan: the part of the band says what a signal is likely to be.
let simplex = channels(#{ from: 145.2, to: 145.5625, step: 0.0125, first: 16, prefix: "V" });
let repeaters = channels(#{ from: 145.575, to: 145.7875, step: 0.0125, first: 46, prefix: "RV" });

for i in 0..simplex.len() { if simplex[i].name == "V40" { simplex[i].about = "The FM calling channel"; } }

#{
  order: 3,
  label: "2 m amateur",
  about: "Radio amateurs between 144 and 146 MHz. The IARU Region 1 plan gives each kind of transmission its part of the band, drawn over the spectrum.",
  mhz: 145.0, start: 145.5, mode: "nfm", rate: 4e6,
  plan: [
    #{ name: "SSB", mhz: 144.3, about: "The SSB calling frequency" },
    #{ name: "APRS", mhz: 144.8, about: "Positions and short messages, as packets" },
  ] + simplex + repeaters,
  parts: [
    segment(144.0, 144.15, "Morse"), segment(144.15, 144.4, "SSB"), segment(144.4, 144.5, "Beacons"),
    segment(144.5, 144.975, "All modes, digital"), segment(144.975, 145.194, "Repeater inputs"),
    segment(145.194, 145.5625, "FM simplex"), segment(145.5625, 145.8, "Repeater outputs"), segment(145.8, 146, "Satellites"),
  ],
}
