---
schema: feature/v1
id: private-radio
kind: feature
title: Listening can need a key, and the server then announces itself to nobody
short_title: Private radio
headline: Let only those with a key see and hear your radio.
summary: With WAVEGLASS_LISTEN=key the spectrum, the sound and the raw signal need a key; the page enters once with a session that only listens, programs send the key, whoever guesses is shut out for a while, who is connected is in sight, and the server announces itself to nobody. The default is open, as before.
status: stable
weight: 131
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md, docs/guides/topology.md, .ai/repo/adrs/0034-listening-can-need-a-key.md]
tags: [server, security]
---

## What it does

It closes every path of the server but a short list: the page and its files, whether the server runs, and the entrance. `waveglass listen-key` makes the key and shows it once; the server keeps its digest. The tuning token and the admin key open listening too, and the listening key does nothing but listen. The page sends the key once and gets a session in a cookie no script reads; it ends after 12 hours, when the listener leaves, and with the server, and its running streams end with it. Whoever holds the tuning token or the admin key sees who is connected, since when and from which address. Only running streams are counted, not answers asked for one by one; an agent stands there under the server's own address, and who comes through the rendezvous or a proxy under that program's, unless `WAVEGLASS_CALLERS` names the proxy.

## What it does not do

It encrypts nothing: over plain HTTP the key and the sound can be read on the way, and the page says so when it is opened from another machine. It hides neither the open port nor the radio's own emissions, and it does not protect against whoever controls the machine. An address that shows five wrong keys is shut out for a minute, with everybody who shares it; against many addresses only the length of the keys holds. The program that waits at the rendezvous lets in whom its own setting says.

## Evidence

- test: without_a_key_every_path_is_closed_but_those_of_a_short_list
- module: native/server/entrance.rs
- module: src/entrance.js
- test: every_request_a_server_answers_is_an_operation_with_the_same_key
- test: every_request_takes_its_key_and_no_less
- test: three_keys_open_listening_and_nothing_like_them
- test: who_listens_tunes_nothing_manages_nothing_and_powers_no_antenna
- test: the_page_enters_once_and_an_ended_session_ends_its_streams
- test: a_session_ends_when_its_time_is_over_and_the_oldest_makes_room
- test: who_is_connected_is_told_to_the_token_and_the_admin_key_alone
- test: an_address_that_guesses_is_shut_out_for_a_minute_and_no_other_is
- test: after_five_wrong_keys_no_key_is_looked_at_and_sessions_go_on
- test: behind_a_proxy_that_is_named_each_caller_has_a_limit_of_their_own
- test: the_guard_itself_refuses_the_wrong_kind_of_key
- test: a_stream_that_begins_after_its_session_has_left_does_not_play
- test: a_private_server_says_when_its_token_looks_thought_of
- test: a_private_radio_is_reached_with_its_key_by_who_was_given_it
- test: without_the_word_key_nothing_changes
- test: the_key_of_a_web_server_is_lent_to_nobody
- test: a_proxy_of_the_environment_is_not_given_the_key
- test: a_proxy_is_given_no_secret_of_the_server_and_no_admin_key
- test: a_proxy_carries_a_secret_over_https_alone
- test: a_session_is_no_way_to_try_keys
- test: the_process_of_a_radio_is_told_no_key
- test: a_private_bridge_sends_no_beacon
- test: a_private_server_starts_with_a_listening_key_or_not_at_all
- test: a private radio: the page enters with its key, listens, leaves, and is turned away
- doc: **Listens in private.**
- explained: This radio is heard only with a key
- ui: entrance
- api: /api/enter
- mcp: status
- opens: #run

## Existence

- deployed: not applicable, a private radio stands on the machine of whoever owns it and the public Pages serves no server; CI enters one in Chrome before every deploy
