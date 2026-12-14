# Review: deepseek v4.1 flash (opencode), 2026-12-14

Prompt: the brief in [brief.md](brief.md) with the change's diff. Its findings, verbatim:

## Findings

### 1. Mode change within the width debounce sends an out-of-range width (correctness, high)
`src/app.js:35`, `:171-177`, `:284-288`, `:296-303`

`setMode()` calls `tune({mode:m})` directly and never clears `pending`/`pendingTimer`. `width()` prefers `pending.width` over `state.params.width`. Scenario: in WFM press `-` (or drag) → `setWidth(210000)` → `tuneSoon` holds `{width:210000}` for 120 ms; within that window press `2` (NFM). The server resets width to its NFM default (12000) and succeeds, but `fillForm()`→`paintWidth()` uses `width()` (still 210000) so `#out-width` and the shading show 210 kHz on a 12 kHz receiver. 120 ms later the timer fires `tune({width:210000})` against NFM → 400 `width for nfm must be 4000..16000 Hz`, error banner, tuning silently skipped. Fix: `setMode` should clear `pending`/`pendingTimer` (or fold the new mode's default width into the update before `tune`).

### 2. A rejected width tune is never rolled back; the UI keeps lying (correctness/UX, high)
`src/app.js:296-303`, `:145-168`

`setWidth()` optimistically calls `paintWidth(hz)` and `render(...)` *before* the tune resolves, and `tune()`'s `catch` only shows `#tune-error` — it never restores `paintWidth`, the slider or the shading. Any failure (validation, or a 429 when combined with other tunes) leaves `#in-width`/`#out-width` at the rejected value while `width()` (params) drives the S-meter/shading elsewhere, so the readout, slider and shaded band disagree until the next successful tune. The 429 retry at `:160-163` also merges a stale `update`, so a newer width set during the 300 ms wait can be overwritten by the retry. Fix: on failure re-run `paintWidth()` and `render(state.last)` from `state.params`.

### 3. Dragging a channel edge across the dial flips the handle to the opposite side (UX, high)
`src/app.js:323-333`, `:528`

The drag handler computes `2 * Math.abs(mhzAt*1e6 - state.dial)` for *both* handles, and `paintEdges` always draws `edge-0` at `dial − width/2` and `edge-1` at `dial + width/2`. Scenario: grab the left edge and pull it right past centre. As `mhzAt → dial`, width collapses and clamps to the mode minimum; once `mhzAt > dial` the width grows again but `edge-0` is drawn on the *left* of the dial, i.e. it jumps across and moves **opposite** to the pointer (and the native ECharts drag delta keeps pushing it). Dragging the right edge past centre is symmetric. Fix: clamp each handle at the dial (left edge ≤ dial ≤ right edge, or min width), or track which handle is grabbed and apply a signed direction.

### 4. Every accepted width change destroys and rebuilds the demodulator (DSP/listener, medium-high)
`server/waveglass.py:241-245`, `server/fm.py:52-61`, `server/agdsp.py:141-149`

The demod cache key includes `p["width"]`, so any width change constructs a fresh `fm.Demod` (new algoglyph filter, resampler, and for WFM `set_blend`/`set_stereo`). All filter/AGC/resampler state and — for WFM — the stereo pilot lock and RDS decoder state are reset on each rebuild. Because the client debounces to 120 ms, a listener tapping `-`/`+` (≥120 ms apart) or a slow slider drag causes a rebuild per step: audible clicks/dropouts, stereo badge flicker, RDS PS name disappearing then re-decoding. The browser demo is worse: `src/demo.js:146-147` includes `width` in `plan.key`, and `src/dsp.js:128-137` `build()` frees **and rebuilds every transmitter** too, so dragging width resets tone phase and noise seed in the simulator as well. Fix: apply width only on input settle, keep the previous block until the new one warms up (or crossfade), and keep transmitters out of the demo's receiver key.

### 5. `bw` from the URL is accepted verbatim; a rejected boot tune leaves the page half-initialised (correctness, medium-high)
`src/app.js:114`, `:1170-1189`, `:619-637`

`readUrl` sets `out.width = Math.round(num('bw')*1e3)` with no mode check or clamping, and `boot()` does `await tune(url.tune)` with no fallback. Scenario: open `?m=nfm&bw=150` (hand-edited, an old bookmark, or a `bw` copied without `m` while the shared server is in NFM) → `validate_params` raises `width for nfm must be 4000..16000 Hz`, `tune` returns false without calling `fillForm()`, so `state.dial` stays 0: the frequency display is empty, the channel shading/edges never appear, the S-meter says "outside the band", and the form fields stay blank behind an error banner. Fix: clamp `bw` to the effective mode's range, and have boot fall back to the server's `state.params` when the initial tune fails.

### 6. OpenAPI/MCP advertise a mode-blind width with no step; the slider then snaps away from the label (contract, medium)
`server/openapi.json:240-245`, `server/mcp.json:116-119`, `server/waveglass.py:96`, `server/fm.py:30-35`

The schemas declare `width` `minimum 2000, maximum 260000` and `width_khz` `2..260` globally; the per-mode bounds (WFM ≥100000, NFM ≤16000) and the advertised `step` live only in prose, and `check_width` enforces only min/max — not the step. A schema-validating client or agent can therefore send `width_khz: 2` (WFM) and get a 400, or `width_khz: 12.345` → `width = 12345`, which passes the server but then `paintWidth` assigns `12345` to a slider with `step=500`; Chrome snaps the thumb to `12500` while `#out-width` prints `12.3 kHz` (`khz()`), and the next `-` press computes from 12345. Fix: per-mode schema (`oneOf`/`if-then`), and round/reject widths that are not on the mode's step in `check_width`.

### 7. Channel edges are re-issued as a full ECharts `graphic` array every frame, and they swallow nearby clicks (UX/perf, medium-low)
`src/app.js:318-335`, `:337-342`, `:481`, `:528`

`render()` runs ~10×/s and `setWidth()` re-runs it inside `ondrag`, each time calling `chart.setOption({graphic:[…]})` for both handles (their `y` also follows the animated `state.yMax`). Replacing the graphic elements that own the in-progress drag is redundant work and a drag-stability hazard the e2e doesn't exercise (it drags the right edge slowly, 3 steps). Separately, each handle is an invisible 12 px-wide rect spanning the full plot; `nearEdge` then cancels the click-to-tune within ±6 px, so clicks near a channel edge are silently swallowed (no drag if the pointer misses the rect, no tune because `nearEdge` says true). Fix: update `x` in place (or only when width/height changed) and give the handles a smaller hit target / thicker visible line.

### 8. Client `MODE` table drifts from the server's new NFM default (correctness, low)
`src/app.js:11-15`, `:643`, `:33-34`; `server/fm.py:21`; `src/demo.js:13`

`fm.MODES["nfm"]["bandwidth"]` was changed 12 500 → 12 000 in this diff, and `src/demo.js` follows, but `src/app.js` still has `nfm.bandwidth: 12500`. That value drives `signals()` peak folding (`half = MODE[mode()].bandwidth/2 = 6250` for NFM, vs the actual 6000) and the pre-limits `widthLimits()` fallback, so NFM peak folding uses the wrong channel half-width and the client/server defaults disagree until `status.limits.modes` arrives. Fix: derive `MODE` bandwidths from `limits.modes`, or update the constant.

### 9. NFM/AM width ranges promise audio changes the fixed audio bandwidths can't deliver (DSP/ergonomics, low)
`server/agdsp.py:145-149`, `server/fm.py:59-61`

NFM is built with a fixed `deviation=5000`, `audio_cut=3500` regardless of width, and AM's audio resampler passes at most ~4.5 kHz (algoglyph). So NFM widths below ~10 kHz start clipping a full-deviation (5 kHz) signal, and AM widths above ~9–10 kHz admit adjacent carriers into the envelope detector while the audio stays 4.5 kHz — yet the slider/description ("wider keeps a strong station whole") implies sonic benefit up to 16 kHz. WFM's 100 kHz minimum (±50 kHz pass) is also below a ±75 kHz broadcast station's occupied 200 kHz, so the lowest settings distort full-deviation stations by design (the UI text acknowledges distortion, but the default 220 kHz vs min 100 kHz range is very wide). Fix: narrow the AM max / NFM min, or show the effective audio bandwidth so the slider's effect is honest.

### 10. Width coverage is thin where the bugs are (tests, medium)
`test/e2e.cjs:371-434`, `:95`, `:421-422`; `tests/test_server.py:196-212`; `tests/test_mcp.py:77-85`; `tests/test_fm.py:86-107`

Covered: WFM range via slider, `-`/`+`, one right-edge drag outward by 20 kHz, reset, MCP WFM 180/50, NFM default + one `-`, and range/neighbour/refusal units. Missing and needed: (a) the mode-change-during-pending-width race (#1) — no client-state unit test exists for `app.js` width at all; (b) rollback of slider/`#out-width`/shading after a rejected width tune (#2); (c) left-edge drag across the dial, inward drag, and clamping at min/max (#3); (d) non-step widths via API/MCP and the per-mode schema bounds (#6); (e) `?bw=` with a missing/other `m`, including the boot-failure state (#5); (f) a live test that a WFM width change keeps stereo/RDS locked and audio continuous after the demod rebuild (#4) — `test_server.py:127-144` only exercises the default 220 kHz.

---

Two things I did **not** find: the DSP filter mapping is range-valid against the pinned algoglyph ABI (WFM `pass=width/2, stop=pass+60k` ⇒ 50–130 k / 110–190 k, all `<200 k`; NFM `channel_pass=width/2` ⇒ 2–8 k within `1000..=8000`; AM `bandwidth=width` ⇒ 2–16 k within `2000..=16000`), and the defaults reproduce the old receiver settings (WFM 220 k ⇒ 110 k/170 k, NFM 12 k ⇒ 6 k, AM 10 k).
