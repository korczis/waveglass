---
schema: feature/v1
id: landing-matrix
kind: feature
title: This page, derived from the repository, with the existence matrix of every feature
short_title: Landing and existence matrix
headline: See what waveglass does, and the evidence that each part of it is tested, documented and served.
summary: scripts/build.mjs renders the landing from the feature registry, the stations, the API document, the MCP tools, the tests and the README; scripts/existence.mjs derives the matrix and refuses a new gap against a baseline that only shrinks.
status: stable
weight: 140
rules: [project.landing-is-derived, project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [quality]
---

## What it does

It renders the landing at the site root, forwards an old link that carries the radio's state to the app, and shows the matrix with a link to every cell's evidence.

## What it does not do

It types no number and no cell by hand: what it cannot derive, it does not say.

## Evidence

- test: the matrix renders from existence.json
- test: every link of the landing resolves
- test: a link to the root that carries the radio's state opens the app
- doc: ## The landing and the existence matrix
- explained: Each cell links to its evidence
- ui: matrix-filter
- opens: #matrix
- module: src/landing.js

## Existence

- api_mcp: not applicable, the matrix is data about this repository rather than the radio; it is served as existence.json next to the landing, and the radio's API and MCP tools stay about the radio
