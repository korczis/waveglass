// The remotes of Dooya motors for blinds. Three people measured the same row: a pulse of 4.7 to 4.9 ms and a gap
// of 1.5, then 40 bits of 350 and 700 us, 28 of them the remote, 4 its channel and 8 the command.
// They do not agree which pulse is a one. Here the long one is. Two of them then have open as 11 or 1e, stop as
// 55, close as 33 or 3c; the third, whose row is the example, has ee for open, the complement. No code of the
// one kind is a code of the other, so both are taken, and nothing else is: the command is one of ten numbers of 256.
// The channel turns about with them (5 or 10 for one remote), so it is not told: it is part of the number.
// There is no check: that command and three equal rows are the proof.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Dooya", category: "remote",
  about: "Remotes of motors for blinds and curtains, sold under many names. The button is 17, 30, 225 or 238 to open, 85 or 170 to stop, 51, 60, 195 or 204 to close: two kinds of remote send the opposite bits.",
  models: ["Dooya DC1602", "Dooya DC2702"],
  line: #{ zero: [350, 700], one: [700, 350], mark: [4800, 1500], tolerance: 0.3 },
  frame: #{ bits: 40, repeats: 8 },
  fields: [field("id", 32), field("button", 8, #{ only: [17, 30, 225, 238, 85, 170, 51, 60, 195, 204] })],
  // the row its author walks through, whose number he changed before he published it: open
  example: #{ raw: "54ed3cfaee", values: #{ id: 1424833786, button: 238 } },
  sources: [
    "https://drkhsh.at/posts/2026/05/decoding-dooya-40-bits-between-you-and-your-curtains/",
    "https://github.com/rjcarlson49/Xmit_433.0",
    "https://github.com/omerl13/raspberrypi-rf-dooya-controller",
  ],
}])
