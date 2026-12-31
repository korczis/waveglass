**1. Most useful, padding, missing**

- **Band:** the drawn span with channels linked to tuning, plus the plan filtered to that range, serves. “What each panel shows” duplicates the live UI; the whole script is a dump, not a page. Put it behind a copy control. Missing: gain/scan values bound to the same record, and a check against the record's real span—8 versus 2 MHz is a binding error.
- **Station:** drawn spectrum, expected sight and sound, and one tuning call serve. “The record” is a raw dump. Missing from the face: tone, deviation, burst timing, RDS, protocol period, correct demodulator, and a check distinguishing it from neighbours.
- **Operation:** parameter, body and answer tables with one copyable request serve. A second client duplicates it; generic refusal prose pads. Missing: required versus optional, actual refusal codes and conditions, security scopes, MCP binding.
- **Tool:** required arguments with descriptions and side-effect flags serve. Extra call variants pad. Missing: full description, annotations, one produced call/answer, error shape.
- **Mode of symbols:** constellation from receiver places, bits per symbol, and bit rate serve. “Bit rate at the default rate” is a dangling constant: show all supported rates or cut it. Missing: how the receiver decides, and the modulation and knowledge-base links.

**2. How the gate is gamed**

Words are met with generated prose, script or JSON dumps, synonyms and split boilerplate. Parts are met with empty headings and broken controls. A program can judge: every source field designated reader-visible by a kind manifest appears in the built DOM with the correct value; every link and control resolves to an existing target; every callable page carries all required inputs and a generated example; no fact exists only inside a raw dump. Make source-fact coverage primary and the word floor a secondary smoke test. Use a shrink-only exception ledger. A human must still sample usefulness; no program proves it.

**3. Keeping answers true without a radio**

Do not commit transcripts. Generate them by calling the current handler against a deterministic simulator, seeded per request, during build and tests. Compare schema and stable fields; fail on drift and regenerate. Stamp code version and seed. If no simulator exists, publish the request and schema and omit the answer. Hardware captures need provenance, environment and expiry; never freeze radio values as constants.

**4. Pages that should not exist per entity**

MCP tools that are one-to-one transport wrappers should not have separate pages: one capability page with HTTP and MCP bindings. Symbol modes that only restate a modulation, with no distinct constellation or receiver data, belong as a section of it. Stations, bands, operations with distinct inputs, and tools with distinct behaviour keep pages.

**5. Verdict**

**Yes with a condition:** every displayed fact and recorded answer is generated from one canonical source or the live simulator and checked against it. The word floor alone would approve the current bad pages.

**Findings, gravest first**

1. **False operational facts ship.** PMR446 says 8 MHz where the record says 2; ADS-B says unmodulated carrier where it is Mode S. A reader during an incident sets the wrong span or demodulator. The proposed gate counts words and would pass both. Check rendered claims against their source field.
2. **The gate rewards dumping.** A script, record or schema inflates both words and parts while the reader searches for the tuning value. Require designated facts and working controls, not volume.
3. **Recorded answers rot.** A copied curl later returns a different error or field. A reader trusts a stale 200. Generate at build from the simulator, or omit the answer.
4. **Duplicate transports split one task.** Thirty-nine operations and twenty-five tools give a reader two thin pages for one capability and two places to drift. Fold one-to-one bindings together.
5. **Pages remain uncallable.** An operation with no example and a tool with an empty argument table leave the reader unable to make the call. A complete input list and a produced example are the minimum part.
