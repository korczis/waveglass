---
schema: feature/v1
id: shared-server
kind: feature
title: One small program shares the radio with every browser, script and agent
short_title: One radio, shared
headline: Run one server next to your HackRF and everyone on your network tunes the same radio.
summary: waveglass serve opens the device when the first viewer or listener arrives, streams frames, audio and IQ, validates and rate-limits tuning, asks for a bearer token when one is set, and releases the device a few seconds after the last one leaves.
status: stable
weight: 130
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0001-name-and-scope.md]
tags: [server]
---

## What it does

It serves the page, the HTTP API and its OpenAPI document, and the station card says which device and revision it runs. When another viewer or an agent retunes the radio, every open page follows; when the server sets an access token, the page asks for it and keeps it in that browser. When the radio is missing or its cable is pulled, every open page says so with the cause and what to check, the server tries again every two seconds, and the spectrum returns without a reload. When somebody retunes the radio to where there is nothing to hear, the page stops the sound of whoever listened and says why. The sound begins again by itself once the same frequency can be heard, unless the listener pressed Stop meanwhile; at another frequency the page only says where the radio is.

## What it does not do

It does not transmit, and it does not record anything to disk.

## Evidence

- test: station card names the device and the served revision
- test: one radio for all: a page follows what another viewer tunes
- test: a shared radio somebody else retunes: the page says why it is silent, and plays again when the station is back
- test: a radio with an access token
- test: a_bridge_and_a_web_server_are_two_programs
- test: a_token_guards_the_tuning_and_the_admin_key_the_antennas_voltage
- test: a_radio_that_is_not_there_is_an_answer
- test: a_radio_that_fails_says_so_and_is_tried_again
- test: a missing radio: the page says so
- test: the_page_and_the_documents_are_served_and_other_sites_only_as_named
- doc: **Shares one radio.**
- explained: Where the receiver runs
- ui: station-list
- api: /api/status
- mcp: status
- opens: #run
- module: native/server/hub.rs
- module: native/server/ws.rs
