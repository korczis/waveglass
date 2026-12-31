---
id: project.no-thin-page
version: 1
kind: rule
title: A page of the reference says everything its record holds, and says it right
description: The owner's order of 2026-12-31. scripts/told.mjs reads the built site and refuses a station, band, radio, tool, operation, receiver of symbols or example whose page lacks a value of its record or shows another, and a stage, protocol or feature whose page lacks the test, benchmark or proof of a module it rests on; scripts/answers.mjs keeps the answers the pages print true to the program.
statement: Print on the page of each station, band, radio or device, MCP tool, API operation, receiver of symbols and example every value of its record under its own label or in its own row, in both languages, or leave it out in scripts/told.mjs with a reason; print on the page of each DSP stage, protocol and feature the modules it rests on with their test, benchmark and theorems, as proofs/registry.json has them, and nothing where the repository names none; give every argument, parameter and field a reader can set a description in its source; record the answers a page shows with scripts/answers.mjs from the simulated radio, never by hand; and give a new kind of entity its contract in scripts/told.mjs in the change that adds it, or name the gate that judges it instead.
status: active
class: blocking
depends_on: [project.every-entity-has-a-page@1, project.new-code-tested@1]
tags: [information-architecture, derived, documentation, quality]
---

# Rationale

The owner, 2026-12-31, verbatim: "spousta stanek jsou velmi lame, temer prazdne, ne veskera funkcionalita je vyuzita,
potencial taktez, neni dokumentovano, not .ai quality". Measured the same day on production: the median page of a station or
a band had 28 words of its own, that of an operation 56, one had 10. The data had the rest: up to 124 channels of a band,
the parameters of 23 operations, the descriptions of the tools' arguments. Three facts were wrong as well, and every gate
was green, because each asked whether the page is there and none what it says.

Three reviewers of different makers refused a floor of words as the gate
(`docs/consensus/2026-12-31-no-thin-page/decision.md`): it passes a page that is long and wrong.

# Required behaviour

- **Told or left out.** `TOLD` in `scripts/told.mjs` names each field of a record and what the page must hold for it. A
  field it does not know is refused, so a new one is decided about when it is added.
- **Never only in a dump.** Code blocks are taken out before the page is read: a value that stands only in a script or
  in an answer is not told.
- **An example is shown to be copied.** Its page holds the whole source and each command as a block of code, and the gate
  compares them letter by letter. What it shows is its own first comment, what tests it is found by its path
  (`scripts/examples.mjs`); an example without a comment, a way to start it or a test stops the build.
- **What tests and proves the code is stated, never inferred.** `scripts/held.mjs` says which modules of
  `proofs/registry.json` are an entity's own: a feature names them (`- module:` under `## Evidence`), a protocol's follow
  from what its record uses, a stage's stand in that file. A file that an article links, or a test file that covers
  several modules, is no ground: until 2026-12-31 the page of the NCO showed a theorem about the width of a filter. The labs
  of an article are models beside the receiver and stand in a table of their own. Each row says what its test and its
  theorem are about in the words of their files, and a file's limits stand beside its theorems.
- **Compared both ways.** What a page says of tests, proofs and an example's values is compared with the record row by
  row and link by link. A row, a theorem or a table the record does not give is refused, not only one that is missing.
  Every table of a judged page is asked for by its record or named in `UNREAD` with a reason, and stands there once: the
  last of two with one id was the one that was read. On a Czech page the English words of a compared table pass only where
  nothing translates them, and every link to the repository names the revision the site was built from.
- **Answers are recorded.** `scripts/answers.mjs` starts the program with the simulated radio and a state of its own and
  asks each operation and tool once. An operation whose answer cannot be shown says why in `ASK`. A word of the computer
  it ran on (its name, a folder) is refused before anything is written.
- **Compared whole, and where it belongs.** A number inside another (6.3 in 96.3) and a cell in the wrong column are
  refused. A rule names the value it expects; one that asks only for some text passed two operations that named the wrong
  key (found by a reader, 2026-12-31).
- **What the address and the keys do** is told in `server/address.json` and read from `src/app.js` by
  `scripts/ways.mjs`; `test/told.test.mjs` refuses a parameter the page reads and nobody describes.
- **Prose, pictures and the Czech words are read by a person.** The gate judges labelled values, rows and links. A claim
  about tests or proofs written as a sentence beside them is not judged, and neither is a table in `UNREAD`: the same change had a width, a
  sound and a data format wrong in its sentences, all green. A second reader compares each new sentence with the code.
- **Pictures are drawn from the data the page prints** (`scripts/drawings.mjs`), with their words beside them as text.

# Failure behaviour

`node scripts/told.mjs` exits 1 and names the page, the field, what stands there and what should. `node
scripts/answers.mjs --check` exits 1 when an answer has another status, or a field that is gone, new or of another type;
values may differ, since a level and a time do.

# Verification

```sh
node scripts/build.mjs
node scripts/told.mjs
node test/told.test.mjs
node scripts/answers.mjs --check      # needs scripts/native.sh
```
