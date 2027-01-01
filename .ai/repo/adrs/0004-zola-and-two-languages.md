---
schema: adr/v1
id: adr-0004
kind: adr
title: The site is rendered by Zola, in English and Czech
status: accepted
date: 2026-12-24
tags:
  - site
  - i18n
provenance:
  origin: authored
---

# ADR 0004: the site is rendered by Zola, in English and Czech

- Inputs: the requirement of 2026-12-24 that the site be made by Zola in Czech and English, issue #27, a pilot in Zola 0.23.6.

## Context

`scripts/build.mjs` rendered every page of the site itself, in English only: the markup lived in
JavaScript strings beside the code that derives the facts, and a second language had no place to go.

## Decision

- **Node derives, Zola renders.** The scripts keep reading the tree (routes, facts, tables,
  relations, the existence matrix) and write one page model per page and language. Zola, pinned in
  `.zola-version` for the local build and CI alike, renders the models with Tera templates that
  carry the Flowbite markup.
- **English keeps its addresses, Czech is under `/cs/`.** No existing link breaks. A page names its
  twin (`hreflang`), and the language switch keeps the page and the state in its address.
- **One catalogue of translations**, `i18n/cs.json`, keyed by the English sentence. The templates
  and the scripts say everything in English; `scripts/i18n.mjs` puts a rendered page's sentences
  into its language, in the text, the attributes and the data its scripts draw. Working on the
  rendered page, rather than on calls around each string, is what lets the build refuse any
  sentence without Czech wherever it came from, and a Czech entry that nothing uses. Names,
  identifiers, units, API schemas and quoted sources are not translated (`translate="no"`).
- **The radio stays one self-contained file**, because a radio host serves it without the site.
  It is not rendered by Zola; the build writes it once per language with words from the same
  catalogue (`dist/app/`, `dist/cs/app/`), and a radio host serves the Czech one at `/?lang=cs`.

## Consequences

- Building the site needs Zola as well as Node.
- A change to an English text fails the build until its Czech follows in the same change.
- The browser suites, the site audit and axe run over both languages.
