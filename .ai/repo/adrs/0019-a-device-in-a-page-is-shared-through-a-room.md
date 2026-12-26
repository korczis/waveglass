---
schema: adr/v1
id: adr-0019
kind: adr
title: A device in one page is shown in another through a sealed room at the gate
status: accepted
date: 2026-12-26
tags:
  - server
  - security
  - ui
provenance:
  origin: authored
---

# ADR 0019: a device in one page is shown in another through a sealed room at the gate

## Context

The owner's order of 2026-12-26, verbatim: "potrebuji funkcni public link, ktery muzu poslat kamaradovi a on bude schopen
interagovat s mym flipper, hackrf, whatever, klic v params, etc, vymysli to nejak chhytea robustne, otestuj, pokryj testy,
otesteuj v playwright".

A radio has a server that answers for it (ADR 0012). A Flipper hangs on the USB port of the owner's computer
and only the page there reaches it (ADR 0016). Its buttons do more than show: from its menus it types keys into the
computer it hangs on (BadUSB) and transmits what is on its card.

Asked through the dialog the same day (session afdcbfa9-116a-42b5-84d5-2ccdc1abcbe4), "Co smí kamarád dělat s Flipperem
přes odkaz? Flipper visí na USB tohoto Macu, takže volné mačkání tlačítek znamená i BadUSB (psaní kláves do tvého
Macu) a vysílání nahrávek z karty.", the owner answered: **"Obraz + tlačítka se schválením"**: "Vidí živou obrazovku. O
ovládání požádá, ty ho na svém počítači povolíš na omezenou dobu a můžeš ho kdykoli utnout. Cena: musíš být u počítače."
The link has no end until it is revoked (ADR 0018).

## Decision

1. **The owner's page is the host.** It has the device, and the owner who allows a guest sits there. No new program.
2. **They meet in a room at the gate** (`native/server/rooms.rs`): two short lists in memory, asked by HTTPS requests
   that wait. It works wherever a page opens, also where UDP is blocked. The rooms, their items, sizes and waiting
   requests are bounded, and a room ends 90 s after its host left.
3. **The gate reads nothing.** Every item is sealed with AES-GCM by a key made from the link's (HKDF), which stands behind
   the `#` and reaches no server. The room's name is made from it too, so it cannot be turned into the key.
4. **The host alone decides about a button** (`may` in `src/gear/room.js`, proven in `proofs/Waveglass/Share.lean`): the
   guest the owner named, before the end, no faster than a hand. An item heard twice, or said to an earlier run of the
   page, is not taken. Stop works at once and needs no answer from anybody.
5. **To revoke the link is to throw its key away.** A new one makes another room.

6. **The page shares any device that has a screen and buttons** (`src/gear/share.js`), not a Flipper: the
   screen and the buttons are one part of the device pane (`src/gear/face.js`), whether the device is here or a
   friend's. A yes lasts ten minutes. The notice that asks stands over every pane, and Stop stands in it.

## Alternatives rejected

- **WebRTC between the two pages:** quicker, but it needs the relay's credentials in a public page for networks without a
  direct way, and shows each side the other's address. A press and its new screen take about a quarter of a second
  through a room on one machine.
- **A program beside the Flipper:** it would work with the page closed, when nobody is there to allow anything.
- **A list of forbidden buttons:** the Flipper has six, and the menus behind them are what matters.

## Consequences

- The owner's page must stay open.
- While a guest is allowed, they can do what the device's menus can. The page says so when it asks the owner.
- Who runs the gate learns that a room is in use, when, how much passes and from which addresses.
