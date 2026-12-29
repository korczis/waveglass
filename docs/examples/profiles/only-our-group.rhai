// A handheld channel shared by several groups, each with a low tone of its own under the voice. This
// receiver opens for one of them: when the squelch would open anyway, and the tone is 88.5 Hz.
// A rule is an expression in the place of a decision; `usual` is what would be decided without it.
compose([base("waveglass.profile.analog.fm.voice"), #{
  id: "local.profile.analog.fm.our-group", version: "1.0.0",
  label: "Our group (tone 88.5 Hz)", short: "NFM-88",
  about: "Voice on a shared channel, heard only from those who send a tone of 88.5 Hz.",
  parameters: #{
    squelch: #{ min: 1, "default": 6 },
    afc: #{ "default": 1500 },
  },
  rules: #{
    squelch: "usual && tone_hz == 88.5",
    // follow nobody else's carrier
    afc: "pick(tone_hz == 88.5, usual, before)",
  },
}])
