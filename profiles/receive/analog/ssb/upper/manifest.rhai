// One half of an AM signal and no carrier: the dial stands where the carrier would be.
#{
  schema: 1, host: 1, id: "waveglass.profile.analog.ssb.upper", version: "1.0.0",
  label: "Upper sideband", short: "USB", group: ["analog", "ssb"], aliases: ["usb"],
  about: "Voice in the upper sideband: amateurs above 10 MHz, ships and aircraft on shortwave.",
  compose: #{
    receiver: #{ block: "waveglass.block.algoglyph.usb" },
    listener: #{ block: "waveglass.block.sink.audio", from: "receiver.audio" },
  },
  presentation: #{ quick: 4, step: 100, stay: 30, occupied: 2800, dc_guard: 10000 },
}
