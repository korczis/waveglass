---
schema: feature/v1
id: site-bar
kind: feature
title: Every page meets the site bar, on a phone and a desktop, in light and dark
short_title: The site bar
headline: Every page has its own card, canonical address and breadcrumbs, folds its menu on a phone, and follows your theme.
summary: scripts/shell.mjs gives every page one head (canonical, OpenGraph and Twitter with a card scripts/og.mjs draws, JSON-LD) and the Flowbite Pro navbar and footer in Flowbite 4 tokens; Alpine keeps the theme; a phone gets 44 px targets and 16 px text; the 404 page leads home.
status: stable
weight: 155
rules: [project.every-entity-has-a-page, project.new-code-tested]
docs: [README.md]
tags: [ui]
---

## What it does

It builds every page the site serves (the landing, the radio, every catalogue and entity page, the 404 page) on one shell, so each is found, shared and read the same way: a description and a card of its own for search engines and links, breadcrumbs, a navbar a thumb can use, text a phone need not zoom, and the reader's light or dark theme.

## What it does not do

It types no head or card per page: each is derived from the page's route, and a page the routes do not yield has none.

## Evidence

- test: every type of page has its head: canonical, OpenGraph and Twitter with a card that loads, JSON-LD
- test: the theme toggle is Alpine: it flips html.dark on every type of page, keeps it across a reload, and back
- test: on a desktop the live band and the matrix take their height, and the navbar shows its links
- test: test/lockfiles.test.mjs
- doc: ## The site bar
- explained: Every page is built to one bar
- opens: #entities

## Existence

- ui: not applicable, the bar is how every page is built (its head, navbar, footer and theme toggle) rather than a control of its own; test/site.cjs drives each of those on every type of page
- api_mcp: not applicable, the bar shapes pages for readers and crawlers; the data on them is already served by the static JSON API and the MCP tool entity
