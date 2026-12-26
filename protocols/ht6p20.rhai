// Holtek's HT6P20X (2^24 OTP encoder): twenty address bits and four data bits, followed by a
// four-bit anti-code (the complement of the data, for error detection), behind burglar/fire
// alarms, garage- and car-door controllers and security remotes. A fixed code: the same word
// every time, so whoever has heard it once knows it for good.
// Clean-room from the Holtek HT6P20X datasheet (Rev.1.70): the complete code word is a 23-clock
// pilot, a 60-clock address period (A0..A19), a 12-clock data period (D3..D0) and a 4-bit
// anti-code, each bit three clocks of a 1/3-bit element. No code from any other project; facts
// from the datasheet, cited below.
// The 28 transmitted bits (address+data+anti-code) are read as one identity, which is what a
// cloner matches. Splitting address/data/anti-code and checking anti-code == NOT(data) needs a
// framing primitive the one decoder does not have yet; over-air timing is datasheet-derived and a
// real capture will confirm it.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "HT6P20", category: "remote",
  about: "Holtek's 2^24 OTP encoder: twenty address bits and four data bits with a four-bit anti-code, sent at 433.92 MHz behind alarms, gate and car-door remotes. A fixed code — heard once, known for good.",
  // the oscillator is set by a resistor, so a bit's three clocks are multiples of a unit read per burst
  line: #{ unit: [150, 650], zero: [1, 2], one: [2, 1], mark: [1, 23], tolerance: 0.3 },
  frame: #{ bits: 28, repeats: 4 },
  fields: [field("id", 20), field("button", 4), field("anticode", 4)],
  // datasheet structure: 20 address bits, 4 data bits, 4 anti-code bits (the data's complement)
  example: #{ raw: "12345a5", values: #{ id: 74565, button: 10, anticode: 5 } },
  sources: ["https://datasheetq.com/pdf-view/HT6P20B-Holtek.pdf (Holtek HT6P20X Series 2^24 OTP Encoder, Rev.1.70, 17 May 2010; p.3 complete code word, p.4 address/data waveform)"],
}])
