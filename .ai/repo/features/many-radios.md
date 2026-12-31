---
schema: feature/v1
id: many-radios
kind: feature
title: Many radios on one server, added, switched and set up in the page
short_title: Many radios
headline: Plug in another radio, press Find devices, and it plays beside the first one.
summary: One server runs every radio you configure, each as a process of its own, so one that breaks or is changed leaves the others playing. The page finds the devices plugged in, adds, names, switches and removes radios, gives each the tuning it starts with, exports and imports the set, and keeps all of it over a restart. Managing takes the server's admin key; listening and tuning do not.
status: stable
weight: 136
rules: [project.new-code-tested, project.layers-stay-apart, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0015-one-server-many-radios.md, .ai/repo/adrs/0028-a-radio-has-a-job.md]
tags: [server, ui]
---

## What it does

The view opens from the radio's panel in the top bar. A radio's form comes from its driver's record, so a new driver needs no code in the page. A driver of your own is a script in Rhai that may stand on a shipped one; `waveglass driver check` says what is wrong with it, with line and column. A form is a draft until it is saved, and how the radio fares is read beside it, never into it. When somebody else saved the same radio meanwhile, both versions are shown and you choose. An import says what it would change before it does. Any number of people listen to one radio, because the server hands each stream on. On the public page, which has no server, the view works on invented radios. A radio can have a job, which it does with no page open. With `watch` it stands on a band and the server says when it last received, the noise floor and the strongest signal. With `decode` the server keeps what the thermometers, contacts, remotes or aircraft of the band said, within a bound of number and age. With `scan` it goes through a range wider than it sees at once, and the page lists what it found, each with its sound, its band and the grounds for its name. With `listen` it stays on one station, and whoever opens it hears it at once. The job is set in the page, on the radio's card or beside its band, with only the fields of that kind and that radio, and from the command line or the API; a refusal stands under the field it names. What a decoder read is listed in the page, the newest first.

## What it does not do

It gives no guest from the internet a way to manage radios, and an agent has no tool for it either: that takes the admin key. An import never puts a voltage on an antenna and starts no new radio. A job records no samples, what it decoded or found is forgotten when the server restarts, and a page never starts a sound by itself. An agent reads jobs and their results and changes none. Who took a radio over is told by a word, not by a name. A HackRF and an RTL-SDR were received at once through one server on Linux, their spectra only; the process of one was killed, it came back by itself, and the other played on.

## Evidence

- test: a found device becomes a radio: its form comes from its driver, a wrong frequency is refused, and it is saved
- test: a radio added by hand is switched on, keeps the tuning it has, and opens from its card
- test: two operators at one radio: both versions are shown, and nothing is lost unseen
- test: an export comes back as an import, shown before it is done, and starts nothing new
- test: without a server the view is an example, on a phone too, in Czech too, light and dark
- test: the static page sets up invented radios: it finds a device and adds it, saying it is an example
- test: a page reads two radios and sound over one WebSocket
- test: one_websocket_carries_two_radios_and_a_strange_page_none
- test: a radio plays while another is switched off, and it comes back to its reader by itself
- test: radios_are_added_changed_switched_and_removed_while_the_others_play_and_a_restart_remembers
- test: an_import_starts_nothing_new_and_puts_no_voltage_on_an_antenna
- test: a_driver_of_ones_own_drives_its_radio_and_a_broken_one_says_why
- test: what_would_do_damage_or_is_no_record_is_refused_with_its_reason
- test: a_radio_does_its_job_with_no_page_open_and_is_tuned_elsewhere_only_by_who_takes_it_over
- test: a_job_waits_for_who_uses_the_radio_and_not_for_who_only_looks
- test: a_radio_decodes_a_band_with_no_page_open_and_everybody_who_sees_it_reads_what_it_kept
- test: a_job_that_powers_an_antenna_or_says_what_it_may_not_is_never_saved
- test: no_voltage_stays_on_an_antenna_through_a_job
- test: a_radio_at_work_is_tuned_elsewhere_only_by_who_takes_it_over
- test: a_radio_that_was_taken_goes_back_when_they_are_gone_or_had_it_long_enough
- test: a_job_nobody_here_understands_costs_its_radio_the_job_and_nothing_else
- test: a_job_of_a_newer_server_stops_no_radio_and_an_import_starts_no_stopped_one
- test: a radio does its job with no page open, waits for a page that listens, and is taken over and given back
- ui: taken
- doc: **Give a radio a job.**
- doc: **Or set them up in the page.**
- explained: Each radio runs as a process of its own, so changing one leaves the others playing.
- ui: btn-setup
- api: /api/radios
- api: /api/readings
- test: a_radio_that_listens_keeps_its_station_and_comes_back_to_it
- test: a_job_its_radio_cannot_do_is_refused_by_the_field_that_is_wrong
- test: a job is set in the page with the fields of its radio, a refusal stands under its field, and what is decoded is listed
- test: a radio that listens is heard by whoever opens it, and keeps its station until it is taken over
- test: the form of a job on a phone, every kind of it, in Czech too
- example: examples/jobs/listen-fm.json
- example: examples/jobs/watch-433-mhz.json
- example: examples/jobs/decode-433-mhz.json
- example: examples/jobs/scan-fm.json
- example: examples/drivers/attic-fm.rhai
- example: examples/drivers/hackrf-behind-lna.rhai
- example: examples/drivers/airspy-mini.rhai
- ui: job-view
- api: /api/jobs
- mcp: jobs
- mcp: bridges
- mcp: readings
- opens: ?setup=1
- module: native/server/registry.rs
- module: src/setup-model.js
