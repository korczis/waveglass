// Measured, not copied: the places of the fields and the check were searched for in recordings whose
// readings are published with them (protocols/captures.json says how many are read).
compose([base("modulation/ook-433"), base("coding/pulses"), base("framing/checked"), #{
  label: "WH0530", category: "weather",
  about: "A rain gauge with a thermometer. It sends how much rain fell since it was started, with a check.",
  models: ["Fine Offset WH0530", "Alecto WS-1200"],
  line: #{ zero: [1465, 976], one: [489, 976] },
  frame: #{ bits: 56, lead: [6, 9], tail: 32 }, // a WS-1200 sends the date after it
  fields: [
    fixed(4, 3), field("id", 8), field("battery_ok", 1, #{ flip: true }), field("temperature", 11, #{ add: -400, scale: 0.1 }),
    field("rain", 16, #{ little: true, scale: 0.3 }), fixed(8, 255), check(8),
  ],
  checks: [crc(8, 0x31, 0, #{ over: [0, 48] })],
  // an invented device
  example: #{ raw: "35a20d1701ffce", values: #{ id: 90, battery_ok: true, temperature: 12.5, rain: 83.7 } },
  sources: ["https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/fineoffset/fineoffset_wh0530"],
}])
