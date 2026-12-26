---
id: project.devices-are-data
version: 1
kind: rule
title: A device is data; the page has one list, one way to connect and one renderer of settings
description: The owner's order of 2026-12-26. scripts/devices.mjs refuses a product's name in src/index.html and in the page's generic modules; the names are derived from drivers/*.json and from what the drivers register.
statement: Describe a device by its record or its driver (name, kind, transport, abilities, settings), change what the page knows of it only through the events of src/gear/state.js, and draw every surface from the one picture of src/gear/page.js; add no button, pane, rail item or branch for one product.
status: active
class: blocking
depends_on: [project.new-code-tested@1, project.proven-and-measured@1]
tags: [architecture, ui]
---

# Rationale

The owner, 2026-12-26: "ja nechci mit pro kazdy jeden existujici sdr jeden button, muzou byt device
wspecific params, ale to musi byt data driven, infered, derived, genric, dynamic". Each surface kept its
own copy of a device's state, so the list called a radio connected while the top bar said it had stopped.

# Required behaviour

- A new device is a driver (`src/gear/local.js` says its shape) or a source (`src/gear/page.js`).
- Its settings are descriptors (`src/gear/params.js`); a wrong one is refused and named.
- Controls no descriptor can say (a live screen, a card's files) are parts of the pane shown by ability.

# Failure behaviour

The gate names the file and the line. CI's deploy needs the job that runs it, and the hooks run it
before a commit and a push.

# Verification

```sh
node test/devices.test.mjs && node scripts/devices.mjs
node test/devices.cjs
```
