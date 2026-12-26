// The self-learning system that KlikAanKlikUit, Intertechno and Nexa share: the transmitter has a number of its
// own of 26 bits, and a socket learns it. The older sets with code wheels are another protocol.
// The timing is rfcodes' (T = 280 us: start T 10T, end T 38T), within the 250 to 275 us of the other sources.
// A dimmer sends a third symbol (two short gaps) in place of on or off and four bits more for the level: 36
// symbols, not 32. Such a frame is not read here: it is no row of this record, so nothing wrong is shown.
// Hama's 00121938 sends the same frame with the bits of the channel turned about (Seegel), so its channel
// would be shown wrong: 1 for 16.
// A frame has no check. Each bit comes with its complement, so one wrong symbol leaves no row.
compose([base("modulation/ook-433"), base("coding/complement"), base("framing/rows"), #{
  label: "KlikAanKlikUit", category: "remote",
  about: "Wall switches and remotes of self-learning sockets, sold as KlikAanKlikUit, Intertechno and Nexa. Each has a number of its own and says which channel goes on or off. The command of a dimmer is not read.",
  models: ["KlikAanKlikUit", "Intertechno", "Nexa", "Proove"],
  line: #{ zero: [280, 280], one: [280, 1400], mark: [280, 2800], tolerance: 0.3 },
  frame: #{ bits: 32, repeats: 5 },
  fields: [field("id", 26), field("group", 1), field("on", 1), field("channel", 4, #{ add: 1 })],
  // an ITT-1500 as the author of rfcodes lists it: key 1, on
  example: #{ raw: "664f0c90", values: #{ id: 26819634, group: false, on: true, channel: 1 } },
  sources: [
    "https://github.com/mathertel/rfcodes/blob/master/examples/testcodes/testcodes.ino",
    "https://github.com/mathertel/rfcodes/blob/master/examples/intertechno/README.md",
    "https://www.seegel-systeme.de/2015/09/05/funksteckdosen-mit-dem-raspberry-pi-steuern/",
    "http://www.logicapplied.se/projects/remote_control/nexa/nexa.html",
    "https://github.com/klapstoelpiloot/kakunu",
  ],
}])
