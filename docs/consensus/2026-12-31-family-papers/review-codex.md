## 1. Modes

Write **five comparative papers for the 15 modes**, plus the `symbols` stage paper. The stage owns matched filtering, synchronization, carrier recovery and decisions. The mode papers investigate what changes when the receiver stays the same and the signal changes.

| Paper | Mode | Specific question |
|---|---|---|
| A. Coherent PSK | BPSK | How does a 180° carrier ambiguity invert the message? |
| | QPSK | How do quadrant ambiguity and bit labelling interact? |
| | 4-QAM | Under what normalization, rotation and labelling is it identical to QPSK? |
| | 8-PSK | What does the narrower decision sector cost in phase tolerance? |
| B. Rotating constellations | π/2-BPSK | How does alternating the decision axis change symbol transitions? |
| | 3π/8-8PSK | What residual pattern exposes an incorrect derotation index? |
| C. Differential detection | DBPSK | Which carrier ambiguities disappear, and at what noise cost? |
| | DQPSK | How does one erroneous phase estimate affect adjacent decisions? |
| | π/4-DQPSK | How do alternating constellations constrain phase transitions? |
| | D8PSK | How much frequency offset can differential detection tolerate? |
| D. QAM | 16-QAM | How do corner, edge and interior points differ in error probability? |
| | 32-QAM | What decision boundaries follow from the actual implemented geometry? |
| | 64-QAM | How does increased point density constrain gain accuracy and EVM? |
| E. APSK | 16-APSK | How does the ring-radius ratio trade radial against angular errors? |
| | 32-APSK | Which ring boundaries dominate errors under amplifier compression? |

Each mode page retains its exact constellation, normalization, bit mapping, rotation law, differential state, worked symbol sequence, receiver settings and one scored experiment specific to that mode. Link directly to its paper section.

QPSK and 4-QAM are the strongest argument against independent word quotas. Demonstrating equivalence is a result worth publishing once.

## 2. Device protocols

Start with **four papers, one per line-code decoding rule**. Group by how measured edges and durations become bits, irrespective of manufacturer or product category. The supplied inventory does not identify those four rules or establish that they cover every device. Classify exceptions separately.

Each paper should compare real implementations through timing recovery, tolerance selection, synchronization, truncated frames, noise rejection and false acceptance. Use recordings from several family members. Explain OOK once in a common reference.

Each device page should additionally contain:

- Annotated recording with measured timings and decoder thresholds.
- Bit-by-bit reconstruction of its recorded frame through to displayed values.
- Field ordering, signedness, scaling, units and unknown bits.
- Worked integrity calculation, or an explicit account of undetectable corruption.
- Closest competing decoder and a distinguishing observation.
- One scored recording exercise and one corrupted-frame exercise.
- Sources, recording provenance, known variants and unresolved assumptions.

For remotes and alarms, distinguish identifying a valid frame from authenticating its sender.

## 3. Gate

Introduce two document types.

**Paper.** Retain every existing requirement, including five DOI-verified works and two executable, scored labs.

**Member page.** Require exactly one canonical paper, a named section, complete structured coverage of the implementation, a reproducible example and member-specific scored exercises. Run the examples against the actual receiver or decoder in CI.

For both languages independently:

1. Require every inventory entry to resolve to a qualifying paper and section.
2. Reject a family whose members disagree with its declared classification predicate.
3. Strip templates, references, equations and generated tables. Normalize names and numbers. Reject papers sharing over 25% of the shorter body's eight-word sequences, or any identical 120-word passage.
4. Require passing and failing fixtures for every exercise.

Calibrate the proposed similarity thresholds against existing articles before enforcement. Mechanical similarity checks cannot establish scientific originality.

## 4. This week's ten

Counting bilingual papers as single works:

1. `symbols`, because all fifteen modes depend on it.
2–5. The four line-code papers, largest family first, because they address the greatest number of thin pages.
6–10. Coherent PSK, differential detection, rotating constellations, QAM, APSK, in that dependency order.

Ship each paper with its member pages and executable examples. Otherwise the ten papers leave the owner's original complaint unresolved.