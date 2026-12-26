// The centre stays off 433.92, where most devices send: the radio's own spike stands at the centre.
// Sensors and remotes: bursts far shorter than a second, so what they said comes first, then the log and the timeline.
#{
  order: 5,
  label: "433 MHz ISM",
  about: "Remote controls, weather stations and sensors. They send bursts far shorter than a second and stay silent for minutes, so the view keeps what it saw.",
  mhz: 434.0, mode: "waveglass.profile.analysis.spectrum", hear: "nfm", audible: false, step: 25000, rate: 2e6, width: 50000,
  parts: [segment(433.05, 434.79, "ISM, low power")],
  panels: ["devices", "log", "activity", "density"],
}
