// An invented thermometer, as a protocol of one's own. Copy its folder to <state>/protocols/weather/, where <state> is
// ~/.local/state/waveglass unless WAVEGLASS_STATE says otherwise, then switch the radio off and on.
compose([base("modulation/ook-433"), base("coding/manchester"), base("framing/checked"), #{
  label: "Cellar meter", category: "weather",
  about: "An invented thermometer in Manchester code: the example of a protocol added without a build.",
  line: #{ cell: 500, gap: 4000 }, // microseconds: half a bit, and the silence between two rows
  frame: #{ bits: 32, after: [12, 1] }, // eleven zeros and a one stand before it
  fields: [field("id", 8), field("temperature", 16, #{ signed: true, scale: 0.1 }), check(8)],
  checks: [xor(8, #{ over: [0, 24] })],
  example: #{ raw: "5a00d78d", values: #{ id: 90, temperature: 21.5 } },
  sources: ["https://korczis.github.io/waveglass/protocols/"],
}])
