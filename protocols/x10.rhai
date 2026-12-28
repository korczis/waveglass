// The remotes of X10 lamps and appliances. A frame is two bytes, each followed by its complement.
// Byte 0: the house, four bits that are no plain count (A 0110, B 0111, C 0100, D 0101, E 1000, F 1001, G 1010,
// H 1011, I 1110, J 1111, K 1100, L 1101, M 0000, N 0001, O 0010, P 0011), a zero, one bit for the units 9 to 16
// and two zeros. The first six are the number here.
// Byte 2: brighter or dimmer, two of the bits of the unit around the bit that means off, and three zeros. The
// first five are the button here: the bits of a unit stand in four places, and no field gathers them.
// Unit 1 of a house is on 0, off 4; 17 is brighter and 19 dimmer.
// The times were measured in recordings (protocols/captures.json); they are those of the 1.1 ms samples below.
// The order on the air is that of the bytes of WGL's receiver, highest bit first, the long gap a one. Coded
// so, both streams Cheung and Gumerman print come out, all 48 samples of each. In North America it is 310 MHz.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/checked"), #{
  label: "X10", category: "remote",
  about: "Remotes and motion sensors that switch the lamps and appliances of an X10 house. A frame says a house, a unit and what to do, each byte followed by its complement. The button is a number: which unit it is, and on or off, stands in its bits.",
  models: ["X10 RT504"],
  line: #{ zero: [560, 560], one: [560, 1670], mark: [8950, 4480], tolerance: 0.3 },
  frame: #{ bits: 32 },
  fields: [field("id", 6), fixed(2, 0), check(8), field("button", 5), fixed(3, 0), check(8)],
  checks: [xor(8, #{ over: [0, 8], xor: 255 }), xor(8, #{ over: [16, 8], xor: 255 })],
  // house A, unit 1, off: the example of WGL's note
  example: #{ raw: "609f20df", values: #{ id: 24, button: 4 } },
  sources: [
    "https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/x10",
    "http://web.archive.org/web/2010/http://www.wgldesigns.com/protocols/w800rf32_protocol.txt",
    "http://web.archive.org/web/2010/http://www.wgldesigns.com/w800.html",
    "http://linuxha.com/athome/common/x10.rf.html",
  ],
}])
