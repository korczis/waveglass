---
schema: feature/v1
id: radio-selector
kind: feature
title: Every device in one list in the top bar, your own at home included
short_title: Radio selector
headline: Open your own radio from the public page, straight over your network or VPN, with no server between them.
summary: One button in the top bar says which radio you hear and how it fares, and its list holds every other one alike; those far away, on this computer, at an address, on the network and the simulated one. A new kind of device brings its own name and settings, and the page draws them. The public https page reaches a radio by its address through the browser's own permission for the local network, when the radio names the site with --origins.
status: stable
weight: 137
rules: [project.devices-are-data, project.new-code-tested, project.layers-stay-apart, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0008-one-selector-one-board.md, .ai/repo/adrs/0021-devices-are-data.md]
tags: [server, ui, remote]
---

## What it does

It names the radio in use and its state, and opens with a click or `C`. The panel moves by the arrow keys, closes with Escape and is a sheet at the bottom of a phone. **Add a radio** asks for its type; the ways to connect that type and its own settings then appear under it, drawn from its record. A type that cannot be used here says why. When the page has only its simulated radio, it asks once which real ones wait and says how many can be heard; it connects none. **Find a radio on this computer** looks at the address a server here has by default, on a click. A driver file of your own, a script or JSON, adds a type without a new build: on a server, or in this browser alone. The settings of the open device are drawn from its own description. A radio that does not open leaves the page with the one it had and says why: the browser's permission, the network, or the radio's own list of sites. An address is kept in this browser, opened again on the next visit when the browser need not ask, and never put into the page's address. A radio you choose while the page still starts is the one you get: neither a link nor the radio of last time takes its place. A radio's own page links to the public one with its address after the `#`, which a browser sends to nobody.

## What it does not do

It does not find a way through NAT by itself: this computer must reach the radio, on its network or over a VPN. It works in Chrome and Edge, which ask about the local network; another browser may refuse, and the page says so. A page cannot hear how the servers of a network announce themselves, so a radio on another computer is added by its address. It never tunes a radio because you opened it, and never starts the sound. A driver file is data: it teaches the page no new protocol, reaches no file and no network, and cannot switch on a voltage on the antenna by default.

## Connection

- role: selector
- sources: server, bridge, address, WebRTC, WebUSB, simulator
- companion: flipper-zero

## Evidence

- test: test/radios.test.mjs
- test: without USB and serial ports every type still says how it can be connected
- test: the list of types reaches Web Serial on a phone before a server answers
- test: test/add-radio.test.mjs
- test: a Flipper recovers while the same radio keeps playing
- test: a late network answer cannot replace a newer USB radio
- test: a failed or superseded HackRF open releases its handle
- test: a radio at an address: its spectrum, tuning with its key, sound
- test: the real radios that wait are told of once, and none is connected
- test: a radio on this computer is looked for by a click
- test: each reason a radio cannot be opened is said, and the page keeps the radio it had
- test: the top bar says which radio this is, and its panel is worked by keys alone
- test: a second device stands beside it, with its own controls
- test: a loss is said everywhere at once
- test: on a phone it is a sheet over the page, every target 44 px
- test: a device just chosen in the browser's window is taken, though the browser refuses to list its devices
- test: the server's list that comes late takes neither the focus nor the caret from who is writing
- test: a radio chosen while the page starts is not replaced by the one of last time
- test: only_a_named_site_or_its_own_page_tunes
- test: a_page_is_the_servers_own_only_under_a_name_no_stranger_can_own
- doc: **Opens your own radio from the public page.**
- explained: This page goes straight to the radio
- ui: btn-radio
- ui: btn-add
- ui: add-connect
- ui: btn-find
- ui: btn-waiting
- api: /api/drivers
- api: /api/bridges
- api: /api/entities
- mcp: bridges
- mcp: entity
- opens: ?pane=radios
