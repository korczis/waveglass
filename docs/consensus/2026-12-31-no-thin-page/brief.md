# Review: what a page of the reference must hold, so that none is nearly empty

You are one of three independent reviewers from different makers. Everything you need is below; do not run tools or look
at files. Be concrete, and do not praise.

waveglass is an open-source software-defined radio in the browser (Rust server, algoglyph DSP, a public demo with
invented stations). Its site has 467 pages in English and the same in Czech, every one derived from the repository's
data by one module: nothing on a page is typed for that page. The reason for this review, 2026-12-31: many pages
hold little, they do not show all that the program can do, and this is neither documented nor held by a rule. Readers are people in a
real incident, radio amateurs, programmers and agents. The tone is sober and exact.

## Measured on production, commit 738719a6

"Own words" are the words of a page's main part that at most two pages of its kind share.

| Kind | Pages | Median own words | Least | Pages with a picture |
|---|---|---|---|---|
| stations | 18 | 28 | 20 | 0 |
| bands | 11 | 28 | 23 | 0 |
| modes | 23 | 51 | 51 | 0 |
| HTTP API operations | 39 | 56 | 10 | 0 |
| MCP tools | 25 | 79 | 35 | 0 |
| sources | 126 | 137 | 38 | 0 |
| device protocols | 48 | 296 | 203 | 46 |
| features | 50 | 376 | 196 | 0 |
| modulations | 43 | 1007 | 158 | 0 |
| DSP stages | 16 | 3225 | 72 | 0 |

(The counts include each kind's catalogue page. Stations and bands also have one bar chart, the same on every page.)

## What such a page says now, whole

- **Band PMR446**: centre 446.1 MHz, demodulated as NFM, step 6.25 kHz, opens 8 MHz (wrong: its record says 2 MHz); links to NFM, one station, two guides.
- **Station Sim ADS-B**: name, 1090 MHz, "demodulated as nothing: an unmodulated carrier" (wrong: it is Mode S), -30 dBFS, no pilot.
- **GET /api/spectrum**: method, path, one sentence, "request body none", needs a token: no; responses 200 "a frame", 503 "no frame within 10 s".
- **MCP tool presets**: name, one sentence, an empty table of arguments.

## What the data holds and the pages leave out

- Band: `about`, limits, up to 124 named channels with frequencies, named parts, the panels and the card of its view, gain per stage, scan stay, start, the Rhai script itself; the Czech frequency plan with its services and limits for the same range; the knowledge base's signals there.
- Station: tone, deviation, depth, burst timing, RDS, protocol with its period, symbol rate; the DSP code that puts it on the air.
- Operation: parameters with descriptions (23 of 38), body and answer schemas (18), security, the refusals; one example in the whole document.
- Tool: descriptions of 28 of 46 arguments, `readOnlyHint` and `destructiveHint`, what is required, the full description.
- Mode of symbols (15 of 22): the places of its constellation, bits a symbol; the modulation's page in the knowledge base.

## Proposed

1. Band: a picture drawn at build time (its span, parts, channels, invented stations), a table of channels each opening the radio there, what the plan says of the range, what each panel shows, the script whole, how to make one's own.
2. Station: a drawn spectrum of what it sends, what one should see and hear and by which reading to check it, the same tuning as an HTTP call and an MCP call, the record.
3. Operation: tables of parameters, of the body and of the answer from the schemas; a request to copy (curl, JavaScript); an answer recorded from the simulated radio, never typed; what each refusal means; the MCP tool that does the same.
4. Tool: arguments with descriptions and what is required; whether it changes the radio; a call and its recorded answer; the operation that does the same.
5. Mode of symbols: its constellation drawn from the receiver's own places, bits a symbol, the bit rate at the default symbol rate, a link to the modulation.
6. A gate: for each kind the parts its page must have, and a floor of own words measured on the built site, with a list of exceptions that only shrinks; a page under it fails the build in CI.

## Questions

1. For each of the five kinds: which part serves a reader most, which proposed part is padding and should go, and what is missing that the data can give?
2. The gate: how can words or parts be met without serving a reader, and what would you measure instead or beside them? Give a rule a program can judge.
3. A recorded answer goes stale. How should it be kept true without a radio?
4. Which of these kinds should not have a page for each entity at all, if any, and why?
5. Your verdict on the proposal: yes / no / yes with a condition. Then at most five findings, the gravest first, each with what a reader would meet.

At most 700 words.
