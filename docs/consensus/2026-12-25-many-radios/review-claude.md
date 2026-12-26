# Review by an independent Claude agent that read the code, 2026-12-25

It saw `brief.md` and the worktree, not the conversation that led to them, and it was asked afterwards about
the streams and the configuration page. Its findings, shortened; file and line as it gave them, for `4f2f028`.

**What holds today and must change first**

- Another site can tune the radio through a visitor's browser, bias tee included: POST checks neither Origin
  nor Content-Type (server/web.py:158). Nothing checks Host, so DNS rebinding works.
- The remote-access program demands exactly one radio at its address (server/gateway.py:99). With a second
  one it would end at its next start and restart for ever (server/remote.py:407).
- The unit has `ProtectSystem=strict` and no `StateDirectory`, so nothing could be saved.

**Worker**

- `WAVEGLASS_TOKEN` guards tuning alone; reads are open. The per-start secret has to cover every route.
- Unplugging does not end a worker, it retries inside (server/radio.py:343). The supervisor must read
  `radio.error`, and restart only after an exit or a hang.
- "Ready" is not "device open": the device opens for the first viewer and closes 3 s after the last.
- A late port line can revive a radio switched off meanwhile: a generation number for each start.
- Orphans: end when stdin ends. Not Linux's parent-death signal, which fires when the starting thread ends.
- A restarted worker is back at 98 MHz: the start-up tuning goes in before the radio is called ready.

**Drivers**

- A record's `library.command` is run by the server (server/radio.py:410), so a "pure" user script could run
  a program: refuse it in user drivers. No hooks. `match` as data, scored in Rust.
- The worker reads only the repository's records: give it the evaluated record as a file.

**Streams**

- One hub per radio and kind in the Rust front; the upstream closes with the last reader. The front then
  reports the viewers, because the worker sees one.
- Bounded queues that drop the oldest: whole stereo blocks, whole IQ blocks. Close a reader that stays behind.
- CORS does not cover WebSocket: check Origin at the handshake.
- MCP: bounded `watch` tools over Streamable HTTP, fed by the same hubs, and the stream's URL for programs.
  Subscriptions later, for state and never for frames. Today's server handles one message at a time, so a
  long watch would hold up even a ping.

**Configuration**

- A revision for each radio, so edits to different radios never collide. A 409 keeps the draft and shows both.
- An import is previewed, applied whole, starts new radios switched off, and never brings a guarded switch on.
- An export has no key, hash, token, secret, port or path; serials only by explicit choice.

**DSP:** none is needed to run several radios. Coherent combining needs clocks the dongles do not share.
