---
schema: context/v1
id: ai.repo.adrs
kind: context
title: Architecture decisions
description: Accepted, durable decisions about how this repository is built.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
---

# Architecture decisions

Accepted, durable decisions about how this repository is built, one file each, with the
context, the decision, the alternatives rejected and the consequences. No decision is
written by a program or promoted here automatically, only the list below is derived from them: a decision recorded while working
(`majordomus decision add`) stays in the checkout's local state until a person judges it
durable enough to write down here.

The list is written by `node scripts/figures.mjs`:

<!-- adrs:begin -->

| Decision | Status |
| --- | --- |
| [0001](0001-name-and-scope.md) The name waveglass, and what v1 is | accepted |
| [0002](0002-dsp-in-algoglyph.md) The receiver's DSP lives in algoglyph and runs in the browser | accepted |
| [0003](0003-webusb-radio.md) The page drives a HackRF over WebUSB | accepted |
| [0004](0004-zola-and-two-languages.md) The site is rendered by Zola, in English and Czech | accepted |
| [0005](0005-radio-web-and-bridges.md) The radio, the web and the bridges between them are separate layers | accepted |
| [0006](0006-bands-in-rhai.md) A band is a Rhai script, and its view is composed of shared panels | accepted |
| [0007](0007-radio-behind-nat.md) A radio behind NAT meets the public page at a rendezvous and talks to it directly | accepted |
| [0008](0008-one-selector-one-board.md) One selector for every radio, one blackboard for the page's state, and a direct way to a radio at an address | accepted |
| [0009](0009-device-protocols-are-records.md) A device protocol is a record in Rhai, composed of levels, read by one decoder; the first block of a flow | accepted |
| [0010](0010-devices-heard-in-one-rust.md) The devices heard are one Rust module for the server and the page, and a device's own number never leaves it | accepted |
| [0011](0011-aircraft-are-devices.md) Aircraft are devices of one more kind of keying, read by algoglyph and kept in the same table | accepted |
| [0012](0012-the-server-in-rust.md) The server moves to one Rust program, a part at a time, and the MCP server is the first | accepted |
| [0013](0013-the-rendezvous-at-home-behind-a-gate.md) The rendezvous runs beside the radio, and a small public gate is its door | accepted |
| [0014](0014-a-relay-where-no-direct-way-exists.md) Where two networks find no direct way, the radio waits at a TURN relay | accepted |
| [0015](0015-one-server-many-radios.md) One server runs many radios, each a process of its own, and remembers them | proposed |
| [0016](0016-the-radio-is-bidirectional.md) The radio is bidirectional; a transmission is agreed to one at a time, bounded and always ended | accepted |
| [0017](0017-the-radio-in-rust.md) A radio is a process of the one Rust program, and SoapySDR is loaded when it is needed | accepted |
| [0018](0018-a-guest-has-a-key-of-its-own.md) A guest has a key of its own, which can be limited and revoked | accepted |
| [0019](0019-a-device-in-a-page-is-shared-through-a-room.md) A device in one page is shown in another through a sealed room at the gate | accepted |
| [0020](0020-a-reading-is-weighed-and-its-source-is-kept.md) A reading is weighed by its proof, what stays open is said, and every decoder of others has a kept fate | accepted |
| [0021](0021-devices-are-data.md) Devices are data; one store, one list, and settings drawn from descriptors | accepted |
| [0022](0022-a-recorded-experiment-comes-first.md) The next big step is a recorded experiment, from the samples to the decoded value and back | accepted |
| [0024](0024-the-decoder-is-one-file-a-part.md) The protocol decoder is one file for each coding, check and step | accepted |
| [0025](0025-knowledge-is-a-tree-of-records.md) What is known of modulations and signals is a tree of small cited records, completed by laws | accepted |
| [0026](0026-receivers-are-profiles.md) What a radio receives is a profile, data that is installed while it runs | accepted |
| [0028](0028-a-radio-has-a-job.md) A radio has a job, so several radios work at once | accepted |
| [0029](0029-a-frequency-leads-to-a-module.md) A frequency leads to a module, and the module brings the rest | accepted |
| [0030](0030-protocols-are-read-while-it-runs.md) A device protocol and its panel are folders the server reads when a radio starts | accepted |
| [0031](0031-a-receiver-follows-its-carrier.md) A receiver of speech follows its carrier, and says what it hears | accepted |
| [0032](0032-a-pane-belongs-to-an-output.md) A demodulator says what it gives, and the menu and the panes follow from it | proposed |
| [0033](0033-one-correction-for-the-crystal.md) A radio's crystal has one correction, ours, applied where the hardware is tuned | accepted |
| [0034](0034-listening-can-need-a-key.md) Listening can need a key, and the server then contacts nobody it was not told to | accepted |
| [0035](0035-a-recording-is-whole-or-says-where-not.md) A recording is whole, or says where it is not | proposed |
| [0036](0036-a-recording-is-read-in-pieces.md) A recording is read in pieces, twice from its beginning to its end | proposed |

<!-- adrs:end -->
