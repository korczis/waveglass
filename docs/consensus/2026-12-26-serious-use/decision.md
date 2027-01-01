# Decision: waveglass for people who have a real problem

2026-12-27. From the brief, three separate reviews (incident commander, claims auditor, editor), the session that
writes the articles, a local model whose answer is kept as a warning, and the owner's decisions (`owner.md`).

## Where all three reviews agree

- **It is an observation aid.** It is no sweep, and no recorder of evidence.
- **"Nothing seen" is never "nothing there".** Limits stand before the procedure, on every page.
- **Most ransomware and extortion has no radio part.** The first screen says so and sends that reader to incident
  response.
- **Refused in print:** "is my room clean", locating or naming a sender, false base stations, Wi-Fi and Bluetooth
  attacks, other people's traffic, evidence for a court.

## The use cases

Six, each at `/use-cases/<id>/` in both languages: `unknown-transmitter`, `change-on-site`, `fixed-code-remotes`,
`lost-radio-service`, `own-voice-in-clear`, `keep-last-seconds`. The refusals stand at `/use-cases/#refused`.
The first ones out are `unknown-transmitter` and `fixed-code-remotes`: both can be tried on simulated signals today,
and neither rests on a gap below.

## The form

- Kind `usecase`, record in `docs/use-cases/use-cases.json`, article beside it, on the form of feature/guides-are-papers.
- The facts come first: what is seen, what cannot be shown, when to stop and whom to call, the steps, the law. The
  article with its method and evidence comes below.
- **Measures (settled between two reviews):** the editor keeps five equations and two labs, the articles' session
  finds them wrong for this reader. The page is one, its readers are two: the facts block has a gate of its own and no
  formula; the article below keeps the articles' measures, because the chance to miss a burst is what the reader
  has to know, and it is computed. No second measure is added to the rule.
- Each claim names a stable feature and a test. The gate refuses empty limits, words of certainty in both languages,
  a frequency outside the driver's record, and a number typed by hand.
- A gate cannot tell sound advice from bad. Until a practitioner has read a page, the page says so.
- No statute is cited before it stands in `knowledge/sources/`.

## The landing

The editor's text, in both languages (`review-editor.md`, 3). The main button leads to the choice of a situation,
the simulated signals stand beside it. The link to a real radio of the owner stays on the page for now, by the
owner's later decision (`owner.md`), below those two, and says what it is: a real receiver at one place, shared by
everybody who opens it, where a direct connection shows each side the other's public address. No use case rests on it.

## What the product lacks, in the order the owner set

| | Gap | Owner |
|---|---|---|
| 1 | **Private operation:** the token guards tuning only; whoever reaches the server sees and hears. Listening with a key, no third party contacted unless chosen, who is connected in sight. A mode one turns on: that radio keeps answering through the rendezvous | waveglass |
| 2 | **A memory between visits**, with antenna, gain and place, and a comparison that refuses unlike settings (begun in feature/server-memory) | waveglass |
| 3 | **A recording that can be handed over:** SHA-256, operator, settings, state of the clock, one button | waveglass, the record's form with majordomus |
| 4 | **"In use less than X % of the time" claims too much:** a hit needs 10 dB over the floor and a place among 16 peaks, and looks are no independent trials. State the threshold and the time sampled beside it, or drop the number | waveglass, detection over every sample in algoglyph |
| 5 | **An unknown burst described** by timing, width and modulation with their errors, never by a guessed name | algoglyph |
| 6 | **A wide sweep that says what it covered** | waveglass |

Until 2 and 3 are done, no headline says baseline, comparison or evidence.

## The first paper on internals

*From a Frequency to a Receiver: A Proven Choice Implemented Twice.* The one copy stands on waveglass's site, at
`/guides/modules/`, beside its code and proof; weapon's academy links to it with its own two sentences. The abstract
says what Lean does not cover: the hold on a frequency, rounding, what was named or opened, and that the first of
equals wins.

## Order

1. feature/modules as it is, after #112. 2. Private operation. 3. The kind `usecase`, its first two pages and the
landing, after feature/guides-are-papers and feature/articles-stay-here. 4. The paper. 5. Gaps 2 to 6.

## Shared with weapon

The boundary between the three tools and the list of refused words are weapon's (`review-weapon-session.md`) and are
used here unchanged. A use case names its neighbour on the other site by a stable id and an absolute address; each
site's build checks its own side.
