// Brennenstuhl's RCS 1000 and ELRO's AB440: the same chip (an HX2262) with the same pins, so a frame says
// nothing of the brand and they are one record. Five switches (on is low, off is open), then the receiver
// A to D, whose pin is low and the others open, one pin that is always open, then on (0F) or off (F0).
// S. Seegel describes the RCS 1000, the captures are of an AB440. The lengths of the pulses are the chip's.
compose([base("modulation/ook-433"), base("coding/pt2262"), base("framing/rows"), #{
  label: "Brennenstuhl RCS 1000", category: "remote",
  about: "Sets of radio sockets A to D with five small switches for the house code. The sockets of ELRO send the same frame, so the brand cannot be told. There are 32 house codes, and many sets keep the one they came with.",
  models: ["Brennenstuhl RCS 1000", "ELRO AB440"],
  frame: #{ bits: 24, repeats: 4 },
  // the house is the five switches as they are read, the first one highest: on, off, on, on, on is 23
  fields: [field("id", 10, #{ digits: [1, -1, 0] }), field("channel", 8, #{ of: [0x15, 0x45, 0x51, 0x54], add: 1 }), fixed(2, 1), field("on", 4, #{ of: [4, 1] })],
  rivals: ["ev1527", "pt2262", "conrad-rsl366"],
  // captured by the owner of an AB440: 0F000 0FFF F 0F, receiver A on
  example: #{ raw: "100551", values: #{ id: 23, channel: 1, on: true } },
  sources: ["https://www.seegel-systeme.de/2015/09/05/funksteckdosen-mit-dem-raspberry-pi-steuern/", "https://arduinodiy.wordpress.com/tag/ab440/"],
}])
