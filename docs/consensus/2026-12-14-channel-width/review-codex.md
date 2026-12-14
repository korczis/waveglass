# Review: codex (read-only sandbox), 2026-12-14

Prompt: the brief in [brief.md](brief.md) with the change's diff. Its final answer, verbatim:

1. **Mode changes can submit a stale width and show an error.** [src/app.js:173], [src/app.js:284]: `setWidth()` queues a width for 120 ms, while `setMode()` tunes immediately and leaves that queue intact. If a listener changes WFM width and quickly switches to NFM, the queued WFM width is later sent to the NFM receiver and rejected as out of range. Cancel or reconcile pending width updates on mode changes.

2. **The draggable edges overlap at narrow widths on wide spans.** [src/app.js:316], [src/app.js:323]: Each invisible handle is 12 px wide. At WFM’s 100 kHz minimum over an 8 MHz span, the edges are only about 7.5 px apart, so the handles overlap; the later graphic can cover the other edge, making it hard or impossible to drag independently.

3. **The signal list ignores the selected width when merging peaks.** [src/app.js:639]: `signals()` always merges using half the mode’s default bandwidth. For example, at AM width 2 kHz it can still merge peaks 3–5 kHz apart, even though the selected filter can separate them. A listener using the list or `[`/`]` may not be able to select a nearby station.

4. **Filter tests don’t prove that desired signals survive the new mappings.** [tests/test_fm.py:86]: The new test checks that one out-of-band carrier is attenuated for each mode, but doesn’t check passband retention, WFM’s pass-to-stop transition, or audio quality at the minimum widths. A filter that rejects the neighbor but also damages the wanted station could pass.
1. **Mode changes can submit a stale width and show an error.** [src/app.js:173], [src/app.js:284]: `setWidth()` queues a width for 120 ms, while `setMode()` tunes immediately and leaves that queue intact. If a listener changes WFM width and quickly switches to NFM, the queued WFM width is later sent to the NFM receiver and rejected as out of range. Cancel or reconcile pending width updates on mode changes.

2. **The draggable edges overlap at narrow widths on wide spans.** [src/app.js:316], [src/app.js:323]: Each invisible handle is 12 px wide. At WFM’s 100 kHz minimum over an 8 MHz span, the edges are only about 7.5 px apart, so the handles overlap; the later graphic can cover the other edge, making it hard or impossible to drag independently.

3. **The signal list ignores the selected width when merging peaks.** [src/app.js:639]: `signals()` always merges using half the mode’s default bandwidth. For example, at AM width 2 kHz it can still merge peaks 3–5 kHz apart, even though the selected filter can separate them. A listener using the list or `[`/`]` may not be able to select a nearby station.

4. **Filter tests don’t prove that desired signals survive the new mappings.** [tests/test_fm.py:86]: The new test checks that one out-of-band carrier is attenuated for each mode, but doesn’t check passband retention, WFM’s pass-to-stop transition, or audio quality at the minimum widths. A filter that rejects the neighbor but also damages the wanted station could pass.
codex-done
