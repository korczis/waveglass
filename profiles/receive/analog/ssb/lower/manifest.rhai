// One half of an AM signal and no carrier: the dial stands where the carrier would be.
#{
  schema: 1, host: 1, id: "waveglass.profile.analog.ssb.lower", version: "1.0.0",
  label: "Lower sideband", short: "LSB", group: ["analog", "ssb"], aliases: ["lsb"],
  about: "Voice in the lower sideband: amateurs below 10 MHz.",
  compose: #{
    receiver: #{ block: "waveglass.block.algoglyph.lsb" },
    listener: #{ block: "waveglass.block.sink.audio", from: "receiver.audio" },
  },
  presentation: #{ quick: 5, step: 100, stay: 30, occupied: 2800, dc_guard: 10000 },
}
