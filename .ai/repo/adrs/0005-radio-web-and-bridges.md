---
schema: adr/v1
id: adr-0005
kind: adr
title: The radio, the web and the bridges between them are separate layers
status: accepted
date: 2026-12-25
tags:
  - server
  - drivers
  - discovery
provenance:
  origin: authored
---

# ADR 0005: the radio, the web and the bridges between them are separate layers

- Inputs: the requirements of 2026-12-24 and 2026-12-25: the client, the server, the radio, the web and the interface are
  kept apart; radios behind bridges are found by UDP broadcast; HackRF first, RTL-SDR and others later, so the whole is
  modular and takes plug-ins.

## Context

`server/waveglass.py` held the device, the worker, the tuning's checks, the HTTP routes and the
page in one module and one process. The page could be served only where the radio is, one server
knew one radio, and the HackRF's rates, gains and range were constants in the code.

## Decision

- **Layers with one contract.** `server/contract.py` says what a radio offers a web server
  (`RadioPort`), how it refuses, and checks every record from outside. `radio.py` keeps it and knows
  no HTTP; `web.py` serves anything that keeps it and knows no radio; `gateway.py` keeps it for a
  radio behind another server's HTTP API. `tests/test_layers.py` reads the imports and refuses a
  layer that reaches further.
- **Three roles of one program.** `--role all` (the default, as before), `bridge` (the radio and the
  API) and `web` (the page and the gateway). The API is the same in each, so a client needs to know
  nothing: `?bridge=<id>` names a radio where there are several.
- **Discovery is opt-in, and a beacon is not believed.** A bridge broadcasts a small JSON datagram
  over UDP. The listener bounds its size, its schema, its table and its age, and takes the
  bridge's address from the datagram, never from the beacon. A UDP source can be forged, so before a
  bridge is listed the gateway asks that address who it is, and the answer must carry the beacon's id. A
  forged source can therefore cause a GET of one fixed path, bounded in time, number and rate, and
  nothing more. An id stays with the address that announced it first.
- **A beacon leaves from an address its bridge answers on** (added 2026-12-25). It used to leave from the
  network's address even when the radio listened on `127.0.0.1`, so the gateway asked where nobody
  answered and the list stayed empty; and Linux gives no broadcast back to its own machine. Each
  address a bridge listens on now has its own beacon, and the machine itself is told by multicast on
  the loopback. Unicast to the loopback was rejected: only one of several web servers would get it.
- **A heard bridge is trusted less than a configured one.** The proof shows that a bridge of that id
  runs there, not whose it is: nothing here authenticates a LAN. A viewer's token goes only to a
  bridge of the configuration, a heard bridge that needs one refuses to tune until it is named in
  `--bridges`, and the default is a configured bridge whenever there is one, answering or not.
- **A radio is a record.** `drivers/<id>.json`, named after SoapySDR's driver key and checked against
  `server/driver.schema.json`, holds what was a constant. Gains and switches are generic in the
  API (`gains`, `switches`); the HackRF's `lna`, `vga` and `amp` stay valid.

## Alternatives rejected

- **mDNS / DNS-SD:** a dependency or a daemon on both sides, for a list of a few radios on one
  network. The beacon is one datagram and one schema.
- **SoapyRemote** (raw IQ over the network): 16 MB/s at 8 MS/s, and the DSP would move to the web
  server. A bridge sends frames, audio or one channel: under 2 MB/s for each listener.
- **A browser that talks to each bridge itself:** cross-origin rules on every bridge, a certificate on each for the
  AudioWorklet, and no discovery, since a page cannot hear UDP.

## Consequences

- The web server needs neither NumPy nor SoapySDR nor the receiver's library.
- Whoever is on the network can still announce a radio of their own, show its spectrum under any
  name, or crowd the table so that a real bridge is not heard. `--bridges` is the answer to both.
- A driver the repository has no record for is refused at start, where it was tried with the HackRF's
  limits before.
- The RTL-SDR's record was unproven until one was connected, on 2026-12-25: it received broadcast FM
  with stereo and RDS from the record as it was written, with no change to the code.

## Since

- Superseded on 2026-12-26: the layers are Rust. The contract is `native/rhai/contract.rs`, the radio
  `native/radio`, the web `native/server/web.rs`, the gateway `native/server/gateway.rs`, the beacons
  `native/server/discovery.rs`; `native/server/tests/layers.rs` refuses a layer that reaches further.
- The roles are commands: `waveglass serve`, `waveglass bridge` and `waveglass web` (ADR 0012).
- A page may also reach a radio by its address, without a web server between (ADR 0008).
- A server may keep several radios, and a driver of one's own is a Rhai script in a folder of the server, beside the
  shipped records (ADR 0015).
