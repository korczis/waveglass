---
schema: feature/v1
id: radio-selector
kind: feature
title: Every radio in one place in the top bar, your own at home included
short_title: Radio selector
headline: Open your own radio from the public page, straight over your network or VPN, with no server between them.
summary: The top bar shows which radio you hear. Choose a server, network radio, address, internet radio, USB HackRF or simulator there. Connect a Flipper Zero alongside any of them. The public page can reach a radio directly with local network permission when the radio allows the site with --origins.
status: stable
weight: 137
rules: [project.new-code-tested, project.layers-stay-apart, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0008-one-selector-one-board.md]
tags: [server, ui, remote]
---

## What it does

It names the radio in use and its state, and opens with a click or `C`. The panel moves by the arrow keys, closes with Escape and is a sheet at the bottom of a phone. A radio that does not open leaves the page with the one it had and says why: the browser's permission, the network, or the radio's own list of sites. An address is kept in this browser, opened again on the next visit when the browser need not ask, and never put into the page's address. A radio's own page links to the public one with its address after the `#`, which a browser sends to nobody.

## What it does not do

It does not find a way through NAT by itself: this computer must reach the radio, on its network or over a VPN. It works in Chrome and Edge, which ask about the local network; another browser may refuse, and the page says so. It never tunes a radio because you opened it, and never starts the sound.

## Connection

- role: selector
- sources: server, bridge, address, WebRTC, WebUSB, simulator
- companion: flipper-zero

## Evidence

- test: test/radios.test.mjs
- test: the USB shortcut focuses the explanation when neither API is available
- test: the radio selector reaches Web Serial before a server answers
- test: a Flipper recovers while the same radio keeps playing
- test: a late network answer cannot replace a newer USB radio
- test: a failed or superseded HackRF open releases its handle
- test: a radio at an address: its spectrum, tuning with its key, sound
- test: each reason a radio cannot be opened is said, and the page keeps the radio it had
- test: the top bar says which radio this is, and its panel is worked by keys alone
- test: on a phone it is a sheet over the page, every target 44 px
- test: only_a_named_site_or_its_own_page_tunes
- test: a_page_is_the_servers_own_only_under_a_name_no_stranger_can_own
- doc: **Opens your own radio from the public page.**
- explained: This page goes straight to the radio
- ui: btn-radio
- ui: btn-radio-flipper
- ui: btn-usb
- api: /api/bridges
- api: /api/entities
- mcp: bridges
- mcp: entity
- opens: ?pane=radios
