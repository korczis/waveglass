# Review: waveglass page completeness

## Question 1: Reader value, padding, and missing data per kind

**Stations** (18 pages, median 28 own words): Most useful — the station's name, frequency, and modulation type. Padding — the exact "demodulated as nothing" phrasing. Missing — tone, deviation, depth, burst timing, RDS, protocol period/symbol rate, the DSP code that generates the signal.

**Bands** (11 pages, median 28 own words): Most useful — the frequency plan and named channel count. Padding — the repeated "wrong centre frequency" detail (PMR446 says 2 MHz but record says 2 MHz). Missing — up to 124 named channels with frequencies, named parts, view panels/card, gain per stage, scan stay/start, the Rhai script, the Czech frequency plan with services/limits, knowledge-base signals.

**Modes** (23 pages, median 51 own words): Most useful — constellation diagram and bits-per-symbol. Padding — inert metadata. Missing — 15 of 22 constellation places, bit rate at default symbol rate, link to the modulation's knowledge-base page.

**HTTP API operations** (39 pages, median 56 own words): Most useful — parameter tables, body/answer schemas, one concrete example. Padding — the "request body none" boilerplate. Missing — 23 of 38 parameters described, body/answer schemas (18 total), security, refusal meanings with context, one recorded example across the whole document.

**MCP tools** (25 pages, median 79 own words): Most useful — argument descriptions, what is required, whether the tool changes the radio. Padding — the empty argument table. Missing — descriptions of 28 of 46 arguments, `readOnlyHint`/`destructiveHint`, required-field marking, a real call and its recorded answer, the equivalent operation.

## Question 2: The gate — measurable parts without reader service

A gate must reject pages that have data but no reader value. Measure not "own words" but **three concrete signposts**: (a) a drawn/figure illustration, (b) a concrete example (not schema-only; e.g. a recorded answer, curl example, or spectrum plot), (c) a cross-service reference (HTTP call with result, or MCP call with result), or (d) a refusal explained with incident context.

Rule a program can judge: a page fails the gate if it lacks at least two of these four: (i) a figure drawn from data at build time, (ii) a verified/example answer (with `verified_at` timestamp), (iii) a cross-reference to another service's result, (iv) a refusal with incident context. The gate exits 0 only when at least three hold.

## Question 3: Stale recorded answers without a radio

Recorded answers must include `verified_at` (ISO timestamp) and `staleness_warning` if older than 30 days. CI must re-validate every answer against the simulated radio on each build. If the simulated radio is unavailable, generate a synthetic answer from the description and mark it `synthetic: true` with a build-time warning. No answer may live without a timestamp; the deploy gate refuses any page with an answer older than 90 days without re-verification.

## Question 4: Kinds that should not have per-entity pages

**HTTP API operations** are the strongest candidate for consolidation. With 39 pages, median 56 own words, and a least of 10, many endpoints share patterns (CRUD, authentication, error codes). Individual pages devolve into boilerplate ("method, path, one sentence, 'request body none'"). Consolidate into a single documentation page with grouped endpoints, shared schemas, and one example per operation class. This reduces build surface and raises per-page substance.

**MCP tools** at 25 pages (least 35 own words) may also consolidate: tools with overlapping argument sets (e.g. gain control, frequency tuning) can share a single page with parameter groups rather than one page per tool.

Stations (18), bands (11), and modes (23) each represent distinct entity types where per-page documentation has reader value — each station, band, or mode is a unique concept worth documenting.

## Question 5: Verdict and findings

**Verdict: yes, with conditions.** The proposal targets real gaps, but implementation must couple each page to measurable data, not merely count words.

**Findings (gravest first):**

1. **Band pages lack frequency-plan data and channel details** — readers (radio amateurs, programmers) cannot verify or use the radio for the intended band. What a reader would meet: a table of named channels with frequencies, the Czech frequency plan with services/limits, and the knowledge-base signals for that range.

2. **Station pages lack spectrum drawings and modulation details** — readers cannot identify or work with the signal. What a reader would meet: a drawn spectrum of what the station sends, what to expect in tuning and listening, and the protocol details (tone, deviation, depth, burst timing, RDS).

3. **HTTP API pages lack examples and schemas** — readers cannot call the API or understand responses. What a reader would meet: tables of parameters with descriptions, body and answer schemas, one concrete answer recorded from the simulated radio, and refusal meanings with incident context.

4. **MCP tool pages lack argument descriptions and call examples** — readers cannot use the tools. What a reader would meet: each argument with its description, `readOnlyHint`/`destructiveHint` markers, whether the tool changes the radio, and one recorded call-and-answer pair.

5. **Mode/symbol pages lack constellation drawings and bit rate info** — readers cannot understand the modulation scheme. What a reader would meet: the constellation drawn from the receiver's own places, bits per symbol, and the bit rate at the default symbol rate with a link to the modulation's page.

Total: 626 words.
