---
schema: feature/v1
id: frequency-modules
kind: feature
title: A frequency leads to a module that brings its receiver, decoders and view
short_title: From a frequency to a view
headline: Five steps show how the frequency on the dial became what you see, and each can be pressed.
summary: The frequency alone picks a module, a band's script or a place of the frequency plan, and the module brings the receiver, the decoders and the panels. The page draws the way in five steps that explain themselves; a link needs only a frequency or a module's name.
status: stable
weight: 26
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md, bands/README.md]
tags: [ui, receiver]
---

## What it does

The closest hold on the frequency wins: a channel, a part, then the whole band. The steps frequency, module, receiver, decoder and view stand under the band's name. Point at one and it says why; press it to go elsewhere, change the script, take the module's receiver, see what was decoded or turn to the next panel. A script that asks for a panel nothing could fill is refused. A module of your own is written where there is none, kept in this browser, and saved to or opened from a file.

## What it does not do

A receiver picked by hand stays, whatever band the dial goes to, until Auto is pressed; until then the receiver follows the frequency. A link names a module and never carries a script.

## Evidence

- test: the way from the frequency to the view is drawn
- test: a link needs only a frequency or a module
- test: a module of one's own is written where there is none
- test: the receiver follows the dial until one is picked by hand
- test: a kept module that does not run, or has a name every object has
- example: examples/module.mjs
- example: examples/bands/site-868.rhai
- doc: **Shows how a frequency became a view.**
- explained: The dial is here, and this chooses the rest.
- ui: btn-band-edit
- ui: band-open
- api: /api/module
- mcp: module
- opens: ?module=airband
- module: src/modules.js
- module: native/server/modules.rs
- module: src/auto-receiver.js
