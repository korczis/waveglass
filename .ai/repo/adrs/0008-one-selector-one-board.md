---
schema: adr/v1
id: adr-0008
kind: adr
title: One selector for every radio, one blackboard for the page's state, and a direct way to a radio at an address
status: accepted
date: 2026-12-25
tags:
  - ui
  - remote
  - security
provenance:
  origin: authored
---

# ADR 0008: one selector for every radio, one blackboard for the page's state

- Inputs: the requirements of 2026-12-25: the application keeps its state on a persistent board that the interface is
  wired to, the radio is selected in the top bar, and a radio behind NAT is reached from a browser by an easy choice
  there.
- Consulted: an independent agent on the interaction design (the selector, its states and keys, the
  board, what must never happen on load). A second model was asked and was out of quota that day.

## Context

Six ways to a radio stood in four places of the sidebar, and each kept its own idea of what was in
use. Page state was spread over single keys. Loading the page again retuned a radio others listened
to, because the address carried its last tuning. ADR 0007 held that an https page may not call a
plain http address; the rendezvous it chose waits for another project.

## Decision

- **A radio at an address, directly.** Measured in Chrome 159: a public https page may fetch a plain
  http address of the local network or a VPN's range once its user allows it (the permission
  `local-network-access`) and the server answers with CORS headers. So the page is a client of the
  radio's ordinary HTTP API, and no server stands between them. This corrects ADR 0007's context for
  anyone whose computer reaches the radio; the rendezvous stays for those whose does not.
- **The radio names the sites it lets in** (`--origins`, none by default). Without it any page a
  listener opens could read or tune the radio through their browser. A star is refused.
- **An address is private.** It is kept in this browser, never in the page's address. The one link that
  carries it does so after the `#` and only fills in the field: opening it is the reader's click.
- **One door.** `take()` in `src/app.js` is the only way from a radio to another. The new one is asked
  first and the old one plays until it answered.
- **One board** (`src/board.js`): a key is a start, a check and a sentence; components get, set and
  watch. Secrets, the listener's stations and band scripts keep records of their own, listed with
  the reason in `test/board.test.mjs`, which refuses any other use of `localStorage`.
- **Never on load:** sound, USB, a scan, a tune of a shared radio, or a permission question.

## Consequences

Firefox and Safari have no such permission today, and the page says so instead of failing dumbly.
On plain http the browser gives no AudioWorklet to the radio's own page, but the public https page has
it, so a radio opened there gets the low-latency path without a TLS proxy.

## Since

- The rendezvous no longer waits for another project: it runs beside the radio, behind a gate (ADR 0013).
- A page without a radio of its own asks the rendezvous once when it loads and says how many real radios can
  be heard. It connects none, and an empty or failed answer is not mentioned.
- **Find a radio on this computer** asks `127.0.0.1` at the server's default port, by a click only, so the
  browser's question about the local network follows an act of the reader. A page hears no UDP, so the
  announcements of the servers on a network stay out of its reach, and the page says so.
- A radio that only its key tunes keeps its own frequency. The page names the one that was asked for, and
  tunes it once the key is verified.
- A link never tunes a radio over the internet by being opened, for others may be on it (2026-12-29). Where the key is
  there already the page used to drop what the link asked for without a word. Now a card says it and offers it with one
  press (`src/offer.js`). A link to the page's own radio tunes it as before. Nothing of the link reaches the page's
  state before the press, and what is named and what is tuned are one value. The address stays the link's until it is
  answered; an address the page wrote afterwards is marked in the entry of the history (and as `stood=1` in the link to
  the other language), so neither Back nor a reload asks for a place where the radio once stood.
- A page is no longer held to one radio: several run, one is shown and one is heard (ADR 0028).
- `take()` is no longer the only way from one radio to another (ADR 0028). That a page never tunes, plays or asks for a
  permission when it loads stands.
