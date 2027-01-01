---
schema: feature/v1
id: guides
kind: feature
title: Guides to the principle, the topology, the architecture, the hardware, the bands and a radio's job, each with a figure you drive
short_title: Guides
headline: Learn how the radio works, how its parts connect and how to put a HackRF behind it, in a guide written for you, with a figure you drive.
summary: docs/guides/*.md are entities of scripts/routes.mjs; their numbers are read from the code at build time, their tables are derived, every entity they name is a link and lists the guide under "Explained in"; each carries one interactive figure (its state in the address; ECharts, or for a node graph Cytoscape.js laid out by ELK, loaded on use), the landing's Start here routes every kind of reader to the guides written for them, and the landing shows the topology guide's own figure (src/graph-figure.js).
status: stable
weight: 147
rules: [project.articles-are-papers, project.every-entity-has-a-page, project.landing-is-derived, project.new-code-tested]
docs: [README.md]
tags: [guide, quality]
---

## What it does

It explains waveglass to each kind of reader (listen, connect a radio, integrate, learn the DSP): the principle from IQ to sound, the seven ways to run it and the protocol on every connection, the processes, modules and data flow, the hardware with its packages, settings, gains and WebUSB, and the bands with their views. Each guide has a figure the reader drives: an FM signal through a discriminator, the topology by the way it runs, the DSP chain by mode, the gains and widths by rate. The guides to the principle, the topology, the architecture, the hardware and the bands are papers: numbered equations, cited works and labs with tasks the page judges (src/labs/). So is the page of each DSP stage, from the window of the spectrum to the resampler (docs/stages/), and of each mode: wide FM, narrow FM, AM and the one that only looks (docs/modes/). Modes that share their mathematics share a paper (docs/papers/), and the page of each mode of symbols follows a message of its own station symbol by symbol, with an exercise. The guides are served as pages, in the static JSON API, in server/entities.json and through the MCP tool entity.

## What it does not do

It types no number the code holds, names no machine, address or person, and does not replace the ADRs: a guide links them.

## Evidence

- test: every guide's figure loads on use and is driven, its state in the address
- test: every lab of an article is solved in the browser
- test: the points of an exercise stand on a circle at any width
- test: an equation of an article is read by its number
- test: test/labs.test.mjs
- test: test/papers.test.mjs
- test: test/families.test.mjs
- test: test/symbols.test.mjs
- test: test/turns.test.mjs
- test: test/tables.test.mjs
- test: a node graph is Cytoscape laid out by ELK
- test: Start here routes every reader to the guides written for them
- test: the landing draws who talks to whom when it comes near
- test: a guide's numbers, tables and links are derived, and a bad one fails the build
- doc: ## Guides
- explained: Pick what you came for
- ui: start-here
- api: /api/entities
- mcp: entity
- opens: #start-here
- module: src/graph-figure.js
- module: src/graph.js
- module: src/entity.js
