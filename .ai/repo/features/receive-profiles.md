---
schema: feature/v1
id: receive-profiles
kind: feature
title: Add a receiver of your own while the radio plays
short_title: Your own receivers
headline: A receiver is a short script: write it, add it, and it is on the dial.
summary: What a radio receives is a profile, data checked against the contracts of the compiled receivers; put in while it runs, the page, HTTP, MCP and WebMCP have it at once, with its own settings.
status: stable
weight: 21
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, profiles/README.md, .ai/repo/adrs/0026-receivers-are-profiles.md]
tags: [receiver, extensibility]
---

## What it does

A package says which compiled receiver runs, the range of each setting and how it is shown. It is checked whole, with everything installed, and then it is there: in the list beside the dial, in links, over HTTP and for agents. A server keeps it for all its radios; the public page keeps it in your browser.

## What it does not do

It adds no new kind of demodulation: a profile sets a compiled receiver and cannot change its inside. A package your browser keeps does not run on somebody else's radio, and that radio says so.

## Evidence

- test: a receiver of your own: the example is checked, added, received with and taken out
- test: the same package, whole: the page, HTTP, MCP and WebMCP tell one story of it
- test: on the public page the browser keeps it, receives with it, and the server says it has none
- test: a_package_put_in_while_the_radios_run_is_received_everywhere
- example: docs/examples/profiles/voice-narrow.rhai
- doc: **Receivers of your own.**
- explained: what this radio receives can be chosen
- ui: btn-profiles
- api: /api/profiles
- mcp: receiver_apply
- opens: ?f=446.100&sr=2&m=nfm
- module: native/profile/lib.rs
- module: native/server/profiles.rs
- module: src/profiles.js
