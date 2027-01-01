---
schema: adr/v1
id: adr-0014
kind: adr
title: Where two networks find no direct way, the radio waits at a TURN relay
status: accepted
date: 2026-12-25
tags:
  - server
  - remote
  - security
provenance:
  origin: authored
---

# ADR 0014: where two networks find no direct way, the radio waits at a TURN relay

## Context

ADR 0007 rejected a relay until a network needs one. One was measured, on 2026-12-25, and it does: its provider keeps
it behind a NAT of its own, so no port can be forwarded, and that NAT gives one socket another public port for each
server it asks, which defeats STUN. A visitor saw the radio there in the list and got no connection. How common such
networks are was not measured.

The owner chose a relay between the two, over the gate as a relay and over no relay. It is a TURN service, switched on on
2026-12-26; above a free 1,000 GB a month it is charged for. A browser on the radio's own network may need a firewall
rule beside it, because not every router returns packets to its own public address.

With the relay as the only way left in the answer, a browser without the radio's key was connected in 0.3 s; of 13
ordinary calls without the key 12 connected, in about half a second. The one that did not, soon after a restart, got an
answer without a relay's address; why is not known. All were made from the radio's own network.

## Decision

1. `waveglass remote` opens an address at a TURN service for each caller, with a credential made for that
   caller, and names it in its answer beside the direct ones. ICE takes a direct way where there is one.
2. Only the radio's side uses the service. A page gets no credential and needs none.
3. The service is a setting (`WAVEGLASS_RELAY_KEY`, `WAVEGLASS_RELAY_TOKEN`). Without it, or when it does not
   answer within 5 s, the caller is answered with the direct ways alone. The 5 s bound the question for a credential.
   Since 2026-12-26 the answer goes out as soon as one public address and one at the relay are known, and waits
   at most 2 s for the first and 4 s for the second. An address no STUN server answers holds nobody up: where this was
   measured five of six answered within 18 ms and that of a VPN never did, so every caller waited 5 s.
4. `WAVEGLASS_REMOTE_PORTS` keeps the radio's sockets in a range that a firewall can name.

## Alternatives rejected

- **The gate as a relay:** more code, a TCP way for what is live, and a free instance whose limit on traffic
  is not documented.
- **A credential for the page too:** it would be published with the page, and one side is enough.

## Consequences

- The relay sees both public addresses and how much passes, never what: DTLS ends in the browser and at the
  radio.
- The service bills what it sends to its client, which is the radio's side: the questions, not the stream.
- On the radio's own network a page needs the radio's key to connect: the addresses inside go only to a caller with it
  (ADR 0007). Without the key it goes through the relay.
