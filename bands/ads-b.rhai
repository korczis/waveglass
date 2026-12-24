// One frequency, pulses a ten-thousandth of a second long: only their density says anything.
#{
  order: 8,
  label: "ADS-B",
  about: "Aircraft send their position on 1090 MHz in bursts of 120 µs. One channel carries them all, so the view shows how often and how strongly it is hit.",
  mhz: 1090.0, mode: "am", step: 100000, width: 2000000,
  plan: [#{ name: "Mode S", mhz: 1090, about: "Replies and positions of aircraft" }],
  panels: ["density", "activity", "log"],
}
