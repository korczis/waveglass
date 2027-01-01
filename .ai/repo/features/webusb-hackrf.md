---
schema: feature/v1
id: webusb-hackrf
kind: feature
title: Drive a HackRF on this computer from the page, over WebUSB
short_title: HackRF over WebUSB
headline: Plug a HackRF into your computer and listen from the public page, with no server.
summary: src/usb.js speaks libhackrf's own vendor requests (receive only), opens the radio at a chosen rate, draws the spectrum from its 8-bit IQ and hands each transfer to algoglyph's receiver in a Worker.
status: stable
weight: 100
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0003-webusb-radio.md]
tags: [usb, receiver]
---

## What it does

It opens, tunes, receives from and releases a HackRF One over WebUSB, and says why when it cannot.

## What it does not do

It sends no request that transmits, and it does not drive an SDR of another protocol: a driver file can rename and narrow this one, not teach the page a new one. Its browser test drives a model of the radio; a run with a real HackRF is not recorded yet.

## Evidence

- test: a HackRF over WebUSB: opened by a click
- test: the HackRF's station is demodulated in this browser
- test: the paths a radio takes rarely
- test: a browser without WebUSB says so
- doc: ### A HackRF on this computer (WebUSB)
- explained: this browser has no WebUSB
- ui: add-connect
- opens: ?f=99.000&m=wfm
- module: src/usb.js

## Existence

- api_mcp: not applicable, the radio hangs on the visitor's own computer and only the page reaches it; there is no server for an HTTP route, and the page's WebMCP tools (row Agents) answer from it
