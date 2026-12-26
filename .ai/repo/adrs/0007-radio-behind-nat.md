---
schema: adr/v1
id: adr-0007
kind: adr
title: A radio behind NAT meets the public page at a rendezvous and talks to it directly
status: accepted
date: 2026-12-25
tags:
  - server
  - security
  - remote
provenance:
  origin: authored
---

# ADR 0007: a radio behind NAT meets the public page at a rendezvous and talks to it directly

- Inputs: the owner's order of 2026-12-25: a radio on a private network should be a source of the
  public page "i kdyz je za natem", by "gigalyxir + stun / ice via majordomus mesh discovery based on
  filtered capabilities".
- The owner's answers of 2026-12-25, asked through the dialog, verbatim:
  - "Rádio na vzdáleném PC má být z veřejné stránky waveglass dostupné i přes NAT. Kdo se k němu smí
    připojit?" The answer: **"Poslech všem, ladění s klíčem"**. The cost named beside it: it
    publishes what is received and so roughly where, and it loads the home line.
  - "Kde poběží malý server, který prohlížeč a rádio navzájem seznámí (signalizace pro WebRTC)?" The
    answer: **"Gigalixir (Recommended)"**. Its free tier refused a second app.
  - Asked then where to put it (a paid Gigalixir, Deno Deploy, the radio's own computer), the owner
    wrote: **"hackni to pres majordomus dev extension in rhai"**.
  - "Kde má ten server běžet do té doby?", asked once it was read that Majordomus's extensions are an
    open pull request with no shared state and no public path. The answer: **"Počkat na Majordomus"**.
    The cost named beside it: the public page reaches no radio until that lands, at no known date.

## Context

A page on GitHub Pages cannot reach a radio host on a private network: there is no address, and an
https page may not call a plain http one. A VPN solves it for its members only.

## Decision

- **WebRTC data channels, page to radio.** ICE with public STUN servers finds the way through both
  NATs, DTLS encrypts it, and every browser has it. The media does not pass through a server.
- **A rendezvous that knows nothing.** `waveglass rendezvous` (`native/server/rendezvous.rs`; Python until ADR 0012)
  holds its state in memory and passes one offer and one answer. A radio waits there by a held HTTP
  request, so it needs no WebSocket and no open port. Only enrolled radios may wait (the SHA-256 of
  a secret in the setting `WAVEGLASS_RADIOS`), so nobody else can put a name on the public page.
- **Where the public one runs** (superseded by ADR 0013: at home, behind a gate): in the owner's Majordomus, as an extension, once it can carry one. Until
  then `server/remote.json` names none, the published page asks nobody and says so, and the feature is a
  draft. `waveglass rendezvous` is the contract the extension must keep, and works for anyone who
  hosts it.
- **Capabilities, not addresses.** A radio says its range, modes, kind and who may use it
  (`server/remote-radio.schema.json`), and the list can be asked by them (`/radios?covers=98&mode=wfm`).
- **The radio's side is a program of its own** (`waveglass remote`, native/server/remote.rs). It speaks to the radio by the HTTP API
  every web server uses, so it works with any radio waveglass drives, and the radio's process gains no
  dependency (WebRTC is this program's alone). It offers five things and no address.
- **The key is proved, never sent.** The page signs its certificate's fingerprint with the key
  (HMAC-SHA-256), the radio signs its own. The rendezvous could try to stand between the two, and would
  hold neither proof. Listening is open or needs the key; tuning always needs it. A link may carry the key
  after its `#`, which no browser sends to a server; the page takes it out of the address bar at once.
  Such a link is the key: it ends only when the owner changes the key.
- **What stays at home:** the machine's name, kernel, services and serial numbers are taken out of the
  status, and the addresses inside the network are taken out of the answer to a caller without the key.

## Alternatives rejected

- **A relay (TURN, or the frames through the rendezvous)** (superseded by ADR 0014)**:** it would open every network, and every
  listener's stream would go through a rented host. It can be added in `server/remote.json` when
  a network needs it.
- **A tunnel (Tailscale Funnel, a reverse proxy):** simpler, and it puts the radio's HTTP server on
  the public internet.
- **The Majordomus mesh as the transport:** it links the owner's machines, and a visitor's browser is
  not one. Its idea of asking by capability is kept.

## Consequences

- Two networks whose NATs both choose a new port for each peer find no way. The page says so.
- Each listener costs the home line about 1.6 Mbit/s of audio and 0.5 Mbit/s of frames;
  `WAVEGLASS_REMOTE_CALLERS` bounds them, 4 by default. One more place is kept for who holds the key, so
  strangers cannot shut the owner out.
- What is received tells roughly where the radio stands. The owner accepted that.

## Since

- Superseded on 2026-12-26: two networks whose NATs choose a new port for each peer meet at a TURN relay when the
  radio's owner sets one up (ADR 0014). It carries what is already encrypted. Without it the consequence stands.
- An https page may call a plain http address on the visitor's network after the browser asks (ADR 0008).
