---
schema: feature/v1
id: survey
kind: feature
title: A memory of what the radio showed
short_title: Memory of the band
headline: See what was found in a band, and how much of it nobody has looked at yet.
summary: Every look of the radio is remembered, so a signal that comes, goes and comes back is one signal with a history; the panel Found, an agent and the command line ask the same engine what is there, what is new, what is gone, and on what grounds.
status: stable
weight: 14
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, bands/README.md]
tags: [ui, agents, receiver]
---

## What it does

The panel Found of every band shows the part of the band that was looked at, hatched where it was not, and lists the signals with their strength, state and history. Why? says what is measured, what the band plan allocates and what was decoded. An agent asks the same with survey, emissions, changes and explain.

## What it does not do

It retunes nothing: it knows only what the radio showed anyway. The page forgets when it closes or shows another radio, and waveglass mcp when it ends. What was not looked at is unknown, never quiet or gone.

## Evidence

- test: Found: every look is remembered, what was not looked at is unknown, and an agent asks the same memory
- test: the_list_of_tools_has_them
- doc: **WebMCP.**
- explained: how much of it was looked at
- ui: band-panels
- opens: ?f=98&m=wfm

## Existence

- api_mcp: not applicable, MCP has it (survey, emissions, changes, explain); each asker keeps its own memory (the page, waveglass mcp, the command line) and the server keeps none that an HTTP route could read
