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

ADR 0007 rejected a relay until a network needs one. Measured on 2026-12-25, the owner's does. Its provider
puts it behind a carrier's NAT, so no port can be forwarded, and the NAT gives one socket another public port
for each server it asks. A visitor on GitHub's network saw the radio in the list and got no connection.

The owner was asked through the dialog, in session 3654ba4c-6898-4ea8-b889-d3a68858268f: "Zvenku je nutný
přenosový bod. Který mám použít?" The answer, verbatim: **"Cloudflare TURN (Recommended)"**. The other two
were the gate on Gigalixir as a relay, and no relay.

At home the router does not return packets to its own public address, and the machine's firewall dropped what
came in. Asked for one rule, UDP 60100-60199 from the home network alone, the owner answered: **"Ano, jen z
LAN (Recommended)"**.

The service was switched on on 2026-12-26 in the same session. Asked whether to accept its terms and charges
above the free 1,000 GB a month, the owner answered: **"Ano, aktivovat (Recommended)"**. With the relay as the
only way left in the answer, a browser without the radio's key was connected in 0.3 s; of 13 ordinary calls
without the key 12 connected, in about half a second. The one that did not, soon after a restart, got an answer
without a relay's address; why is not known. All were made from the home network.

## Decision

1. `waveglass remote` opens an address at a TURN service for each caller, with a credential made for that
   caller, and names it in its answer beside the direct ones. ICE takes a direct way where there is one.
2. Only the radio's side uses the service. A page gets no credential and needs none.
3. The service is a setting (`WAVEGLASS_RELAY_KEY`, `WAVEGLASS_RELAY_TOKEN`). Without it, or when it does not
   answer within 5 s, the caller is answered with the direct ways alone. The 5 s bound the question for a credential.
   Since 2026-12-26 the answer goes out as soon as one public address and one at the relay are known, and waits
   at most 2 s for the first and 4 s for the second. An address no STUN server answers holds nobody up: on the
   owner's machine five of six answered within 18 ms and Tailscale's never did, so every caller waited 5 s.
4. `WAVEGLASS_REMOTE_PORTS` keeps the radio's sockets in a range that a firewall can name.

## Alternatives rejected

- **The gate as a relay:** more code, a TCP way for what is live, and a free instance whose limit on traffic
  is not documented.
- **A credential for the page too:** it would be published with the page, and one side is enough.

## Consequences

- The relay sees both public addresses and how much passes, never what: DTLS ends in the browser and at the
  radio.
- Cloudflare bills what it sends to its client, which is the radio's side: the questions, not the stream.
- At home a page needs the radio's key to connect: the home addresses go only to a caller with it (ADR 0007).
  Without the key it goes through the relay.
