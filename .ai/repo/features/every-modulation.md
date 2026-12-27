---
schema: feature/v1
id: every-modulation
kind: feature
title: Every modulation algoglyph has or plans, in the receiver menu
short_title: Every modulation
headline: See every modulation by family, and choose the ones this radio receives.
summary: scripts/modulations.mjs keeps server/modulations.json, algoglyph's own list of modulations; the receiver menu, GET /api/algoglyph-modulations and the MCP tool modulations read it, and a row opens by itself once a profile of the radio receives it.
status: stable
weight: 106
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [dsp]
---

## What it does

The receiver menu starts with the modulations used at the frequency in view, by the knowledge base. Below them it lists every modulation, by family. What the radio receives can be chosen. Beside the rest it says whether algoglyph follows it live, reads it only from recorded samples, or only plans it.

## What it does not do

It adds no demodulator: a row that says "not connected to this radio yet" waits for a receive profile.

## Evidence

- test: test/modulations.test.mjs
- test: the receiver follows the dial until one is picked by hand, and what cannot be heard plays no noise
- test: one radio for two listeners: the receiver one of them picks stays when the other plays, until Auto is pressed
- doc: ### Every modulation, in the receiver menu
- explained: Every modulation algoglyph has or plans; what this radio receives can be chosen
- ui: in-profile
- api: /api/algoglyph-modulations
- mcp: modulations
- opens: ?f=98.000&listen=99.1
