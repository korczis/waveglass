---
schema: feature/v1
id: sidebar-a11y
kind: feature
title: The sidebar reads to assistive tech as it looks, a column on the desktop and a drawer on a phone
short_title: Sidebar for every reader
headline: A screen reader finds the sidebar's links on the desktop, and a closed drawer on a phone stays out of its way.
summary: From 1024 px up the sidebar is a plain column with no dialog role and nothing hidden; below it the menu button opens and closes a drawer, src/app.js keeps aria-expanded, the backdrop and the drawer's visibility in step across the breakpoint.
status: stable
weight: 85
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [ui]
---

## What it does

It shows the sidebar as a rail with one open pane to every reader on a wide screen, and as a bar at the bottom with a drawer over the page on a narrow one. The pane folds away with `B` and stays as you left it.

## What it does not do

It does not trap focus in the column, and it does not keep a drawer open once the page is wide enough for the column.

## Evidence

- test: at 1440x900 the sidebar is no drawer
- test: at 375 the sidebar is a drawer
- test: across the breakpoint the sidebar follows the width
- test: the rail opens one pane at a time and folds it away
- test: on a phone the rail is the bar at the bottom
- doc: as a column it is read by assistive tech
- explained: Open sidebar
- ui: toggleSidebarMobile
- opens: ?f=98.000&m=wfm&listen=99.1

## Existence

- api_mcp: not applicable, the sidebar is how the page lays its controls out for a reader; programs reach what it shows through the radio's routes and tools (rows Tunes like a radio and Agents)
