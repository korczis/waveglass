---
id: project.no-new-python
version: 1
kind: rule
title: No new Python; what there is moves to Rust, Rhai or WASM and never comes back
description: The owner's order of 2026-12-25. scripts/python.mjs refuses a Python file that scripts/python-baseline.json does not list, an entry whose file is gone, and a change that leaves more lines of Python than it found.
statement: Write new code in Rust, a rule or a record in Rhai, and what runs in the browser as WASM or JavaScript, each with its tests and, where speed matters, a benchmark; add no Python file and no line to an old one that another does not lose, never add an entry to scripts/python-baseline.json, and remove a file's entry in the change that ports it.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [architecture, rust, testing]
---

# Rationale

The owner, 2026-12-25: "nenavidim python, chci vsude kde to je mozne rhai/rust/wasm + full test bench
lean coverage, enforced, always". And on 2026-12-26: "zapamatuj si za python je BANNED, vse portuj postupne do rust + rhai, enforce
it forever". The receiver and the device decoders are Rust already, one module for
the server and the page. A server in Python keeps a second language, a second set of dependencies and
glue between them.

# Required behaviour

- A new module of the server is Rust. Python that already exists may be corrected until it is ported,
  and a change never leaves more lines of it than it found: what needs more is ported instead.
- A file is Python by its name (`.py`) or by its first line (`#!… python`).
- The file's entry leaves the list in the change that ports the file.

# Failure behaviour

The gate names the file. CI's deploy needs the job that runs it, and the hooks run it before a commit
and a push.

# Verification

```sh
node scripts/python.mjs
node test/surface-gates.test.mjs
```
