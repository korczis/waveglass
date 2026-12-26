---
schema: adr/v1
id: adr-0023
kind: adr
title: Bands, channels and frequencies are found by typing, in one flat list with one ruler
status: accepted
date: 2026-12-26
tags:
  - ui
  - architecture
provenance:
  origin: authored
---

# ADR 0023: bands are found by typing

- Input: the owner's order of 2026-12-26, "to menu s bands, ten tree view, list vypada fakt velice zastarale";
  "skutecne nedokazme najit best pracitces a uldelat moderni, erogonmoick ,featyres reasch,sleek ?".
- Builds on ADR 0021 (surfaces are drawn from data).

## Context

The Tune pane was a column of names. It did not say where a band lies, the channels of a band could not be reached
from it, and the field in the top bar took MHz only. A person who knew "marine 16" had to know 156.8 as well.

## Decision

1. **One field finds everything.** `src/finder.js` indexes the bands' scripts: names, purposes, parts and channels,
   in English and in the reader's language. There is no typed list. `G` goes to it, and a name typed in the top
   bar is handed to it.
2. **A number means what the plans say.** One that a channel is called is that channel first, in the band in use
   before others. One with a decimal point, or that no channel is called, is a frequency first. Both are
   always offered.
3. **Typing never tunes.** The radio may be shared. Enter takes the first, highlighted result.
4. **One flat list,** in the order the scripts give. A band the radio cannot reach stays in its place, disabled,
   and says so.
5. **One ruler, logarithmic, to look at.** It shows each band, the dial and the row pointed at. It is hidden from
   assistive technology, because each row says its range.
6. **Silence about what is not known.** Only the band in use says what is on the air.

## Which source led to which choice

| Source, as read on 2026-12-26 | What it says | What it led to |
|---|---|---|
| Nielsen Norman Group, Flat vs. Deep Hierarchies | flat works "if you have distinct, recognizable categories"; deep ones need "shortcuts that lead directly to lower levels" | nine bands in one list, and typing as the shortcut to their channels |
| WAI-ARIA APG, Listbox | options cannot hold interactive elements | native buttons beside links, no listbox |
| WAI-ARIA APG, Combobox | arrows move from the field to what it found, Escape empties it | the same keys, with the focus itself moving |
| RFAnalyzer's documentation | its stations and bands are filtered by frequency, mode or words | one field for all three |
| Flowbite, llms-full.txt | search input, list group with buttons | the field and the rows |

What three outside advisors said, and where this differs, is in
[the consultation](../../../docs/consensus/2026-12-26-bands-menu/decision.md).

## Consequences

- A band or a channel added to `bands/` is found, listed and drawn without a change to the page.
- `proofs/Waveglass/Ruler.lean` proves that a mark stays on the ruler, covers its band, is never too thin, and that
  marks keep the bands' order. How results are ranked is held by property tests, not by a proof.
- The menu has not been tried with users. That it needs fewer steps is counted, not measured with people.
