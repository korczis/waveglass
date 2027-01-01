---
schema: feature/v1
id: memories
kind: feature
title: Keep the stations you like, with their mode and RDS name
short_title: Memories
headline: Keep a station with one key and come back to it with one click.
summary: S or the star keeps the station you hear with its mode, step and RDS name in this browser; a click recalls it, the cross forgets it, and the signals in view show a kept station's name.
status: stable
weight: 60
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [storage, ui]
---

## What it does

It stores memories in this browser and recalls them with their mode and step.

## What it does not do

It does not share memories between browsers or send them to the server.

## Evidence

- test: S keeps the station in memories
- test: memories survive a reload
- doc: **Remembers stations.**
- explained: Keep this station in memories
- ui: btn-remember
- opens: ?f=98.000&m=wfm&listen=99.1
- module: src/memories.js

## Existence

- api_mcp: not applicable, memories live in this browser's own storage by design and never reach a server, so there is nothing for an API or an MCP tool to read
