---
schema: adr/v1
id: adr-0018
kind: adr
title: A guest has a key of its own, which can be limited and revoked
status: accepted
date: 2026-12-26
tags:
  - server
  - remote
  - security
provenance:
  origin: authored
---

# ADR 0018: a guest has a key of its own, which can be limited and revoked

## Context

The owner's order of 2026-12-26, verbatim: "potrebuji funkcni public link, ktery muzu poslat kamaradovi a on bude schopen
interagovat s mym flipper, hackrf, whatever, klic v params, etc, vymysli to nejak chhytea robustne, otestuj, pokryj testy,
otesteuj v playwright".

A link with the radio's key (`?remote=<id>#key=<key>`) gives away the one key there is: it never ends, it can only be
taken back by changing it for everybody, and who holds it learns the addresses inside the owner's network.

Asked through the dialog the same day (session afdcbfa9-116a-42b5-84d5-2ccdc1abcbe4), "Jak dlouho má odkaz pro kamaráda
platit, když neřekneš jinak? Zrušit ho půjde kdykoli a hlavní klíč se v něm nikdy neobjeví.", the owner answered:
**"Bez konce, dokud ho nezruším"**.

## Decision

1. `waveglass guest add <name>` makes a key by chance and prints the link. It tunes, or with `--listen` only sees and
   hears. It has no end unless `--days` gives it one.
2. The keys stand in one file (`WAVEGLASS_REMOTE_GUESTS`, readable by its owner alone). The radio's side reads it at
   every question and every 2 s for a guest who is connected, so `waveglass guest revoke <name>` ends that connection too.
3. The page is not changed: a guest proves its key as the owner does, and the radio finds out whose key it was. The link
   does not say what it allows.
4. A guest gets the answer a stranger gets, without the addresses inside the network. The place kept free for the owner
   is not given to a guest.
5. A list that cannot be read lets no guest in and is not written over. The main key needs no list.

## Alternatives rejected

- **A key that carries its own rights and end, signed with the main key:** it needs no list, but it cannot be revoked
  without one.
- **An end by default:** the owner chose none.

## Consequences

- The file holds keys as they are: the proof is an HMAC, which needs them. Who can read it can call as any guest.
- A link that is passed on works for whoever has it, until it is revoked. Give each guest a link of its own.
- A guest who tunes moves the one radio for everybody.
