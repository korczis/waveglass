# What the owner required and decided, 2026-12-25

## Required

- One app supports several radios, each with a worker of its own. In the page radios are added, removed, configured and
  switched on and off while it runs, and their settings can be kept.
- The design is reviewed by several AIs: clean, in Rhai where that fits, extensible, configurable, pluggable and open to
  change, with tests, benchmarks, examples, documentation and care for the interface.
- algoglyph gets the algorithms that this needs.
- Added the same day: a radio can be handed on as a stream (MCP, server-sent events, WebSocket), from the page, the API
  and MCP, so that several consumers use it at once. The page has a configuration page of production grade, and a
  configuration can be saved.

## Decided

| On | The owner chose |
| --- | --- |
| How it is built, since the server is in Python and a rule forbids new modules in it | A supervisor in Rust, and a process for each radio |
| Who may add, remove, switch on and off radios in the page and change their kept settings | Only who has the admin key |

Rejected with it: threads inside today's Python server, porting the whole server to Rust
first, and management open to everybody on the network.
