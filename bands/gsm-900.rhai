// Carriers that never stop: how strong and how busy each one is.
#{
  order: 7,
  label: "GSM 900",
  about: "Mobile base stations, 935 to 960 MHz. GSM carriers stand 200 kHz apart and the wide blocks between them are newer networks, so the view compares how busy each carrier is.",
  mhz: 947.0, mode: "waveglass.profile.analysis.spectrum", hear: "nfm", audible: false, step: 200000, rate: 20e6, width: 200000,
  plan: channels(#{ from: 935.2, to: 959.8, step: 0.2, prefix: "ARFCN " }),
  parts: [segment(925, 960, "Base stations")],
  panels: ["occupancy", "density", "channels"],
}
