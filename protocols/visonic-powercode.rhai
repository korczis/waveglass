// The sensors of Visonic alarms that send a fixed number (PowerCode). Its keyfobs change their code with every
// press and are another system, which is not read.
// A short pulse and a short gap begin a row; then a bit is three units, one of them the pulse for a one and two
// for a zero. The recordings of two MCT-302 contacts show those shares; the length of a unit is stated nowhere,
// and JeeLib's limits (200 to 600 us short, up to 1000 long) put it about 400, so it is measured in each burst.
// The bits and their order are the maker's. The four check bits bring the exclusive or of the nine groups of
// four to nothing: JeeLib's rule, and all three recorded frames hold it. Four bits prove no lone row, and the
// maker's own receiver asks for two; three equal rows are asked for here.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/rows"), #{
  label: "Visonic PowerCode", category: "security",
  about: "Door contacts and motion sensors of Visonic alarms. Each sends its number, whether it is in alarm, its cover and its battery. This page only listens: nothing here can send or silence one, and the keyfobs with a changing code are not read.",
  models: ["Visonic MCT-302"],
  line: #{ unit: [280, 570], zero: [2, 1], one: [1, 2], mark: [1, 1], tolerance: 0.3 },
  frame: #{ bits: 36, repeats: 6 },
  fields: [
    field("id", 24), field("tamper", 1), field("alarm", 1), field("battery_ok", 1, #{ flip: true }), spare(1),
    field("restores", 1), field("supervised", 1), spare(2), check(4),
  ],
  checks: [xor(4, #{ over: [0, 32] }), agree(3)],
  // the first of the recorded contacts, its door open: measured from the picture of the waveform, as the thread
  // prints only the rows of closed doors
  example: #{ raw: "15e7ae4c1", values: #{ id: 1435566, tamper: false, alarm: true, battery_ok: true, restores: true, supervised: true } },
  sources: [
    "https://www.el-sys.com.ua/wp-content/uploads/MCR-300_UART_DE3140U0.pdf",
    "https://forum.arduino.cc/t/decode-visonic-powercode-protocol-433mhz/279534",
    "https://github.com/jeelabs/jeelib/blob/master/examples/RF12/ookRelay2/decoders.h",
  ],
}])
