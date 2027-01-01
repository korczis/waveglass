# Decision: which advanced DSP comes next, 2026-12-26

Codex and DeepSeek answered the [brief](brief.md) without seeing each other. A separate Claude
reviewer and the sessions that work on PR #65 and on the radios were asked too; their answers are
not kept word for word. Gemini and MiMo gave no review. There was no second round. The owner took the
order below on 2026-12-26.

**The premise holds in part.** What limits a listener is a squelch with one threshold and no
hysteresis, and what limits detection is one noise floor, a median, for a whole uneven band. Better
FM demodulation is not what is missing: the measured station was limited by the antenna's noise.

**The order:**

1. A local floor from ordered statistics.
2. A squelch inside the receiver with hysteresis and a hang, from the noise above the voice.
3. The carrier's offset, then AFC.
4. CTCSS by Goertzel's sums.
5. DC and IQ correction, only after the images of a real radio are measured.

**The boundary:** arithmetic is algoglyph's, whether something is a signal is `spectrum-core`'s
(PR #64, #69), hardware and the page are waveglass's.

**Every step is open to extension** (the owner, the same day): what decides can be replaced, wrapped
or given from outside, and each step comes with doctests, examples, documentation and a dense,
intuitive view.

**Where they disagreed:**

- DC and IQ correction: DeepSeek put it second; Codex would measure first, since a blind correction
  can remove a real signal. Measured first.
- AFC: Codex third, DeepSeek once a mode that drifts exists. Taken third, for it is cheap and the
  offset in ppm is of use by itself.
- Blanker, notch and FSK: DeepSeek's fourth and fifth; Codex would have recordings first. After
  recordings.

**Postponed:** speech noise reduction, a CMA equaliser, modulation classification, a finer
spectrogram, the polyphase channelizer, AIS and POCSAG.

**State on 2026-12-26**, each an open pull request of algoglyph, measured on synthetic signals only:

| Step | Pull request |
|---|---|
| Local floor | [#183](https://github.com/korczis/algoglyph/pull/183) |
| Squelch | [#185](https://github.com/korczis/algoglyph/pull/185) |
| Offset, AFC, CTCSS | [#187](https://github.com/korczis/algoglyph/pull/187), on #185 |
| Bursts hidden by the radio's DC, found by the Claude reviewer | [#186](https://github.com/korczis/algoglyph/pull/186), on algoglyph #182 |

**Next:** pin the merged revision here, draw the floor in the spectrum, put the squelch, offset and
tone in the receiver's panel, and judge each on recordings of a real radio.
