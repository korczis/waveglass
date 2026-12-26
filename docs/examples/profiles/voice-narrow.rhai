// Handheld radios on the 6.25 and 12.5 kHz rasters that send with half the deviation: the narrower
// filter keeps the neighbour out, and the smaller deviation makes the voice as loud as the others.
// It stands on the shipped voice profile, so only what differs is written here.
compose([base("waveglass.profile.analog.fm.voice"), #{
  id: "local.profile.analog.fm.voice-narrow", version: "1.0.0",
  label: "Narrow voice (2.5 kHz)", short: "NFM-N",
  about: "Voice sent with 2.5 kHz of deviation, on channels 6.25 or 12.5 kHz apart.",
  parameters: #{
    width: #{ min: 4000, max: 10000, "default": 8000 },
    deviation: #{ "default": 2500 },
    audio_cut: #{ "default": 3000 },
  },
  presentation: #{ step: 6250 },
}])
