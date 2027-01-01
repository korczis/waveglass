---
schema: adr/v1
id: adr-0013
kind: adr
title: The rendezvous runs beside the radio, and a small public gate is its door
status: accepted
date: 2026-12-25
tags:
  - server
  - remote
  - security
provenance:
  origin: authored
---

# ADR 0013: the rendezvous runs beside the radio, and a small public gate is its door

## Context

ADR 0007 left the public page without a rendezvous until Majordomus could carry one, so the page
offered no radio at all. On 2026-12-25 the owner decided that the rendezvous runs on hardware of one's own, and that only a
way to it is hosted. The hosting service that carries the gate has a free tier with one place. The owner gave it the
place of an application that had been stopped; the cost is that this one, the hosted hub of Majordomus, does not come
back there without a paid tier. The service stops an application that got no deploy for 30 days, so the gate is
deployed every week by a workflow. The credentials it needs are encrypted secrets of the repository, which
`gate.yml` alone reads.

The machine beside the radio has no public address. The hosting service passes HTTP only, so STUN cannot run there.

## Decision

1. `waveglass rendezvous` runs beside the radio and listens on the loopback. The radio waits there.
2. `waveglass gate` (`native/server/gate.rs`) is the public address, `server/remote.json` names it, and it
   knows nothing: it hands a page's question to the uplink and the answer back, from memory.
3. `waveglass uplink` runs beside the radio and only connects outwards: it holds questions open at the gate, as a
   radio does at the rendezvous. Whoever holds its secret answers for that radio; the gate has the SHA-256.
4. Two things pass, the list and a call, and both halves check it. The requests of a radio (`wait`,
   `answer`) have no public address any more.
5. STUN stays with the public servers of `server/remote.json`.
6. What is bounded: a body, the requests held, the questions on their way, the time of each. A gate or an
   uplink that was away is found again by itself, within 30 s.
7. The gate has its own small HTTP server (`native/server/http.rs`), a thread for each connection. The library
   it began with left a request unread behind a held one when two came together; a test on Linux showed it.

## Alternatives rejected

- **The whole rendezvous at the hosting service:** it is to run on hardware of one's own.
- **A public address from a VPN service:** fewer parts, and the machine's private name would stand in a public repository.
- **A WebSocket for the uplink:** a held request needs no second protocol, and its loss is one question.

## Consequences

- The gate sees offers and answers, as any rendezvous does. It holds neither the radio's key nor a proof
  that is worth anything on another connection (ADR 0007).
- The free tier stops an application without a deploy for 30 days, so `gate.yml` deploys every week, and
  after each change of the gate on `main`, always a commit whose whole run of `CI and Pages` is green
  (`scripts/gate-due.sh`; since 2026-12-30, a push deployed before its tests had run). Only the newest green commit is
  ever deployed, never one older than what answers, and each day a deploy that was lost is made up for. It
  asks every day whether the gate, the uplink and a radio answer.
- One gate serves one uplink. A second one needs a gate of its own.

## Added since

- The gate also holds rooms in which two pages meet to share a device. It cannot read what passes through them (ADR 0019).
- This record keeps the address it was first given, its file name and that of its page, so that links to it hold.
