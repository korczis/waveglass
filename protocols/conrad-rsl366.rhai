// Conrad's RSL366: a house 1 to 4 and a key 1 to 4, each the one pin of four that is low while the others
// are open, three pins that are always open, and a last one that is open for on and low for off.
// S. Seegel gives the pins, and M. Hertel measured the same frame from a remote sold as Intertechno.
compose([base("modulation/ook-433"), base("coding/pt2262"), base("framing/rows"), #{
  label: "Conrad RSL366", category: "remote",
  about: "Radio sockets set by two small wheels, a house from 1 to 4 and a key from 1 to 4. All of them share sixteen codes, so a neighbour's remote may switch yours.",
  models: ["Conrad RSL366", "Intertechno (units 1 to 4)"],
  frame: #{ bits: 24, repeats: 4 },
  fields: [field("id", 8, #{ of: [0x15, 0x45, 0x51, 0x54], add: 1 }), field("channel", 8, #{ of: [0x15, 0x45, 0x51, 0x54], add: 1 }), fixed(6, 0x15), field("on", 2, #{ of: [0, 1] })],
  rivals: ["ev1527", "pt2262", "brennenstuhl-rcs-1000"],
  // measured on the air by M. Hertel: FF0F 0FFF FFF 0, unit 3, key 1, off
  example: #{ raw: "511554", values: #{ id: 3, channel: 1, on: false } },
  sources: ["https://www.seegel-systeme.de/2015/09/05/funksteckdosen-mit-dem-raspberry-pi-steuern/", "https://github.com/mathertel/rfcodes/blob/master/examples/intertechno/README.md"],
}])
