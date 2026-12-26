// A broadcast station: wide, in stereo where it sends a pilot, with its name from RDS.
#{
  schema: 1, host: 1, id: "waveglass.profile.analog.fm.broadcast", version: "1.0.0",
  label: "Wideband FM (broadcast)", short: "WFM", group: ["analog", "fm"], aliases: ["wfm"],
  about: "Broadcast stations between 87.5 and 108 MHz: stereo where there is a pilot, the station's name and text from RDS.",
  compose: #{
    receiver: #{ block: "waveglass.block.receiver.fm-broadcast" },
    listener: #{ block: "waveglass.block.sink.audio", from: "receiver.audio" },
  },
  presentation: #{ quick: 1, step: 100000, stay: 8, occupied: 220000, dc_guard: 150000 },
}
