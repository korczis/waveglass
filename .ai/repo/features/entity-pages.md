---
schema: feature/v1
id: entity-pages
kind: feature
title: Every station, band, protocol, signal, mode, DSP stage, feature, radio, example, MCP tool and API operation has its own page
short_title: Entity pages
headline: Open any thing the radio's data holds on its own page, linked to everything it relates to, and from there in the radio.
summary: scripts/routes.mjs derives one route per entity from the data; scripts/build.mjs renders each from data-driven components with canonical, OpenGraph and JSON-LD, plus the sitemap, llms.txt, the search index and a static JSON API with OpenAPI; the MCP tool entity and GET /api/entities serve the same index.
status: stable
weight: 145
rules: [project.every-entity-has-a-page, fleet.every-entity-has-a-page, project.new-code-tested]
docs: [README.md]
tags: [quality]
---

## What it does

It gives every entity of the data one page and every kind a catalogue, links every mention through one link function, opens the radio in the entity's state where the radio can act on it, and serves the same data to search engines, programs and agents.

## What it does not do

It types no page: a thing that is not in the data has no page, and a page that no route yields is not built.

## Evidence

- test: every route loads and mounts its components
- test: every link into the radio opens it at the state it names
- test: one page per entity of each source
- test: what_the_page_is_built_from_is_answered_without_a_radio
- doc: ## Every entity has its own page
- explained: Every thing the radio's data holds has its own page
- ui: entity-kinds
- api: /api/entities
- mcp: entity
- opens: #entities
