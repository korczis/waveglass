# Design review request: one waveglass server, many radios, managed from the page

You are an independent reviewer. Be critical and concrete: name the failure, then the fix. Answer in
English, at most 900 words, in numbered sections matching the questions. Do not read or change any files.

## What exists

- waveglass is a browser SDR: spectrum, waterfall, FM/AM receiver, RDS, device decoders. One Python
  process owns one SoapySDR radio in one worker thread, opened when somebody watches and released 3 s
  after the last one leaves. It serves an HTTP API (status, tune, SSE frames, PCM audio, IQ) and the page.
- The API already names a radio: `?bridge=<id>`. A `Directory` contract has `bridges()` and `find(id)`;
  a second implementation is a gateway to radios behind other servers' HTTP APIs. The page has a radio
  selector that appears when there is more than one.
- What a radio offers is a data record, `drivers/<id>.json` (rates, range, gain stages, switches with
  SoapySDR's names). HackRF and RTL-SDR records are proven on hardware; `sim` is a simulated radio.
- Bands (`bands/*.rhai`) and device protocols (`protocols/*.rhai`) are Rhai scripts that compute a
  record: no files, no network, no clock, an operation limit, a schema check at build. The same Rhai
  interpreter runs in the page as wasm, so a user edits a band live.
- The server is moving from Python to Rust one layer at a time; no new Python is allowed. A Rust crate has
  the MCP server and a small thread-per-connection HTTP server. DSP is Rust already (native + wasm).

## Decided by the owner (not up for review)

- One app serves several radios. In the page an operator adds, removes, configures, switches on and off
  radios while the server runs, and the settings persist.
- A new Rust server owns the page, the API, the registry and the persisted settings, and supervises one
  OS process per radio (for now today's Python worker, in its bridge role, on loopback).
- Management needs an admin key. Tuning stays as open as today; guests over the internet never manage.
- It should be clean, Rhai where Rhai fits, extensible, configurable, pluggable and friendly to hack on,
  with tests, benchmarks, examples and documentation.

## The draft

1. **Two kinds of thing.** A *driver* is what a kind of radio can do: `drivers/<id>.rhai`, a pure script
   that returns today's record, plus `match(device)` (is this found device mine, how well) and named
   `profiles` (e.g. "FM broadcast", "433 MHz"). A *radio* is one configured instance: id, name, driver,
   device arguments, enabled, start-up tuning, gains, switches.
2. **Persistence.** Instances live in one `radios.json` in the state directory, with a schema version,
   written by the server only: temp file, fsync, rename, one previous copy kept. Rhai is for people to write,
   JSON for the machine. An unreadable file stops management and is never overwritten.
3. **Plug-in folder.** The server reads built-in drivers and then a user folder; a user driver may stand on
   a built-in (`base("rtlsdr")`). A broken script disables that driver and is shown in the page with its line.
4. **Supervisor.** Each radio has a wanted state (on, off) and an observed one (off, starting, ready, busy,
   failed). A worker that dies restarts with exponential backoff; after several failures it stays failed with
   the reason. A device may be held by one radio only.
5. **Worker contract.** A process that speaks the existing HTTP API on a loopback port it chose itself (port
   0, announced on stdout as one JSON line), with a per-start secret. Any program that keeps it is a worker,
   in any language. Which program runs comes from files on the server only, never from the API.
6. **API.** `GET /api/radios`, `POST /api/radios`, `PATCH` and `DELETE /api/radios/<id>`,
   `GET /api/radios/found` (devices present, with the best driver and whether taken). Writes carry the admin
   key and the revision they were based on (409 on a stale one). MCP tools mirror them.
7. **Page.** A Radios panel: a card per radio with state, on/off switch, settings drawn from the driver's
   record; "Add" lists found devices first. Everyone sees it, only a key holder can change it.
8. **Saving a tuning.** Tuning is shared and temporary; "Save as this radio's start" is an explicit act of
   the admin.

## Questions

1. What is wrong or missing in the split driver / profile / radio, and in where Rhai ends and JSON begins?
   Should Rhai also do anything at run time (hooks such as on_start, on_found), or stay pure?
2. Is the process-per-radio worker contract right (HTTP on loopback, port on stdout, secret)? Compare it
   briefly with a Unix socket or stdio. What breaks with audio, SSE and IQ through a proxying parent?
3. The supervisor's state machine: which transitions and races will bite (disable while starting, unplug,
   two radios on one device, parent crash leaving orphans, restart storms)?
4. USB identity: serials of cheap dongles are often equal. How should a radio name its device so that it
   survives a replug and a reboot, and says so when it is ambiguous?
5. Admin key: how to store, present and rotate it, and which attacks remain (CSRF, DNS rebinding, plain
   HTTP on a LAN, bias tee voltage switched by a guest)?
6. What makes this pleasant to extend: the smallest useful example driver, the command that checks one, what
   the error should say, and three examples to ship.
7. Which five tests and which two benchmarks prove the most?
8. The smallest first slice that is useful and does not have to be undone. What would you cut?
