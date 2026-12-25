---
title: The architecture: processes and data flow
description: How waveglass is built: the processes, the one receiver written once in algoglyph and run natively and as wasm, the data flow stage by stage, every module, the build that derives the site, and the gates CI holds it to.
---

## The processes

- **The radio host's server**, `server/waveglass.py`: an HTTP server with one radio worker that
  owns the device, cuts its samples into spectrum frames and feeds the receiver of the channel
  being listened to. It serves the page, [the HTTP API](catalogue:operations) and its OpenAPI document.
  `--role bridge` and `--role web` make it two processes, the radio's and the page's
  ([radio bridges](feature:sdr-bridges)).
- **The MCP server**, `server/mcp_server.py`: a separate process an agent starts over stdio; it
  answers [the MCP tools](catalogue:tools) through the radio host's HTTP API, and the DSP chain and the
  site's entities from the files the site is built from.
- **The page** has three threads of its own: the main thread draws the spectrum with ECharts and
  the waterfall on a canvas and runs the controls; a Web Worker runs algoglyph's receiver (and, in
  the demo, its transmitter) as wasm; an AudioWorklet plays the audio from a ring buffer. Where
  their samples come from in each arrangement is [the topology guide](guide:topology).

## The server's layers

Each layer is a module that knows only the contract of the next
([server/contract.py](file:server/contract.py)), and a test reads the imports and refuses one that
reaches further ([ADR 0005](file:.ai/repo/adrs/0005-radio-web-and-bridges.md)).

- **The radio**, [server/radio.py](file:server/radio.py): the device, the shared worker, the tuning
  and its checks. It speaks no HTTP.
- **The drivers**, one JSON record per radio in `drivers/` ({{drivers}}), checked against
  [server/driver.schema.json](file:server/driver.schema.json): the sample rates, the tuning range,
  the gain stages and switches, the filter's share of the rate, whether there is a spike at the
  centre. Another SoapySDR radio is another record. The RTL-SDR's record is prepared and unproven: it was run
  against a stand-in for SoapySDR, never on the hardware. The page draws its gain sliders and toggles from the same record.
- **The web**, [server/web.py](file:server/web.py): the page, the HTTP API and its streams, over any
  radio that keeps the contract. It imports no NumPy, no SoapySDR and no DSP.
- **The gateway**, [server/gateway.py](file:server/gateway.py): a radio behind another server's HTTP API,
  as the same contract, and the list of those the web server may reach.
- **Discovery**, [server/discovery.py](file:server/discovery.py): the beacon a bridge sends and the
  table of those heard, bounded, checked and soon forgotten.

## One receiver, written once

The receiver is algoglyph's `dsp` kernels, pinned by revision in
[native/Cargo.toml](file:native/Cargo.toml) (now `{{algoglyph_short}}`).
[scripts/native.sh](file:scripts/native.sh) builds the same Rust into two targets: the native
library the server loads through ctypes ([server/agdsp.py](file:server/agdsp.py)), and the wasm
module the page carries ([src/dsp.js](file:src/dsp.js)). Both speak one C ABI, `ag_dsp_*`, and
keep their state across blocks, so the audio never clicks.
[ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md) records why the DSP moved into algoglyph: the
first prototype's one-stage decimator folded a neighbour into the channel, and there is to be one
implementation of the receiver, the one algoglyph's plates show, which the server uses natively
and never as a second copy. Each stage links to the algoglyph plate that
explains it ([the DSP chain](feature:dsp-chain-plates), also served to agents as
[a tool](tool:dsp-chain) and [an operation](operation:get-api-dsp-chain)).

## The data flow

The figure draws the stages from [server/dsp-chain.json](file:server/dsp-chain.json), the one
file that orders them: IQ from the radio splits into the spectrum (window, FFT, waterfall, the
frames) and the receiver (from the NCO to the resampler, the audio). Follow a mode to see which
stages it runs; a stage opens its page.

Both halves are algoglyph's code from one pinned revision: a native library in the server, the same
Rust as wasm in the page when a HackRF hangs on its USB. The tests compare the server's spectrum with
one reckoned by NumPy, at every FFT size the page offers.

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

CI runs its jobs in order, each only after the one before passed: {{ci_jobs}}. The first builds
the receiver from the pinned revision, measures its quality, runs the unit suite and every
browser test with coverage, and refuses any changed line no test ran; the deploy needs it; the
last opens production in a real browser. Work is done only when it is on main, production serves
it and that check passed there: [scripts/done.mjs](file:scripts/done.mjs) answers that question
for the supervisor ([done means deployed and verified](feature:done-gate)).

<!-- spec:adrs -->
