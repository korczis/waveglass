---
schema: feature/v1
id: page-memory
kind: feature
title: The page comes back as you left it
short_title: Remembers the page
headline: Close the page and open it again with your radio, pane, panels and volume where they were.
summary: Everything the page remembers is on one blackboard (src/board.js); each key has a start, a check and a sentence that says what it is, every component reads and watches it there, and the About pane lists it all with one button that forgets it.
status: stable
weight: 61
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0008-one-selector-one-board.md]
tags: [storage, ui]
---

## What it does

It keeps the open pane, each band's open panel, the volume, the squelch, where the receiver runs, the radio chosen last, the radios kept by their address and the tuning of the simulated radio. A link's own values come first; one without a squelch leaves the reader's own, and one made with the squelch off says so (`sq=0`). A record it cannot read is set aside, one written by a later version is left alone, and with storage blocked the page works for the visit.

## What it does not do

It never starts the sound, a scan or a radio on USB. It keeps no tuning of a shared radio, because that belongs to everyone who listens: loading the page again leaves it as it is. Nothing leaves this browser.

## Evidence

- test: the page remembers it: the same radio again, silent, and tuned as its listeners left it
- test: a link without a squelch keeps the reader's own, and one that says it is off opens with it off
- test: what the page remembers is listed, survives a visit, and is forgotten on request
- doc: **Comes back as you left it.**
- explained: What this page remembers
- ui: board-forget
- opens: ?explain=1
- module: src/board.js

## Existence

- api_mcp: not applicable, the state is this browser's own and never reaches a server
