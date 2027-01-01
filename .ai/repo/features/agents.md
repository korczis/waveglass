---
schema: feature/v1
id: agents
kind: feature
title: Agents tune, read and listen through MCP, from a script or from the browser
short_title: Agents, MCP and WebMCP
headline: Let an agent tune the radio, read RDS and listen, with the same tools everywhere.
summary: waveglass mcp serves the tools over stdio, waveglass serve over HTTP, and the page registers the very same tools on document.modelContext (WebMCP), both read from server/mcp.json, next to the HTTP API described by server/openapi.json.
status: stable
weight: 110
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [agents]
---

## What it does

It offers an agent the tools of `server/mcp.json` over stdio, over HTTP and in the page: tune, read the spectrum and the stations, choose and plan a receiver, hear the devices of a band, look up any entity, and ask what was seen, what is new and why. Watching says what came and went on a band, and where a program reads the same without an end.

## What it does not do

It grants no transmit tool, and tuning needs the bearer token when the server sets one.

## Evidence

- test: WebMCP: the page offers the MCP server's tools
- test: without WebMCP the page says so
- test: an_agent_drives_the_simulated_radio
- test: an_agent_uses_the_radios_over_http_with_its_own_token
- test: the_token_and_the_bridge_go_where_they_must
- doc: **WebMCP.**
- explained: this browser offers no WebMCP
- ui: webmcp-state
- api: /mcp
- mcp: watch
- mcp: receiver_apply
- opens: #agents
- module: native/server/mcp.rs
