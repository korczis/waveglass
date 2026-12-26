// Handheld radios and repeaters: 5 kHz of deviation on a 12.5 kHz raster.
#{
  schema: 1, host: 1, id: "waveglass.profile.analog.fm.voice", version: "1.0.0",
  label: "Narrowband FM (PMR, 2 m, marine)", short: "NFM", group: ["analog", "fm"], aliases: ["nfm"],
  about: "Voice on handheld radios, amateur repeaters and the marine band.",
  compose: #{
    receiver: #{ block: "waveglass.block.receiver.fm-voice" },
    listener: #{ block: "waveglass.block.sink.audio", from: "receiver.audio" },
  },
  parameters: #{ width: #{ min: 4000 } },
  presentation: #{ quick: 2, step: 12500, stay: 30, occupied: 12500, dc_guard: 30000 },
}
