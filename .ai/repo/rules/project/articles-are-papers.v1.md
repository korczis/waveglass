---
id: project.articles-are-papers
version: 1
kind: rule
title: An article of the site is a paper, with labs the reader drives
description: The owner's order of 2026-12-26, with the papers of families of 2026-12-31. test/papers.test.mjs refuses an article of docs/guides/, docs/papers/, docs/stages/, docs/modes/ or docs/protocols/ without an abstract, equations, cited works, labs with tasks, its limits and a conclusion; test/families.test.mjs refuses a member treated twice or without a section of its own, and two articles that are copies; the list of those still to be written only shrinks.
statement: Write each article of docs/guides/, docs/papers/, docs/stages/, docs/modes/ and docs/protocols/ as a paper - an Abstract first, numbered equations, works cited from docs/guides/references.json, at least two labs of src/labs/ beside what they explain, Limits, a Conclusion and the References - in both languages; give each lab tasks it judges itself, each with an answer that solves it; hold every number of waveglass to the code and every claim of a lab to its equation by a test; treat each mode and each protocol in exactly one paper, its own or that of a family in docs/papers/ which names its members in its front matter and gives each a section of its own; let no paper repeat another past the limits of scripts/copies.mjs; remove an article from scripts/papers-baseline.json in the change that makes it a paper or treats it in one, and never add one.
status: active
class: blocking
depends_on: [project.every-entity-has-a-page@1, project.new-code-tested@1, project.proven-and-measured@1]
tags: [guide, documentation, labs, quality]
---

# Rationale

On 2026-12-26 the owner required that every article is developed to the extent of an academic paper, with labs and
interactive demonstrations. The same day the owner decided which articles are meant: the guides, and the pages of
the DSP stages, the modes and the protocols, in Czech and English, one part after another, the guide to the principle first
as the model for the rest.

On 2026-12-31 there were 58 left: 42 protocols, 15 modes of symbols and one stage. Fifteen modes share one receiver and 42
devices one decoder, and three reviewers of different makers warned that 58 papers would mostly repeat each other. That
day the owner decided on papers of families: about ten full papers for groups, each device and mode with a page of
its own that analyses its own signal and has an exercise of its own, and a check against copies
(`docs/consensus/2026-12-31-family-papers/decision.md`).

# Required behaviour

- `scripts/papers.mjs` says what a paper has (`PAPER`) and what an article lacks (`lacks`). Sections, equations,
  citations and labs are those of its built page (`shown`): what the page drops or draws as a formula is none of them.
- An article meets two lengths. Its Markdown has at least 2,500 words, the owner's number of 2026-12-26, counted as it was
  from the start, with formulas, code and list of works. Beside it a second was added on 2027-01-01, and the first was not
  replaced: at least 2,200 words read on the page, without formulas, code and the list of works. All 38 papers were
  measured that way; the shortest has 2,237.
- The gate finds a thin article, not a forged one.
- An equation is `$$ … $$` with `<a id="eq-<id>"></a>` under it. Its number is counted, and a link to it must carry that number.
- A work is cited by the label its entry gives; `node scripts/figures.mjs` writes the list under `## References`. Each entry was found by its DOI; none is written from memory.
- An article keeps its reader on this site, who need not be a developer nor have an account at GitHub (required by
  the owner on 2026-12-26). `(file:<path>)` leads to the page about that file, its module, its decision or its record; a file no page is
  about cannot be linked. A link to github.com is refused in the Markdown and in the page that is built; a module's
  and a decision's own page carries one, at its foot.
- A lab is one file, `src/labs/<id>.js`: its controls, what it measures, its model, its drawing and its tasks. An
  article places it with `<!-- lab:<id> -->`; its settings stand in the address under its own name.
- A figure somebody measured (how many presses of a hundred are read) says how it was measured, and the code it was
  measured on stands in `scripts/markdown-map.json` over the article, or a test measures it again on the receiver
  (`test/symbols.test.mjs`, `test/turns.test.mjs`, `test/tables.test.mjs`). The decoder learnt to join splinters of noise on
  2026-12-28, and until the next day the papers of three remotes still gave the figures of the one before, up to two decibels off.
- A lab that follows the receiver's steps follows them as they are now: it changes with them, its tasks too.
- A figure of the receiver comes from the receiver: from its source, computed again in the test, or from a run of it. A test
  that holds an article to a lab, and the lab to itself, holds nothing: until 2027-01-01 the limit of 8-PSK was given as
  15.9 dB, by a lab that integrated over the circle where the receiver takes 64 turns of the table, and it is 16.0.
- What the receiver says once is not what it says for good. A lock is given with the share of the run in which it was said.
- A test that seeks the best match, over lags, turns or inversions, asserts which one it found, and the article says it. Until
  2027-01-01 a paper called 6,000 bits of MSK right, and each of them had been read inverted: the search allowed that and no one was told.
- A share that would be rounded to nothing is given as a count. Four errors in 94,885 are not none.
- The judge of a lab's task takes every answer that fits the question. What it holds still, the question says, and a value it asks for is a mark of its slider.
- A formula that is a bound is called one, with where it is exact. A lab that decides is held to a decision written apart from it.
- A lab is the page's own computation. Where it stands for the receiver, the article says so in its Limits.

# Papers of families

Modes or protocols that share their mathematics may share a paper, `docs/papers/<id>.md` (`scripts/families.mjs`):

- Its front matter gives a title, a description and `members: mode:bpsk, mode:qpsk`, two or more. It meets all that a
  paper meets, nothing less.
- Each member has a section headed by its own name (`## BPSK`, or `## BPSK: one bit in a sign`) that links its page (a link the page shows, not its text in code) and has
  at least 200 words of its own. It says what is true of this member and not of the others.
- A member's page leads to the paper and to its section there, and the paper to each member (derived, never typed).
- A member in two papers, one with a paper of its own as well, one that does not exist and one without a section stop
  the build.
- A member's page still shows its own signal and an exercise. For the modes of symbols both are derived from the profile
  (`scripts/sequence.mjs`, one lab for all, `src/labs/sequence.js`), and `test/symbols.test.mjs` holds them to the station and
  the receiver.

# No copies

`scripts/copies.mjs` compares every pair of articles, and every pair of sections of 100 words or more, by their sequences of
eight words. Works cited, equations, code, headings and the names of what is linked are left out first, and every number is
the same number, so that a passage with another device's figures in it is still a copy. The longest passage is also sought between any two sections of
one article, however short.

| Compared | Highest measured, 2026-12-31 | Refused |
|---|---|---|
| Two articles, share of the shorter | 2.0 % (HT12E and HT6P20) | above 5 % |
| Two sections, share of the shorter | 17.7 % (EV1527 and HT12E) | above 25 % |
| The longest common passage | 48 words (EV1527 and HT12E) | from 60 words on |

- `test/families.test.mjs` measures again and refuses this table when the highest pair has changed: whoever writes an
  article that comes nearer looks at the pair and then corrects the figure here. The limits move only with a reason.
- It reads the English. The Czech is its translation, message by message (`i18n/cs.json`).
- It compares words. Two papers that say the same in other words pass, and only a reader sees that.

# What it judges

The guides, the papers of families, and an article for each DSP stage (`docs/stages/<id>.md`), mode (`docs/modes/<id>.md`) and device protocol
(`docs/protocols/<id>.md`), each under the entity's own name (`CARRIERS` of `scripts/guides.mjs`). A new entity of these
kinds comes with its article, or joins a family. The page of a paper is judged here and not by `project.no-thin-page`.

Those still without one stand in `scripts/papers-baseline.json`, listed by folder. The trunk's list is what it is held to:

- A folder the trunk already judges only gets shorter. A path added to it is refused.
- A folder the trunk does not judge yet comes with everything it lacks, once.
- A folder never leaves the list, also when it is empty. Otherwise it could come back in the next change with a longer one.
- Without a trunk to compare with, the test fails.

# Failure behaviour

`node --test test/papers.test.mjs` names the article and what it lacks, `node scripts/copies.mjs` the pairs that come closest; the build refuses a wrong number, an unknown work
or lab, and mathematics that cannot be read. Both run in the CI job the deploy needs.
