---
schema: feature/v1
id: app-explained
kind: feature
title: The radio explains what is on screen, shows the mode's signal chain live, and links every entity to its page
short_title: The radio explains itself
headline: Open Explain and read what the spectrum, waterfall, meters, stereo and RDS show, follow the signal chain of the mode with the receiver's readings at each stage, and open any station, band, mode or stage on its own page.
summary: An Explain view (the button, E, explain=1 in the link) says what each part of the screen shows and draws the mode's stages from server/dsp-chain.json with what the receiver reads at each; the breadcrumb, the mode, the bands, the signals, the memories and every stage link to their pages from server/entities.json, by their address on the site and in a new tab.
status: stable
weight: 150
rules: [project.new-code-tested, project.every-entity-has-a-page, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [ui, dsp, information-architecture]
---

## What it does

It explains the radio in the radio: a sheet under the dial on a phone and a panel over the sidebar's column from 1024 px, so the dial, the meters and the spectrum it explains stay in view. The signal chain of the mode in force lists its stages in order, each with the receiver's reading there while you listen (RBW, the channel's level, the audio SNR, the pilot and the stereo share, the RDS blocks, where the high blend cuts the treble), and each opens its stage page. The breadcrumb names the band in view and the invented station you hear; the mode, every band, a signal or a memory that is a known station link to their pages. It also says how the page is connected now (a radio host, the simulated radio, the public demo or a HackRF over WebUSB, in the topology guide's own words) and links every guide; the figures of the topology, the architecture and the hardware open on the radio's state: its arrangement, its mode, its rate and gains.

Every control says what it does and its key in a tip, on a hover and when the keyboard comes to it (`src/tips.js`).

## What it does not do

It names no station on a real band: a station link appears only while the air is simulated, because the invented stations are the only ones with pages. It opens no page in place of the radio: a link opens a new tab, so what plays keeps playing.

## Evidence

- test: the radio explains itself: Explain and E open the view
- test: every entity on screen links to its page
- test: the explain view leaves the dial in view
- test: the drawer is Flowbite's Drawer
- test: a control says what it does
- doc: The radio's sidebar links to them by their address on the site
- explained: Each stage opens its own page, in a new tab, so the radio keeps playing
- ui: btn-explain
- ui: explain-chain
- api: /api/entities
- mcp: entity
- opens: ?f=98.000&m=wfm&listen=99.1&explain=1
- module: src/tips.js
