# Decision: what a page of the reference must hold

2026-12-31. From the brief and three reviews that did not see one another: `review-codex.md` (GPT, OpenAI),
`review-deepseek.md` (DeepSeek) and `review-nemotron.md` (Nemotron, NVIDIA). Gemini, the third voice until now, was
asked twice and gave none: its program refuses personal accounts since it moved to another product. What the reviewers
say is a claim; what stands below was read in the code or measured on the site.

## Where all three agree

- **Yes, with a condition.** The gaps are real, and the condition is about the gate, not about the pages.
- **A floor of words is the wrong gate.** It would pass a dumped script and a wrong fact, and it rewards padding.
- **An answer is recorded from the simulated radio by a program and asked again in CI.** Never typed, never frozen.

## What was changed in the proposal

| Proposed | Decided | Why |
|---|---|---|
| A floor of own words for each kind | Every value of a record stands on its page, under its label or in its row, or is left out with a reason (`scripts/told.mjs`) | GPT and DeepSeek, each by themselves. It is what would have caught the three wrong facts |
| A request in curl and in JavaScript | One request, in curl | GPT and DeepSeek: the second says nothing new |
| The script of a band, whole, on the page | Folded, its values as facts and tables beside it, and it does not count as told | DeepSeek: no fact may stand only inside a dump |
| The tool that does the same as an operation | Left out | GPT: only where the two are proven to be the same, and nothing proves it today |
| The bit rate at the first symbol rate | At the lowest, the first and the highest, and called what it is: every bit sent | DeepSeek and GPT |

## Where they part

- **Fewer pages.** Nemotron would put the 38 operations on one page and DeepSeek the tools on those of the operations; GPT
  keeps both and would put the receivers of symbols on one. All stay: the owner's rule is that every entity has a page
  of its own (`project.every-entity-has-a-page`), and each now ends in something to do.
- **Nemotron's gate**, two of four parts present (a picture, an example, a reference, a refusal explained), was not
  taken: it contradicts itself on how many are needed, and it would pass a wrong value.

## What was wrong on the site, and is mended

| Page | It said | The record says |
|---|---|---|
| 6 of 10 bands | the radio opens 8 MHz | 2, 4 or 20 MHz |
| GSM 900, Wi-Fi 2.4 GHz | nothing of their invented stations beyond 4 MHz | one more on the first, two on the second |
| Sim ADS-B, Sim thermometer, Sim door contact | "an unmodulated carrier" | Mode S, and a carrier switched on and off |

The first two were one mistake: the page took the span of the radio's first start for that of every band.

## What a reader found after the gate was green

An independent review read every new text against the program. It found sixteen statements that were wrong or loose, seven
Czech texts, and values the gate let through: two gains swapped, limits the wrong way round, 6.3 MHz on a page that says
96.3. All are corrected. `scripts/told.mjs` now compares whole words and numbers, column by column, and
`test/told.test.mjs` holds each of those cases.

## What this does not do

- It judges the stations, bands, radios, tools, operations and receivers of symbols. The papers have a gate of their own
  (`project.articles-are-papers`), and so has the knowledge base.
- It proves that a value is there and right. Whether a page helps its reader is still read by a person.

## Landing

The board asked for a word before anything is merged into main, and the session that asked had been still for about 44
hours. On 2026-12-31 the owner cleared pull request #184, the full pages of the reference, to be merged into main
and so published once the whole CI is green. It was merged as `3ed80f99`, with every check of its run green.

## The records of the decisions, 2027-01-01

The pages of the decisions first hid what their records said of the owner's private matters. An outside review found that a
title and a comment still told of it. On 2027-01-01 the owner decided three things:

| On | The owner chose | What follows |
|---|---|---|
| The quotations and the details of a private network in the records in `.ai/repo/adrs` | They leave today's version | Each is replaced by a plain sentence that keeps the reason and the decision; the history of git stays as it is. The pages show the records whole, and `scripts/told.mjs` reads the records themselves |
| The quotations of the owner in `docs/consensus` | They are replaced by a factual summary | What was required, what was decided and why stays. The reviews of outside advisers stay as they came, but for a quotation of the owner and a private path in them. `scripts/told.mjs` reads this folder too. The rules of the project got the same form |
| Three finished functions that lie only in local branches: a recording that is whole, every aircraft, private mode | They are taken over in copies | Each comes in a change of its own; the original branches stay untouched |
