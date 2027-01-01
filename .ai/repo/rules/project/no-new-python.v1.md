---
id: project.no-new-python
version: 1
kind: rule
title: No Python: the last file was ported on 2026-12-26 and none comes back
description: The owner's order of 2026-12-25. scripts/python.mjs refuses any Python file; scripts/python-baseline.json is empty and an entry in it is refused.
statement: Write code in Rust, a rule or a record in Rhai, and what runs in the browser as WASM or JavaScript, each with its tests and, where speed matters, a benchmark; add no Python file, start no Python program from CI, a test or a service, and never add an entry to scripts/python-baseline.json.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [architecture, rust, testing]
---

# Rationale

On 2026-12-25 the owner required Rhai, Rust or WASM instead of Python everywhere it is possible, with a full test bench and
coverage by Lean proofs, always and enforced. On 2026-12-26 the owner banned Python for good: everything is ported step by
step to Rust and Rhai, and a gate holds that forever. The receiver, the decoders, the radio and the server are one Rust
program. A tool in Python would bring back a second language, a second set of dependencies and glue between them.

# Required behaviour

- Every module of the server, its tools and their tests are Rust.
- A file is Python by its name (`.py`) or by its first line (`#!… python`).
- The list is empty; it only ever shrank, so nothing can enter it.

# Failure behaviour

The gate names the file. CI's deploy needs the job that runs it, and the hooks run it before a commit
and a push.

# Verification

```sh
node scripts/python.mjs
node test/surface-gates.test.mjs
```
