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
hours. The owner was asked on 2026-12-31 (session 17e7dcdc): "Můžu PR #184 (plné stránky reference na webu waveglass)
sloučit do main a tím nasadit na veřejný web, jakmile bude celé CI zelené?" The answer: "Sloučit po zeleném CI".
It was merged as `3ed80f99`, with every check of its run green.
