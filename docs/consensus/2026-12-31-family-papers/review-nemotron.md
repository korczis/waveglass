# waveglass Article Writing Review

## 1. Mode Papers (15 modulation types)

All 15 modes are read by the single-carrier symbol receiver stage. Their distinguishing features are:

- **BPSK / DBPSK** — binary phase encoding, differential variant
- **QPSK / DQPSK** — 2 bits/symbol, differential version  
- **pi/4-DQPSK** — offset DQPSK, constant-envelope constraint
- **8-PSK / D8PSK** — 3 bits/symbol, differential
- **3pi/8-8PSK** — offset 8-PSK variant
- **4-QAM** — synonymous with QPSK, in-phase/quadrature
- **16-QAM / 32-QAM / 64-QAM** — rectangular/QAM constellations, increasing bits/symbol
- **16-APSK / 32-APSK** — non-rectangular amplitude/phase constellations

**Proposal:** One paper *"Digital Modulation in Single-Carrier Receivers"* with six sections organized by constellation order (2, 4, 8, 16/32, 64 points) and within each, differential vs. non-differential sub-sections. Each section's page holds: the exact constellation diagram, bit-mapping table, differential coding scheme (if any), equation set specific to that modulation's error probability, cited works by DOI, and a unique lab task (e.g., "estimate symbol error rate for 64-QAM with Gray coding"). This avoids 15 near-identical papers while ensuring each section has independent substance.

## 2. Protocol Papers (42 devices at 433 MHz)

The 42 protocols fall into three natural families by device class:

- **Weather sensors** (Acurite, Alecto, Ambient, Auriol, Bresser, LaCrosse, Oregon, Prologue, TFA, WH...) — all OOK-modulated, one of four line codes, 200–500 derived words already present on each page.
- **Remotes** (Dooya, HT600, KlikAanKlikUit, PT2262, X10...) — OOK or ASK, assorted line codes, longer frames (40–80 bits), recorded examples with sources.
- **Alarms** (Visonic, Paradox) — structured frames, checksums, different pulse/gap patterns.

**Proposal:** Group by device class into three papers: *"433 MHz Weather Sensor Protocols"*, *"433 MHz Remote Protocols"*, and *"433 MHz Alarm Protocols"*. Each paper has sections per device. Every device's own page must hold beside the derived overview: (a) the unique pulse/gap pattern for that model, (b) the exact frame layout with bit positions, (c) the checksum algorithm (or note its absence), (d) a recorded example with source citation, and (e) one unique lab task (e.g., "demodulate this Acurite temperature packet"). This replaces 42 redundant OOK-explainer papers with three focused families, each device contributing its distinctive parameters.

## 3. Gate Rule Change

The current gate requires: abstract, ≥2500 words, 5 numbered equations, 5 cited works by DOI, two interactive labs with self-judging tasks, limits, conclusion.

**New rule a program can judge:** A paper may be a *family paper* with sections if:
- The paper's overall word count ≥2500, **and**
- Each section independently meets ≥400 words, **and**
- Each section has its own 5 equations and 5 unique DOIs, **and**
- No two sections share >30% verbatim text beyond technical necessities (constellation diagrams, standard frame headers), enforced by a text-similarity check,
- Additionally, every device page within a family must contribute at least one original equation, one DOI not cited elsewhere in the paper, and one lab task not replicated on another device page.

A *copied* paper (e.g., 42 texts each explaining OOK from scratch) fails because sections would exceed 30% overlap, and each would lack a unique equation/DOI/lab. A *shared* paper passes because each section clears the gate independently.

## 4. Order for Ten Articles This Week

Prioritizing impact, redundancy reduction, and foundational coverage:

| Order | Topic | Why |
|-------|-------|-----|
| 1 | **QPSK modulation** (section of the family paper) | Most ubiquitous mode; foundation for DQPSK, pi/4-DQPSK; labs applicable to all QAM/QPSK downstream |
| 2 | **16-QAM modulation** | Common high-order QAM; introduces rectangular vs. non-rectangular distinction |
| 3 | **DBPSK differential paper** | Essential for fading channels; distinct from coherent BPSK; covers differential encoding equations |
| 4 | **64-QAM modulation** | Spectral efficiency focus; equations on SNR requirements; lab on bit-error-rate simulation |
| 5 | **Visonic alarm protocol** | One of two alarms; unique pulse/gap pattern; avoids alarm redundancy |
| 6 | **Paradox alarm protocol** | Completes the alarm set; different structure from Visonic; only two papers needed vs. zero |
| 7 | **PT2262 remote protocol** | Most prevalent 433 MHz remote; basis for understanding other remotes; unique Manchester/line-code variant |
| 8 | **OOK weather-sensor family paper** (one section) | Replaces 42 separate OOK papers; first section covers Acurite with its specific pulse train and frame layout |
| 9 | **HT600 remote protocol** | Second most common remote; different coding from PT2262; expands remote-family coverage |
| 10 | **3pi/8-8PSK modulation section** | Least-common PSK variant; demonstrates offset-constellation handling; completes PSK coverage |

**Rationale:** Items 1–4 build the modulation foundation, each standing alone with unique equations and labs. Items 5–6 break the alarm redundancy (the owner's chief complaint). Items 7–8 attack the 42-OOK duplication by grouping into a family paper while writing the two most distinctive remotes individually. Items 9–10 ensure PSK and remote coverage are complete before returning to remaining modes/protocols the following week.
