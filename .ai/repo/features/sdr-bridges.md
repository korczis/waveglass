---
schema: feature/v1
id: sdr-bridges
kind: feature
title: The radio on one machine, the page on another, found by UDP broadcast
short_title: Radio bridges
headline: Put a small radio bridge next to each antenna and open them all from one page.
summary: The server splits into a radio bridge (the radio and its HTTP API) and a web server (the page and a gateway, with no radio); the web server finds bridges by UDP broadcast or by its settings, and the page chooses among them. What a radio offers is a JSON record, so another SoapySDR radio is another record.
status: stable
weight: 135
rules: [project.new-code-tested, project.layers-stay-apart, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0005-radio-web-and-bridges.md]
tags: [server, discovery, drivers]
---

## What it does

It lists the radios a web server reaches in the top bar's selector when there is more than one, keeps the chosen one in the address, and sends every request, stream and tune to it. The gain sliders and switches are the chosen radio's own. A bridge that goes away is said on the page, and its spectrum returns by itself. Discovery is off until you ask for it, and a beacon names no address.

## What it does not do

It does not authenticate a network: anyone on it can announce a bridge, so a bridge that was only heard never gets an access token and never replaces a configured one as the default. It does not send raw wideband IQ between machines. The RTL-SDR's bias tee has not been tried on hardware.

## Evidence

- test: one radio needs no choice, a second one shows the list
- test: a choice switches the radio, keeps it in the address
- test: a bridge that goes away is said, and comes back by itself
- test: another kind of radio brings its own controls
- test: a_bridge_and_a_web_server_are_two_programs
- test: a_bridge_that_announces_itself_is_found
- test: a_stream_comes_as_it_is_made_ends_when_it_falls_silent_and_its_reader_can_leave
- test: a_bridge_is_where_its_datagram_came_from_and_expires
- test: every_web_server_of_the_machine_hears_a_radio_that_only_the_machine_reaches
- test: a_machine_without_the_group_still_hears_the_network
- test: nothing_is_listed_before_the_machine_answers_as_that_bridge
- test: a_token_never_goes_to_a_bridge_that_was_only_heard
- test: every_example_makes_a_record
- test: no_layer_reaches_up_or_sideways
- doc: **Finds radios on the network.**
- explained: This page's server reaches each of these radios
- ui: radio-panel
- api: /api/bridges
- mcp: bridges
- opens: #run
- module: native/server/discovery.rs
- module: src/bridges.js

## Existence

- deployed: not applicable, it needs radio bridges on a network and the public Pages serves no server; CI runs it in Chrome against two bridges and a web server before every deploy
