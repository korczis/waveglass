---
schema: feature/v1
id: remote-radio
kind: feature
title: A radio at home, opened from the public page through NAT
short_title: Radio over the internet
headline: Open your home radio, see who can tune and save a verified key for the next visit.
summary: Hear a shared radio over WebRTC without forwarding a port. Use a private link or paste a key to unlock tuning. The browser remembers verified access for each radio and shows when you can only listen.
status: stable
weight: 136
rules: [project.new-code-tested, project.layers-stay-apart, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0007-radio-behind-nat.md, .ai/repo/adrs/0013-the-rendezvous-at-home-behind-a-gate.md, .ai/repo/adrs/0014-a-relay-where-no-direct-way-exists.md, .ai/repo/adrs/0018-a-guest-has-a-key-of-its-own.md]
tags: [server, remote, webrtc]
---

## What it does

It lists the radios waiting now with what each covers, on request only those that receive what is tuned, and connects to the one you choose. The spectrum, the sound, the station's data and the radio's own gains work as they do beside it, and with its key so do tuning and scanning. The page shows the round trip and gives you back what you had when you disconnect. The address keeps the radio, so a link opens it, and a radio that is away, restarting or full is called again until it answers. Whoever holds the key can copy a link that carries it, and the one who opens the link can tune too. A link that names a frequency or a module tunes nothing by being opened: the page says what was asked and offers it with one press. A guest gets a link with a key of its own (`waveglass guest add`), which tunes or only listens, and revoking it ends the guest's connection too.

## What it does not do

The published page's rendezvous takes only the radios enrolled there; for others you run your own. Two networks that both hide their ports need the relay its owner sets up; without one the page says there is no direct way. It does not send the channel's IQ, so the receiver runs beside the radio. It transmits nothing. It does not hide what a direct connection shows: each side learns the other's public address.

## Evidence

- test: the public page lists the radios that wait, and those that receive what is tuned
- test: a page with no rendezvous asks nobody and says so
- test: anyone sees and hears a radio behind NAT, and only its key tunes it
- test: a lost connection comes back by itself, however long the radio is away
- test: the radio's own program starts again: the picture returns, and nobody is shown another one meanwhile
- test: one_public_address_is_enough_for_an_answer
- test: servers_that_do_not_answer_leave_the_direct_way
- test: a shared link calls a radio that is away until it answers, and lets go when told to
- test: a link opens its radio though the simulated one of the page does not load, and that one is asked for again
- test: a link opens its radio though the simulated one of the page hangs while it loads, and that one is asked for again
- test: the simulated radio that loads late is shown, but not while the radio of a link is still called
- test: a module of one's own that is read late is what the link asks for, and is not said to be missing
- test: a link with the key lets whoever opens it tune, and the key goes to no server
- test: the landing leads to the real radio, and a link to the root with the key lets a friend tune it
- test: a listener who leaves makes room at once for the next one who waits
- test: everybody_sees_and_hears_and_only_the_key_tunes
- test: a_radio_for_the_key_alone_refuses_the_others_and_gives_a_place_back
- test: only_an_enrolled_radio_waits_and_says_only_what_the_schema_allows
- test: the_answer_without_the_key_names_no_address_inside
- test: two_networks_without_a_direct_way_meet_at_the_relay
- test: a_guest_gets_what_its_key_allows_and_no_address_inside
- test: a_guest_has_a_key_of_its_own_until_it_is_revoked
- test: revoked, a guest is let go at once and the link opens nothing, and the other guest stays
- test: a_radio_that_asks_anew_gets_the_caller_not_its_older_question
- doc: **Opens a radio at home from anywhere.**
- explained: The browser and the radio connect directly and encrypted
- ui: btn-remote-leave
- ui: btn-unlock
- ui: btn-remote-forget
- ui: btn-remote-share
- test: a frequency asked for before a radio only its key tunes is named, and tuned once the key is there
- test: a link with the key offers its frequency and its module with one press, and opening it moves nothing
- test: a link opened where the key is kept offers the same, until somebody tunes the radio otherwise
- test: a radio at work is taken over for what a link asked only when the reader says so, and the card of who has it stays free
- test: a link with a frequency and its module goes where its card says, and until it is answered it is the page's address
- test: nothing but the press takes from a link: not Play after it was left, and not a key that comes while the radio plays
- test: a radio that scans is asked about while it scans, and is taken from its job only when the reader says so
- test: while its radio is still called, a link stays a link to that radio, and a press the connection lost can be repeated
- ui: offer-yes
- opens: #run
- module: native/server/rendezvous.rs
- module: native/server/remote.rs
- module: src/patience.js

## Existence

- api_mcp: not applicable, the rendezvous is a program of its own beside the radio's API; on the radio's network an agent uses the radio's own tools, and in the browser WebMCP answers from the radio the page shows (row Agents)
- deployed: not applicable, the radios stand at homes, not on Pages; gate.yml asks the public gate every day whether home and a radio answer, and CI runs the whole way in Chrome over a real WebRTC connection before every deploy
