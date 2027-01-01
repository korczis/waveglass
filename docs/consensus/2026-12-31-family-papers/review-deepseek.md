## 1. Modes

One paper per mode, except **4-QAM**, which belongs as a section of the QPSK paper: it is the same constellation, and a separate paper would be padding. Its own page then holds normalization, bit order, mapping table and links to the QPSK paper.

Each subject below supports five real equations: signal model, mapper, detector metric, impairment model, and a bound or estimator.

- **BPSK** — coherent binary detection and the 180° phase-ambiguity problem.
- **π/2-BPSK** — half-symbol rotation, envelope/spectral advantage, receiver derotation.
- **DBPSK** — differential encode/decode, noncoherent detection, error propagation.
- **QPSK** — Gray-coded I/Q, coherent detection, timing and phase recovery.
- **DQPSK** — differential quadrature, noncoherent metric, two-symbol error propagation.
- **π/4-DQPSK** — π/4 rotation, envelope fluctuation and spectral regrowth, differential detection.
- **8-PSK** — eight-point Gray mapping, phase-noise sensitivity, symbol-error rate.
- **3π/8-8PSK** — rotating 8-PSK, reduced envelope fluctuation, EDGE-style receiver.
- **D8PSK** — differential 8-ary coding, three bits per symbol, phase-error accumulation.
- **16-QAM** — square QAM, Gray mapping, decision regions, PAPR.
- **32-QAM** — cross QAM, non-square decision boundaries, normalization and mapping.
- **64-QAM** — high-order QAM, SNR/PAPR/phase-noise limits, decision regions.
- **16-APSK** — two-ring constellation, ring ratio, joint amplitude/phase decision.
- **32-APSK** — multi-ring APSK, ring optimization, DVB-S2-style demapping.

## 2. Protocols

Group by **decoder core**, not by brand: modulation + line code + synchronization + checksum/frame architecture. Likely families:

- Weather sensors sharing **OOK + PWM/Manchester + fixed frame + checksum**.
- Remotes sharing **OOK + tri-state/PT2262 coding**.
- Simple fixed-code remotes sharing the same pulse grammar (Dooya, HT600, KlikAanKlikUit, etc., only where one parameterized decoder fits).
- Alarm sensors sharing a preamble/sync and repeated-frame/CRC structure; Visonic and Paradox share a paper only if that core is actually common, otherwise separate papers.

A family paper carries the shared theory: modulation, line-code decoding, synchronization, checksum families, error analysis and labs parameterized per device.

Each device’s own page must hold what is true of that device: exact pulse/gap table, frame diagram and bit order, field definitions, checksum or explicit “none,” a decoded bit-by-bit example, source citations, test vectors, variants, parser output, known unknowns, and its lab preset. It must not restate generic OOK.

## 3. Gate rule

Make coverage a manifest. Every entity (stage, mode, protocol) maps to exactly one owning paper; family papers declare their member IDs. Every paper declares scope, claim IDs, equation IDs, DOI references and lab task IDs.

A program can judge:

1. Every entity has exactly one owner; no orphan, no paper with empty scope.
2. Each owning paper meets the paper contract: abstract, ≥2500 words, ≥5 numbered equations, ≥5 DOI-resolved references, ≥2 machine-judged labs, limits, conclusion.
3. **Anti-copy:** normalize prose, remove equations, headings, citations and licensed boilerplate, then compare 8-word shingles. Fail if two papers share >2% of shingles or contain any exact 20-word run. Shared material must be a single canonical passage referenced by ID, never duplicated.
4. **Distinctiveness:** each paper needs at least one scope-specific equation, example and lab whose parameters come from its own scope data. Each member page needs facts derived from its own fields, timings and example.

That allows a family paper and rejects a renamed copy.

## 4. Order for ten

1. `symbols` stage — prerequisite for all 15 modes.
2. Largest weather OOK/PWM family.
3. Second weather line-code family, if distinct.
4. PT2262/tri-state remote family.
5. Fixed-code remote family.
6. Alarm family, only if Visonic/Paradox share a decoder.
7. BPSK — baseline coherent mode and template.
8. QPSK with 4-QAM as a section — coherent I/Q template.
9. DBPSK — differential template.
10. 16-QAM — high-order coherent template.

Why: the stage unblocks everything; family papers convert the most empty device pages per paper; the four mode papers establish the templates and labs the remaining eleven reuse. Leave isolated protocols and rare modes until the shared spines exist.
