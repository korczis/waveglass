---
title: The architecture: processes and data flow
description: How waveglass is built: the processes, the one receiver written once in algoglyph and run natively and as wasm, the data flow stage by stage, every module, the build that derives the site, and the gates CI holds it to.
---

## The processes

- **The radio host's server**, `waveglass serve`: an HTTP server with a process for each radio, which
  owns the device, cuts its samples into spectrum frames and feeds the receiver of the channel
  being listened to. It serves the page, [the HTTP API](catalogue:operations) and its OpenAPI document.
  `waveglass bridge` is one radio with the same API, and `waveglass web` the page over radios on other machines
  ([radio bridges](feature:sdr-bridges)). `waveglass remote`, `rendezvous`, `gate` and `uplink` open a radio
  behind NAT ([the topology guide](guide:topology)). All of them are one program.
- **The MCP server**, `waveglass mcp`: a separate process an agent starts over stdio (`waveglass serve`
  answers the same tools over HTTP at `/mcp`); it answers [the MCP tools](catalogue:tools) through the radio
  host's HTTP API, and the DSP chain and the site's entities from the files the site is built from.
- **The page** has three threads of its own: the main thread draws the spectrum with ECharts and
  the waterfall on a canvas and runs the controls; a Web Worker runs algoglyph's receiver (and, in
  the demo, its transmitter) as wasm; an AudioWorklet plays the audio from a ring buffer. Where
  their samples come from in each arrangement is [the topology guide](guide:topology).

## The server's layers

Each layer is a module that knows only the contract of the next
([native/rhai/contract.rs](file:native/rhai/contract.rs)), and a test reads the imports and refuses one that
reaches further ([ADR 0005](file:.ai/repo/adrs/0005-radio-web-and-bridges.md)).

- **The radio**, [native/radio/engine.rs](file:native/radio/engine.rs): the device, its one thread, the tuning
  and its checks. It speaks no HTTP.
- **The drivers**, one JSON record per radio in `drivers/` ({{drivers}}), checked against
  [server/driver.schema.json](file:server/driver.schema.json): the sample rates, the tuning range, the gain
  stages and switches, the filter's share of the rate, whether there is a spike at the centre. Another
  SoapySDR radio is another record, or a script of yours. The RTL-SDR's record has run on the hardware, a
  dongle with the R820T tuner: every sample rate, stereo and RDS. The page's list of radio types, the ways to connect each and
  its settings come from the same record ([src/gear/types.js](file:src/gear/types.js)).
- **The web**, [native/server/web.rs](file:native/server/web.rs) for one radio and
  [native/server/front.rs](file:native/server/front.rs) for several: the page, the HTTP API and its streams,
  over any radio that keeps the contract. Neither knows a device or a DSP kernel.
- **The gateway**, [native/server/gateway.rs](file:native/server/gateway.rs): a radio behind another server's
  HTTP API, as the same contract, and the list of those the web server may reach.
- **Discovery**, [native/server/discovery.rs](file:native/server/discovery.rs): the beacon a bridge sends and
  the table of those heard, bounded, checked and soon forgotten.

## One receiver, written once

The receiver is algoglyph's `dsp` kernels, pinned by revision in
[native/Cargo.toml](file:native/Cargo.toml) (now `{{algoglyph_short}}`).
[scripts/native.sh](file:scripts/native.sh) builds the same Rust twice: into the
server's program ([native/receiver.rs](file:native/receiver.rs)), and into the wasm module the page
carries ([src/dsp.js](file:src/dsp.js), over the C ABI `ag_dsp_*`). Both
keep their state across blocks, so a block's edge is not heard.
[ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md) records why the DSP moved into algoglyph: the
first prototype's one-stage decimator folded a neighbour into the channel, and there is to be one
implementation of the receiver, the one algoglyph's plates show, which the server uses natively
and never as a second copy. Each stage links to the algoglyph plate that
explains it ([the DSP chain](feature:dsp-chain-plates), also served to agents as
[a tool](tool:dsp-chain) and [an operation](operation:get-api-dsp-chain)).

## What is a record, not code

Most of what waveglass knows is data, checked when it is read, so it can be changed without touching the
program:

- **Receivers.** A [receive profile](feature:receive-profiles) is a short script that names a compiled
  receiver and the range of its settings. A new one can be put in while the server runs
  ([profiles/README.md](file:profiles/README.md)).
- **Bands and device protocols.** [Bands](guide:bands) say what a view shows, and
  [protocol records](feature:device-protocols) how a thermometer, a remote or an aircraft is read.
- **The frequency plan.** [What each frequency is given to](feature:frequency-plan), made from the regulator's
  own tables ([allocations/README.md](file:allocations/README.md)).
- **The knowledge base.** [Modulations, signals and laws](feature:knowledge-base), each number with the words
  of its source ([knowledge/README.md](file:knowledge/README.md)).

## What is remembered

The radio keeps the last seconds of the channel it is tuned to listen to, in memory, and
[the recording](operation:get-api-recording) gives them as a SigMF archive
([native/sigmf](file:native/sigmf/lib.rs)). What was looked at and what was found is counted by
[one memory](feature:survey) that the page, the agents' tools and the command line share
([native/survey](file:native/survey/lib.rs)).

## The data flow

The figure draws the stages from [server/dsp-chain.json](file:server/dsp-chain.json), the one
file that orders them: IQ from the radio splits into the spectrum (window, FFT, waterfall, the
frames) and the receiver (from the NCO to the resampler, the audio). Follow a mode to see which
stages it runs; a stage opens its page.

Both halves are algoglyph's code from one pinned revision: compiled into the server, the same
Rust as wasm in the page when a HackRF hangs on its USB. The tests compare the server's spectrum with
one reckoned from the definition of the transform.

<!-- spec:figure -->

## The modules

Each module says what it is in its first lines; the table is built from those lines, so it
cannot drift from the code.

<!-- spec:modules -->

## The build: one route layer, everything derived

[scripts/build.mjs](file:scripts/build.mjs) compiles Tailwind 4 with Flowbite's tokens
and derives a model of every page, which Zola renders with the templates of
[site/templates](file:site/templates) ([scripts/zola.mjs](file:scripts/zola.mjs)); the pages share
their CSS and scripts. The radio stays one file with everything inlined, because a radio host
serves it alone. Nothing comes from a CDN.
[scripts/routes.mjs](file:scripts/routes.mjs) is the one place that lists pages: it reads the
data and yields a route per entity, these guides included, and its `link()` writes every link to
one ([entity pages](feature:entity-pages)). The pages, the sitemap, `llms.txt`, the search index,
the static JSON API and [the index agents read](operation:get-api-entities) all come from those
routes. The landing is rendered from the feature registry and the tree
([the landing and the matrix](feature:landing-matrix)); the README's figures and tables come from
[scripts/figures.mjs](file:scripts/figures.mjs) and a `--check` refuses a stale one; every page
meets [the site bar](feature:site-bar).

## CI and the done gate

CI runs its jobs in this order, each once those it needs have passed: {{ci_jobs}}. The first runs
the crates' tests with coverage and measures the receiver's quality and what each crate costs. The
build makes the receiver from the pinned revision and the page, once; the jobs after it test those
very files side by side. What all of them ran is then read together: a missing reading, a control no
test used and a changed line no test ran are refused. The deploy needs all of them and publishes the
build they tested; the last opens production in a real browser. Work is done only when it is on main, production serves
it and that check passed there: [scripts/done.mjs](file:scripts/done.mjs) answers that question
for the supervisor ([done means deployed and verified](feature:done-gate)).

<!-- spec:adrs -->
