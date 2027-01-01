---
schema: feature/v1
id: two-languages
kind: feature
title: The whole site in English and Czech, from one source, never half translated
short_title: English and Czech
headline: Read every page in English or Czech, and switch without losing your place.
summary: Zola renders every page for each language; scripts/i18n.mjs puts the Czech page's own words in from the one catalogue i18n/cs.json, a whole sentence at a time, and the build refuses a sentence without a translation and a translation nothing says.
status: stable
weight: 156
rules: [project.every-entity-has-a-page, project.new-code-tested]
docs: [README.md]
tags: [guide]
---

## What it does

It gives the landing, the radio, the guides, every catalogue and every entity a Czech page at the same path under cs/, with its own card, description, search and address, each naming its twin for search engines; the switch in the navbar opens the same page in the other language with its filter, figure, settings and tuning kept. A radio host serves the Czech radio at ?lang=cs. The static figures are Czech too, the words in each drawing translated by the build.

## What it does not do

It translates no name, code, address or API field, and quotes the repository's own files in the language they are written in. On the Czech radio an agent is still answered in English, as the MCP server answers it.

## Evidence

- test: in Czech the page is Czech where its scripts speak too
- test: the radio in Czech
- test: every page names its twin in the other language, and speaks its own
- test: every static figure is in the page's language
- test: test/i18n.test.mjs
- doc: ## Two languages
- explained: Every page is in English and Czech
- ui: language
- opens: #top
- module: src/i18n.js

## Existence

- api_mcp: not applicable, the static API and the MCP tools hold data and schemas a program reads, which are the same for every reader
