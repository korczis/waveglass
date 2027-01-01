---
id: project.no-thin-page
version: 1
kind: rule
title: A page of the reference says everything its record holds, and says it right
description: The owner's order of 2026-12-31. scripts/told.mjs reads the built site and refuses a station, band, radio, tool, operation, receiver of symbols, example, module or decision whose page lacks a value of its record or shows another, and a stage, protocol or feature whose page lacks the test, benchmark or proof of a module it rests on; scripts/answers.mjs keeps the answers the pages print true to the program.
statement: Print on the page of each station, band, radio or device, MCP tool, API operation, receiver of symbols, example, module of the program and recorded decision every value of its record under its own label or in its own row, in both languages, or leave it out in scripts/told.mjs with a reason; print on the page of each DSP stage, protocol and feature the modules it rests on with their test, benchmark and theorems, as proofs/registry.json has them, and nothing where the repository names none; give every argument, parameter and field a reader can set a description in its source; record the answers a page shows with scripts/answers.mjs from the simulated radio, never by hand; and give a new kind of entity its contract in scripts/told.mjs in the change that adds it, or name the gate that judges it instead. Compare the page of a module and of a decision both ways, in Czech with what the catalogue gives; show a decision's record whole, what changed since it was made first and with a link to the later decision that changed it; say on the page of a module what it still owes. Write into no record of a decision or a consultation and into no rule of the project an owner's quotation, a session's id, how the owner chose, or anything of the owner's home: the reason in one plain sentence instead.
status: active
class: blocking
depends_on: [project.every-entity-has-a-page@1, project.new-code-tested@1]
tags: [information-architecture, derived, documentation, quality]
---

# Rationale

On 2026-12-31 the owner found many pages very weak and almost empty, and required that the pages show all the program can do
and what it could be used for, that this is documented, and that a rule holds it. Measured the same day on production: the median page of a station or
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
- **A module and a decision are records too.** What a module's record holds is read from its code, its tests, its
  benchmark, its proofs and the workflow (`scripts/modules.mjs`): every name it gives with the words over it, every module
  it uses and is used by, each case, bound and theorem, and its opening words whole. The words of the code, a test and a
  theorem are quoted in English on both pages.
- **Both ways.** On these two a rule asks for the headings, the first sentence, each fact, count, row, section and link,
  the order of a decision's sections, the words beside a table, beside the facts and outside the sections, the link to
  the record as data, and the title and the descriptions in the head. What no rule asks for is refused: an invented row,
  a second sentence in a decision, "accepted" over a proposal, a lost sign or decimal point, × where + stood, a link to
  another page. Tables are judged by the one mechanism of all kinds (`exact`). On a Czech page what `i18n/cs.json`
  translates is asked for in Czech, and English in its place is refused. `test/told.test.mjs` spoils a built page in each
  of these ways, and in no others: what it does not try is not known to be refused.
- **What stays unjudged on them**, and is read by a person: the drawing of a figure, its buttons and its caption (of its
  words only the number of arrows is compared); the names of the groups under "Connected to"; the order of facts, rows
  and of a module's sections; punctuation, and the signs that `sense` does not keep; the card picture, the structured
  data and the search index, beyond the tripwire below; whether a true sentence of a comment, a record or
  `docs/guides/decisions.json` is right, and whether the Czech means the same.
- **A decision stands on its page whole.** Every section of the record is there, and what stands before the first one
  under "Where it comes from". Sections called "Since" or "Amendment" come first, and the facts say that something changed. Where
  nothing of what was decided changed and more only came to it, the section is called "Added since", and so do the facts.
- **What a later decision changed says so.** "Changed by" is read from the record: the later decisions that its "Since"
  and its amendments name, and those it calls itself amended, superseded or replaced by. A later record that says it
  amends, corrects, replaces or supersedes an earlier one is refused by the build while that one does not name it. A
  change that no record puts into one of these words is found only by who reads both.
- **What is owed is called owed.** A module of `scripts/proven-baseline.json` is older than the rule that it has a
  benchmark and a proof: its page says so, and names a benchmark that uses it all the same.
- **Count what is there, not what is documented.** A proof counts by its theorems, with or without words over them; a
  registered proof in which none is found stops the build. A test runs a module when it takes it in or starts it, not when
  it names it. A feature belongs to a module only when the feature's own record names it (`- module:` under `## Evidence`) or
  the matrix has that very file as evidence.
- **What is private is in no record.** The owner decided on 2027-01-01 that quotations, session ids and the details of a
  home leave today's version of the decisions; the history of git stays. So the pages show the records whole, and nothing
  is hidden on a page that stands in the file beside it. `PRIVATE` in `scripts/told.mjs` is a **tripwire, not a proof**: it
  looks for known words, with and without accents, in the files of `.ai/repo/adrs`, `docs/consensus` and `.ai/repo/rules/project`, in every page with its title, head and
  attributes, in `api/`, `search.json`, `llms.txt` and `server/entities.json`. It does not know what words mean, so its
  silence proves nothing, and who adds a record reads it: of seven sentences a reviewer wrote to try it, three passed. A rule that is asked only on some kinds of page says which
  (`in`, `not`). A rule says
  that the owner ordered or required it, and when. What was consulted before a decision says what was required, what was decided and why, in plain words; the
  review of an outside adviser is kept as it came, but for a quotation of the owner, a session or a private path in it. Who decided is no secret: a record says that the owner decided, chose or has still to approve something. How the
  owner was asked, and in which words the answer came, is what stays out. A new pattern is added with its case in the test, never waved through.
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
- **An answer from a file is that file.** What the program answers from `server/entities.json`, which it carries, is
  compared with the file as it is now, so a record that grows cannot leave an old answer on a page.
- **Answers are recorded.** `scripts/answers.mjs` starts the program with the simulated radio and a state of its own and
  asks each operation and tool once. An operation whose answer cannot be shown says why in `ASK`. A word of the computer
  it ran on (its name, a folder) is refused before anything is written.
- **Whole words, and where they belong.** A number inside another (6.3 in 96.3) and a cell in the wrong column are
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
