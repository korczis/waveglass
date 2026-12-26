---
schema: feature/v1
id: dsp-chain-plates
kind: feature
title: Every DSP stage the page shows, linked to the algoglyph plate that explains it
short_title: DSP chain, explained by algoglyph
headline: See every stage a sample meets, in order, and open the algoglyph plate that explains each one.
summary: server/dsp-chain.json maps each stage to algoglyph's catalogue; scripts/plates.mjs keeps the committed snapshot, the sidebar list, the README table, GET /api/dsp-chain and the MCP tool dsp_chain in step, and CI checks every link against the live catalogue.
status: stable
weight: 105
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [dsp]
---

## What it does

It lists the stages from the antenna's samples to the audio in the sidebar, links a stage to its algoglyph plate when the catalogue lists that plate as live, and says what algoglyph says of the rest.

## What it does not do

It fetches nothing at build time and links no plate the snapshot does not list as live.

## Evidence

- test: every DSP stage links to its live algoglyph plate
- test: a stage links only to a live plate; planned and none are plain
- test: --check: current is 0; a link that would break is 1
- test: the_page_and_the_documents_are_served_and_other_sites_only_as_named
- test: what_the_page_is_built_from_is_answered_without_a_radio
- doc: ### Every stage, explained by an algoglyph plate
- explained: A linked stage opens the algoglyph plate that explains it
- ui: dsp-chain-list
- api: /api/dsp-chain
- mcp: dsp_chain
- opens: ?f=98.000&m=wfm&listen=99.1
