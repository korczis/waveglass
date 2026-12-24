---
schema: feature/v1
id: shared-server
kind: feature
title: One small Python process shares the radio with every browser, script and agent
short_title: One radio, shared
headline: Run one server next to your HackRF and everyone on your network tunes the same radio.
summary: server/waveglass.py opens the device when the first viewer or listener arrives, streams frames, audio and IQ, validates and rate-limits tuning, asks for a bearer token when one is set, and releases the device a few seconds after the last one leaves.
status: stable
weight: 130
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0001-name-and-scope.md]
tags: [server]
---

## What it does

It serves the page, the HTTP API and its OpenAPI document, and the station card says which device and revision it runs. When another viewer or an agent retunes the radio, every open page follows; when the server sets an access token, the page asks for it and keeps it in that browser. When the radio is missing or its cable is pulled, every open page says so with the cause and what to check, the server tries again every two seconds, and the spectrum returns without a reload.

## What it does not do

It does not transmit, and it does not record anything to disk.

## Evidence

- test: station card names the device and the served revision
- test: one radio for all: a page follows what another viewer tunes
- test: a radio with an access token
- test: test_status_describes_the_simulated_station
- test: test_tuning_needs_the_bearer_token_when_one_is_set
- test: test_a_missing_radio_is_reported_to_viewers
- test: test_an_unplugged_radio_is_reported_and_picked_up_again
- test: a missing radio: the page says so
- test: test_page_serves_the_app_by_default
- doc: **Shares one radio.**
- explained: Where the receiver runs
- ui: station-list
- api: /api/status
- mcp: status
- opens: #run
