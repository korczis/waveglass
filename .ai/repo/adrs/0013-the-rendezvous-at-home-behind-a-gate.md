---
schema: adr/v1
id: adr-0013
kind: adr
title: The rendezvous runs at home, and a gate on Gigalixir is its public door
status: accepted
date: 2026-12-25
tags:
  - server
  - remote
  - security
provenance:
  origin: authored
---

# ADR 0013: the rendezvous runs at home, and a gate on Gigalixir is its public door

## Context

ADR 0007 left the public page without a rendezvous until Majordomus could carry one, so the page
offered no radio at all. The owner's answers of 2026-12-25, asked through the dialog, verbatim:

- "Kde má rendezvous běžet?" The answer: **"ne ne, musi to bezeet nekde na vlastnim hw a nejak chyte to
  prooutovat skrze gialyzir stun/discovery/..."**
- Gigalixir's free tier has one place, held by the stopped application `prismatic-majordomus`. "Co s tím
  slotem?" The answer: **"Uvolnit slot (Recommended)"**. The cost named beside it: the hosted hub of
  Majordomus does not come back there without a paid tier.
- "Gigalixir na free tieru zastaví aplikaci, která 30 dní nedostala nasazení. Týdenní automatické nasazení z
  GitHubu potřebuje tvůj e-mail a API klíč ke Gigalixiru jako šifrované secrets v repozitáři
  korczis/waveglass. Smím je tam uložit z tvého ~/.netrc?" The answer: **"Ano, uložit (Recommended)"**. They are
  the secrets `GIGALIXIR_EMAIL` and `GIGALIXIR_API_KEY`, which `gate.yml` alone reads (session
  3654ba4c-6898-4ea8-b889-d3a68858268f).

The machine at home has no public address. Gigalixir passes HTTP only, so STUN cannot run there.

## Decision

1. `waveglass rendezvous` runs beside the radio and listens on the loopback. The radio waits there.
2. `waveglass gate` (`native/server/gate.rs`) is the public address, `server/remote.json` names it, and it
   knows nothing: it hands a page's question to the uplink and the answer back, from memory.
3. `waveglass uplink` runs at home and only connects outwards: it holds questions open at the gate, as a
   radio does at the rendezvous. Whoever holds its secret answers for home; the gate has the SHA-256.
4. Two things pass, the list and a call, and both halves check it. The requests of a radio (`wait`,
   `answer`) have no public address any more.
5. STUN stays with the public servers of `server/remote.json`.
6. What is bounded: a body, the requests held, the questions on their way, the time of each. A gate or a
   home that was away is found again by itself, within 30 s.
7. The gate has its own small HTTP server (`native/server/http.rs`), a thread for each connection. The library
   it began with left a request unread behind a held one when two came together; a test on Linux showed it.

## Alternatives rejected

- **The whole rendezvous on Gigalixir:** the owner wants it on his own machine.
- **Tailscale Funnel:** fewer parts, and the machine's private name would stand in a public repository.
- **A WebSocket for the uplink:** a held request needs no second protocol, and its loss is one question.

## Consequences

- The gate sees offers and answers, as any rendezvous does. It holds neither the radio's key nor a proof
  that is worth anything on another connection (ADR 0007).
- The free tier stops an application without a deploy for 30 days, so `gate.yml` deploys every week, and
  after each change of the gate on `main`, always a commit whose whole run of `CI and Pages` is green
  (`scripts/gate-due.sh`; since 2026-12-30, a push deployed before its tests had run). Only the newest green commit is
  ever deployed, never one older than what answers, and each day a deploy that was lost is made up for. It
  asks every day whether the gate, home and a radio answer.
- One gate serves one home. A second home needs its own.
