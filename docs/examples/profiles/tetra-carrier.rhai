// A TETRA carrier as its points: π/4-DQPSK, 18,000 symbols a second, roll-off 0.35, on channels 25 kHz apart
// (ETSI EN 300 392-2). It says whether such a carrier is received whole, how clean and how far off its
// frequency. It reads nothing that is sent, and it gives no sound.
// It stands on the shipped receiver of that modulation, so only what differs is written here.
compose([base("waveglass.profile.symbols.dqpsk-pi4"), #{
  id: "local.profile.symbols.tetra", version: "1.0.0",
  label: "TETRA carrier", short: "TETRA",
  about: "A TETRA carrier drawn as its points: whether it is held, how clean it is and how far off its frequency.",
  parameters: #{
    "symbol-rate": #{ min: 17900, max: 18100, "default": 18000 },
  },
  presentation: #{ step: 25000, occupied: 24300 },
}])
