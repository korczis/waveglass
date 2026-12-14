---
schema: feature/v1
id: one-screen
kind: feature
title: The radio fits one screen, maximizes, and keeps its state in the address
short_title: One screen, deep links
headline: Everything on one screen, the charts full screen on F, and every view a link.
summary: From 1024 px wide the page does not scroll; F or the button gives the charts the whole viewport and Escape restores it; the tuning, mode, width and maximized state live in the address, so a link or a reload reopens the same view.
status: stable
weight: 80
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [ui]
---

## What it does

It lays the receiver strip, the charts and the sidebar out to fit the viewport, and writes the view into the address.

## What it does not do

It does not keep a history of views beyond the browser's own.

## Evidence

- test: the radio fits one screen
- test: maximize fills the viewport, Escape restores
- test: a deep link opens maximized
- test: the URL survives a reload
- doc: **Fits one screen.**
- explained: Fill the screen (F), Escape restores
- ui: btn-max
- opens: ?f=98.000&sr=8&m=wfm&max=1

## Existence

- api_mcp: not applicable, the layout and the address are the page's own; programs reach the state they carry through /api/params and the tune tool (row Tunes like a radio)
