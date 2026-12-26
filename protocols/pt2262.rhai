// Princeton's PT2262 and its copies: twelve pins, each low, high or open, in the order A0 to A11, then a
// sync pulse and 31 units of silence. The last pins may be data (0 to 6 of them by the make, 4 usual), so
// this record splits the word at the eighth pin; the split is ours and no frame says it.
// The data sheet draws a high-low pair of pulses for no state (p. 4). That is the one thing that tells
// this chip from an EV1527, and only in one way: a word that has it is none of this chip, a word without
// it may be of either. So the two are rivals, and so are the brands that put this chip in their sockets.
// No sum in the frame. The maker's own decoder asks for two equal words, this one for three.
compose([base("modulation/ook-433"), base("coding/pt2262"), base("framing/rows"), #{
  label: "PT2262", category: "remote",
  about: "The encoder chip in remotes for sockets, gates, alarms and toys. Each of its twelve pins is wired low, high or left open, so the code is in the solder or in switches and never changes.",
  models: ["PT2262", "HX2262", "SC5262"],
  frame: #{ bits: 24, repeats: 4 },
  // a number to the base of three, the first pin highest: low is 0, high 1, open 2
  fields: [field("id", 16, #{ digits: [0, 1, 2] }), field("button", 8, #{ digits: [0, 1, 2] })],
  rivals: ["ev1527", "brennenstuhl-rcs-1000", "conrad-rsl366"],
  // measured on the air by M. Hertel: F F 0 F 0 F F F, F F F 0
  example: #{ raw: "511554", values: #{ id: 6020, button: 78 } },
  sources: ["https://radiolux.com.ua/files/pdf/PT2262.pdf", "https://old.domotronic.fr/telechargement/SC5272S-L4datasheet.pdf",
    "https://github.com/mathertel/rfcodes/blob/master/examples/intertechno/README.md"],
}])
