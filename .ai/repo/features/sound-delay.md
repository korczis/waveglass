---
schema: feature/v1
id: sound-delay
kind: feature
title: Choose how far the sound runs behind the radio
short_title: Sound delay
headline: Hear a new station sooner, or play on through a network that pauses.
summary: The listener chooses how much sound the page keeps in hand, Auto, Short or Steady; the choice changes the sound while it plays and stays in this browser over another station, another player and a reload.
status: stable
weight: 26
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, docs/guides/architecture.md]
tags: [receiver, ui]
---

## What it does

It offers three delays. Auto begins with 0.6 s, over the pauses measured on a home Wi-Fi, Short with 0.15 s and Steady with 1.2 s. Each learns from a pause and waits longer after it, between its own bounds. A choice made while the sound plays holds at once: the oldest sound is given up, or a short silence comes before it.

## What it does not do

It does not measure the network and does not choose by itself. The spectrum is not delayed with the sound. The choice belongs to this browser, so whoever else listens to the same radio keeps their own.

## Evidence

- test: the sound runs as far behind as the listener chooses
- test: test/sound-delay.test.mjs
- test: test/listening-again.test.mjs
- doc: **Lets you choose how far the sound runs behind.**
- explained: This is how much sound the page keeps in hand
- ui: delay-short
- opens: ?f=98.000&m=wfm&listen=99.1
- module: src/sound-delay.js
- module: src/cushion.js

## Existence

- api_mcp: not applicable, the delay is made in the page of each listener; the server sends the sound as it comes and holds nothing of it
