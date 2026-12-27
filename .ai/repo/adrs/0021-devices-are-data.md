---
schema: adr/v1
id: adr-0021
kind: adr
title: Devices are data; one store, one list, and settings drawn from descriptors
status: accepted
date: 2026-12-26
tags:
  - ui
  - architecture
  - hardware
provenance:
  origin: authored
---

# ADR 0021: devices are data

- Inputs: the owner's orders of 2026-12-26. "cely ui je nejaky dojebany a nema robustni global state a
  events, rozhodne to nereflektuje spravne stav"; "proc ma flipper svoji sekci a ostani radia ne? nemelo by
  to byt generic? data driven? derived? infered?"; "ja nechci mit pro kazdy jeden existujici sdr jeden
  button, muzou byt device wspecific params, ale to musi byt data driven, infered, derived, genric, dynamic
  - zamyslete se vice ai jak to udelat dle posledni hci standards, nezapomen na property tests and lean".
- Builds on ADR 0008 (one selector, one board) and ADR 0016 (the radio is bidirectional).

## Context

Each surface kept its own copy of a device's state. Measured on the page before this change: after a stream
stalled, the top bar said "the radio stopped" and showed an amber ring, while the panel under it said
"HackRF One · firmware …" and offered Disconnect. Green meant both "can be reached" and "in use". One product had
a rail item, a pane and two Connect buttons.

## Decision

1. **One store, named events.** `src/gear/state.js` holds the devices, the one in use and the one whose controls
   are open. An event a device's phase does not allow changes nothing. An attempt fails by itself after 75 s.
2. **One picture.** `src/gear/page.js` words the state once; the top bar, the list, the switch and the pane read it.
3. **Sources and drivers.** A source lists devices as `{ id, name, kind, transport, here, about, may }`; a driver
   opens one on this computer. Neither the list nor the pane has a branch for a product.
4. **Descriptors.** A setting is a range, a switch, a choice or an action, with its bounds, its unit, what it needs, whether it is
   advanced, whether a guest may use it, and a question for what cannot be taken back.
5. **A type is its record** (amended on 2026-12-26, see below).
6. **Parts by ability.** A live screen, buttons and a card's files are no descriptor. They are parts of the pane,
   shown for a device that has the ability.
7. **A gate** (`scripts/devices.mjs`) refuses a product's name in the page's generic code.

## Amendment of 2026-12-26: choose the type, then its settings

- Input, the owner's order: "Ty buttony \"Connect HackRF\", \"Connect Flipper\" se mi nelibi, nechci mit button pro kazde
  SDR na trhu, chci to mit data driven, derived, integrated, dynamic generic. Rozumej vyberu typ radia a tu chvili
  se objevi radio specific settings, ktere nastavim. Toto by melo byt odvozene, data driven, trait, generic, mozne
  rozsirit pres rhai ci config zvenku bez rekompilace."

What is decided:

1. **The type is chosen first**, not the transport. `drivers/*.json` is the registry; `src/gear/types.js` derives from a
   record its name, the ways to connect it and what is asked before it is. A person knows what they hold in their
   hand; they do not know which browser API reaches it.
2. **The contract of a type is a record and, for a new protocol only, code.** The record names the code
   (`browser: [{ api, code, ids }]`). The code registers itself. A record whose code nobody registers is refused by
   `scripts/devices.mjs`.
3. **One reading of a driver file.** `native/rhai/driver.rs` runs the script and checks the record. The server uses it for
   its folder and the page, as wasm, for a file of the reader's own, so both say the same of the same mistake.
4. **A script is data.** It runs once, without hooks, files or network. It names no program. A switch that any record it
   stands on says powers the antenna keeps that mark and is off by default, whatever hardware the script claims
   (`proofs/Waveglass/Drivers.lean`).
5. **Every radio type can be used somewhere** (`proofs/Waveglass/Types.lean`): what this browser cannot open, a waveglass
   server at an address can.

What was not done: `src/setup.js` (the server owner's list of radios) keeps its own form. It edits what is stored,
with a revision and a secret, and its fields are tested by their own names. It reads the same records.

A type chosen for a device by hand is kept on the blackboard (ADR 0008) by the device's USB numbers, so two devices of
one model share it. **Forget** removes it with the device; without one, a device is listed under the first type that
knows its numbers.

A published link that names a type as its pane (`?pane=<type>`, from before the list) opens the list with that type
chosen. The types are the registry's, so no old name is written in the page.

## Which source led to which choice

| Source, as read on 2026-12-26 | What it says | What it led to |
|---|---|---|
| Nielsen's heuristics (nngroup.com) | visibility of system status; the same words for the same things; error messages in plain language that suggest a solution | one word for a state everywhere; the reason in the device's own row |
| Nielsen, Progressive Disclosure, 2006 (nngroup.com) | "Initially, show users only a few of the most important options" | the ways to add a device and the advanced settings are folded away |
| WAI-ARIA APG, Disclosure | a button with `aria-expanded`, Enter and Space toggle it | **Add a radio** is one |
| WCAG 2.2, 2.5.8 and 2.5.5 | targets of 24 by 24 CSS px (AA), 44 by 44 (AAA) | 44 px on a phone, never under 24 |
| WCAG 2.2, 4.1.3 | a status message is known without the focus | `role=status` on what the page says |
| WebUSB and Web Serial | a chooser needs a click and is the browser's own; each API has its own | one button for each kind of connection, none for a product; since the amendment, one **Connect** |
| ISO 9241-110:2020 | among its principles: suitability for the user's tasks, self-descriptiveness | the row says what a device is for. The full text was not read, so nothing else is claimed from it |

## What the advisors said

Asked with a description of the page; each answered on its own. The brief, the three answers and where they
differ: `docs/consensus/2026-12-26-devices/`.

- **codex** (gpt-6.3-astra): one list and one state component of word, shape and colour; the source of the spectrum
  is a role, not a state; a failed switch keeps the radio before. A row's click must not mean two things.
- **deepseek** (v4.1-flash): group by how a device is reached; send a change as it is made; a reset. A screen, keys
  and files need parts of their own, not descriptors.
- **mimo** (v2.6-flash): name the chooser by its mechanism; show the key's field only when it is needed. Without a
  product's name an owner may not recognise the device.

Agreed: one list, one vocabulary, the reason at the row, five items on the rail. The groups are by reach, because
rows then stay in place as a state changes. The last objection is met by the drivers: the names of what a chooser
finds stand under its button, and come from the drivers.

## Consequences

- A new radio is a record or a driver. Two invented devices prove it (`test/devices.cjs`).
- Proven in Lean 4: `proofs/Waveglass/Gear.lean` (the page's radio is always known, connected and gives a
  spectrum; a refused event changes nothing; an attempt ends) and `proofs/Waveglass/Params.lean` (a value stays in
  its range, on its step, and is left alone when set again; a
  setting that works has all it needs, and none waits for ever). The page's code answers the same cases alike.
- `src/remote.js` still writes its own messages into the page; `src/app.js` tells the store what it reads there.
  It should send the events itself.
- A server takes the gains and switches of its records only; a setting of another kind reaches a radio once its
  server accepts `settings`.
