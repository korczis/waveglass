---
id: project.layers-stay-apart
version: 1
kind: rule
title: The radio, the web and the bridges between them import only what their layer may
description: server/ is layers with one contract between them (ADR 0005); tests/test_layers.py reads every module's imports and refuses one that reaches up or sideways, or a module no layer names.
statement: Keep each module of server/ to the imports its layer allows, as MAY and NOT of tests/test_layers.py list them - the web, the gateway and discovery import the contract and never the radio, a DSP module, NumPy or SoapySDR; the radio and the drivers never import HTTP, a socket, the web or the gateway - give a new module its place in that table, and put what two layers share into server/contract.py.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [server, architecture, contract, testing]
---

# Rationale

The owner's order of 2026-12-24 separates the radio from the web and the web from the page
(ADR 0005). The separation is worth something only while it holds: a web server that imports the
DSP again needs NumPy and the receiver's library on a machine without a radio, and one convenient
import is enough to bring them back.

# Required behaviour

- `MAY` names what each module of `server/` may import of waveglass and of packages outside
  Python's own library; `NOT` names what a layer may not take from Python's own (HTTP and sockets in the
  radio). Imports inside functions count.
- A module that `MAY` does not name is refused, so a new one says where it belongs.
- The web role starts without site-packages: `tests/test_gateway.py` runs it that way.

# Failure behaviour

The unit suite fails and names the import (`web imports numpy`). CI's deploy needs the job that
runs it.

# Verification

```sh
python3 -m unittest discover -s tests -p 'test_layers.py'
```
