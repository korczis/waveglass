**Verdict — Yes, with a condition.** Make correctness and the usefulness of the page enforceable. Use own words to find pages for review. A word floor would reward the wrong work.

## 1. A reader can already be misled about what the radio receives

**Band.** The most useful part is the channel table with working tuning links, alongside the frequency plan. A reader needs to distinguish the extent of the band, the span the preset opens, channel spacing and tuning step. Show the start frequency, gain settings and scan dwell time. Label the plan's jurisdiction and distinguish invented stations from actual services. Move the full script and instructions for writing presets to linked sources and a common guide.

**Station.** The most useful part is an observable test of reception. A reader looking for Sim ADS-B would currently expect a carrier. Give the protocol, repetition period and expected decoder output. For other stations use the applicable tone, deviation, depth, timing or RDS fields. Draw the spectrum from samples produced by the actual generator, with labelled axes and measurement settings. For burst transmissions include a time trace. Drop the two inline programming examples where a tuning link and links to the corresponding calls suffice.

## 2. A caller cannot tell what to send or what success means

**HTTP operation.** The most useful part is a working request paired with its actual response. Include parameter location, requiredness, defaults, units, constraints, authentication, response content type and the action to take on each documented refusal. For `/api/spectrum`, explain the ten-second wait and how to interpret the returned frame. Drop the second language example unless it demonstrates something distinct, such as decoding binary data.

**MCP tool.** The most useful part is a valid invocation and an account of its effects. Replace an empty argument table with an explicit statement that no arguments are required or accepted, where the schema warrants it. Show defaults, constraints and result structure. Describe hints as hints. Drop the HTTP counterpart wherever equivalence has not been established. The 18 undescribed arguments represent missing upstream documentation.

## 3. A copied answer can describe a server that no longer exists

Build the server from the revision being documented. Start it in CI with the simulated source, fixed configuration, seeded inputs and a controlled clock where possible. Invoke the published requests through the actual HTTP and MCP interfaces. Capture replies automatically.

Validate status, headers, schemas and selected values against independent expectations from the fixture. Exercise documented refusals, including the absence of a frame. Reset state between mutating calls. Normalize only explicitly identified volatile fields. Fail on unexplained differences from reviewed fixtures. Publish the verified capture with its revision and simulation settings.

## 4. A reader can encounter a long page that answers nothing

A dumped script, expanded schema, unique channel names and meaningless captions all earn words. Empty sections and a repeated chart satisfy structural checks.

Run these checks against rendered pages in both languages, using an inventory independent of the renderer.

- Every applicable source field designated for publication appears with the correct value and unit. Every channel and argument occurs exactly once in its table.
- Every tuning link produces the expected receiver state. Every executable example passes the fixture tests.
- Every plotted series matches its source data. Every cross-reference resolves to the intended entity.
- Each kind has a minimum useful result, such as a verifiable reception check for a station or a successful invocation for a tool.

Track exceptions by entity, locale and failed assertion. Reject additions and remove passing exceptions automatically. Test catalogues separately.

## 5. A reader may open 22 pages to compare symbol modes

The constellation and bit mapping, where available, are the useful parts. Show labelled coordinates, bits per symbol and the source of the default symbol rate. Label the calculated rate as gross bit rate and state its assumptions. Drop repeated modulation theory.

Use one comparison page with stable anchors for modes whose entire distinction fits in a row and a diagram. Give separate pages to modes with distinct receiver settings, interpretation or failure diagnosis. The seven modes without constellation data need their own applicable criteria. Keep individual band, station, operation and tool pages where each supports a distinct action or check.