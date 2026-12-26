# Second round: the revised design, with streams for many consumers and a configuration page

You are an independent reviewer of an open-source browser SDR (waveglass). Be critical and concrete: name the
failure, then the fix. English, at most 900 words, sections numbered as the questions. Use no tools and read
no files: everything you need is here.

## Context

Today one Python process owns one SoapySDR radio and serves the page and an HTTP API: status, tune, SSE
spectrum frames (10/s, about 8 kB each), 48 kHz stereo PCM (192 kB/s), one channel's IQ (1.6 MB/s). Fixed by
the owner: a new Rust server owns the page, the API and the settings and supervises one worker process per
radio (today's Python worker for now); management needs an admin key; tuning stays open to the network; no
new Python; Rhai where it fits; the page manages radios live and the settings persist.

## The design after the first round

1. **Worker contract.** HTTP on a loopback port of the system's choice, announced as one JSON line on stdout. A
   per-start secret on every route. The parent hands over the evaluated driver record as a file, applies the
   start-up tuning before it calls the radio ready, and the worker exits when its stdin ends, so no orphan
   outlives the parent. Any program in any language that keeps this is a worker.
2. **Two states, not one.** Process: off, starting, up, failed. Device: idle, streaming, missing, busy, ambiguous.
   One owner thread per radio, a generation number per start, the device claimed before the start and released
   after the process is reaped. Backoff doubles from 1 s to 60 s and never gives up while the radio is on.
3. **Drivers in Rhai**, pure: a script returns a record and declarative match rules; `base("rtlsdr")` builds on
   another. No hooks, no commands. A switch that puts voltage on an antenna is `guarded`: only the admin.
4. **Identity.** driver + serial + USB port path. A unique serial wins; equal serials need the path; otherwise
   the radio says `ambiguous` and opens nothing.
5. **Settings.** `radios.json`, written by the server only (temp file, fsync, rename, previous copy kept), with a
   revision: a change made from an older one is refused with 409. An unreadable file is never overwritten.
6. **Writes.** JSON content type, Origin and Host checked, admin key in a header, only its hash stored, and
   loopback is never treated as admin, because the remote-access program calls from loopback.
7. **Many consumers.** The Rust front holds at most ONE upstream stream per radio and kind and fans it out.
   Each reader has a bounded queue: spectrum drops to the newest frame; audio and IQ lose the oldest and the
   reader is told how much; a reader that stays behind is closed. The upstream closes when the last one leaves.
   - SSE: spectrum and radio state, as today.
   - WebSocket: one socket, several subscriptions `{radio, kind}`; JSON text for frames and state, binary with a
     small header (subscription, sequence, sample time) for audio and IQ.
   - MCP: Streamable HTTP beside today's stdio. Radios are resources (`waveglass://radio/<id>/state`, `/spectrum`)
     with subscriptions that say "changed" at most once a second, plus a bounded `watch` tool that sends progress
     and returns a digest. No audio or IQ over MCP: the tool answers with the stream's URL.
8. **Configuration page.** Its own route: list of radios, detail with sections (identity, device, start-up tuning,
   gains, guarded switches), an "add" flow that lists found devices, state and last error, per-radio log. Changes
   are a draft until Save; a conflict shows both versions field by field. Import and export of the same JSON,
   with a dry run that shows the difference. An export never holds the key, tokens or serials unless asked for.
9. **DSP.** Two radios need no new algorithm to run. Candidates with an honest use: an oscillator-offset (ppm)
   estimate from a known carrier, and noise-floor and gain comparison between receivers. Coherent combining of
   unsynchronised dongles was rejected.

## Questions

1. Fan-out: is it right in the front, and what is wrong with the queue policy for each kind? What must a WebSocket
   protocol have from day one that is painful to add later?
2. MCP: is this the right use of resources, subscriptions, progress and tools? What do real clients ignore?
3. The configuration page: which states and edge cases are missing? Is draft-then-save right when tuning is live?
4. The state machine: find a sequence of events that still leaves it wrong.
5. The security model: find the cheapest remaining attack.
6. Which one of these nine points would you cut or postpone, and which one is under-designed?
7. An order of delivery in at most five steps, each useful alone.
