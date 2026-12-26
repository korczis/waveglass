// Stations with names: RDS says who they are and what they play.
#{
  label: "FM broadcast", kind: "broadcast",
  about: "Music and speech from 87.5 to 108 MHz. Stations send their name and text as RDS, so the view is a board of stations.",
  mhz: 98.0, mode: "wfm",
  parts: [segment(87.5, 108, "FM broadcast")],
  panels: ["stations", "activity"],
}
