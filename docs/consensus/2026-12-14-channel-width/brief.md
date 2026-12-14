# Brief: the channel width, 2026-12-14

The first listener feature both reviewers of [the browser-DSP round](../2026-12-14-browser-dsp/decision.md)
asked for: a channel filter whose width the listener sets, in the receiver, the API, the `tune`
tool and the page, with the shaded channel's edges draggable on the spectrum.

Asked of each reviewer, with the change's diff:

> The change adds a channel filter width: API param width (Hz), MCP tune width_khz, URL bw=, a
> slider, -/+ keys, and draggable channel edges on the ECharts spectrum (graphic rect handles).
> WFM maps width to pass=width/2, stop=pass+60 kHz; NFM channel_pass=width/2; AM bandwidth=width.
> Find correctness bugs, UX/ergonomics problems for a radio listener, DSP mistakes (ranges, filter
> mapping), and missing tests. Be concrete: file, line, failure scenario. Max 12 findings, most
> severe first.

Reviewers: codex in a read-only sandbox ([review-codex.md](review-codex.md)) and deepseek v4.1
flash through opencode ([review-deepseek.md](review-deepseek.md)).
