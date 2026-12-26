// Compare the Flipper's default receive frequency with a separate spectrum source.
// The centre is offset so that the receiver's centre spike misses the channel.
let listen = 433.92;
#{
  label: "433 MHz ISM",
  mhz: 434.0,
  start: listen,
  mode: "nfm",
  audible: false,
  rate: 2e6,
  width: 50000,
  step: 25000,
  plan: [channel("Flipper RX", listen)],
  parts: [segment(433.05, 434.79, "ISM")],
  panels: ["density", "activity", "log"],
}
