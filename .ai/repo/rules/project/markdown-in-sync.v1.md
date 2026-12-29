---
id: project.markdown-in-sync
version: 1
kind: rule
title: The documents say what there is: derived where data can say it, and read again when their source changes
description: The owner's order of 2026-12-29. scripts/markdown.mjs refuses a command, setting, route, tool, script or suite that is told nowhere, one that is told and gone, and a changed source whose document nobody touched; scripts/figures.mjs refuses a derived table that is stale.
statement: Bring every document a change touches along in the same change; derive a list or a number from its source instead of typing it; when a source of scripts/markdown-map.json changes, read the document it names and mend it, or say in the commit message why it still holds.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [documentation, ci]
---

# Rationale

The owner, 2026-12-29: "nezapomen updatovat prubezne veskere markdowns v repo, at je to in sync, to by by melo byt
enforced" (keep every Markdown file of the repository updated with each change, in sync, and it should be enforced).
Until then the gate asked only whether a thing a document names exists. That day three tools of agents and thirteen
options were told nowhere, and the receivers of a single sideband were missing from the table of blocks the change that
brought them should have filled.

# Required behaviour

- What data can say is derived: `docs/reference.md`, the regions of `README.md`, the indexes of the decisions and of
  these rules. `node scripts/figures.mjs` writes them. To change a text there, change it in its source. When two
  branches both changed one, take either side and run the command.
- A new command, option, variable, route, tool, radio, receiver, script or suite says in its source what it is. A route,
  a tool and a radio also stand in `README.md`; a variable that is no option stands in `docs/reference.md`. A script and a
  suite say it in the comment the file begins with; the comment of a function in it does not count.
- What is written into a committed or published file is made from the files git tracks or has staged, read through
  `scripts/listed.mjs`: the repository is public, and a private record in a checkout must not reach it. What is left out
  is named on stderr.
- What is taken out leaves every document that instructs. A decision and a consensus record tell history and keep it.
- `scripts/markdown-map.json` names the few sources whose words a person wrote elsewhere, with those documents. A commit
  that changes such a source and needs no text says so, in three words or more:

  ```text
  Markdown: far-radio: only the log line changed
  ```

  It answers for the changes up to that commit; a later one is asked again, unless it changed a comment alone. A
  change made while merging is answered in the merge's own message.
- A rule of the map that a change takes out or makes narrower still asks about that change.
- A default stands in one place, the source. The table of `README.md` and the help of a variable are held to it.
- An entry of the map that is mostly waved through is taken out or made narrower (`lines`).

# Failure behaviour

The gate names the file, what is missing or gone, or the source with its document. CI's deploy needs the job that runs
it, `majordomus finish` asks it, and the hooks run it: before a push it refuses, before a commit it only reminds of a
document, since the message is not written yet. They judge a checkout of what is staged or pushed, so a table
rewritten and not staged is refused here too. In CI a base that cannot be read refuses; a run by hand says that no
commit was compared.

What it does not see: whether a sentence is still true. It asks for the reading, and the reviewer judges it.

# Verification

```sh
node scripts/markdown.mjs
node scripts/figures.mjs --check
node test/surface-gates.test.mjs
```
