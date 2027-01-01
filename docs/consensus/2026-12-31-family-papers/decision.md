# Decision: how the 58 missing articles are written

2026-12-31. From the brief and three reviews that did not see one another: `review-codex.md` (GPT, OpenAI),
`review-deepseek.md` (DeepSeek) and `review-nemotron.md` (Nemotron, NVIDIA). What the reviewers say is a claim; what
stands below was measured on the articles that exist, or decided by the owner.

## What the owner decided

Asked through the dialog the same day (session 17e7dcdc), in short: "Jak napsát 58 chybějících článků na webu waveglass",
for 42 device protocols, 15 modes of symbols and one DSP stage. The answer, verbatim: **"Rodinné články (Recommended)"**:
about ten full papers for groups; each device and mode keeps its own page with an analysis of its own signal and an
exercise of its own; the rule is adjusted and a check against copies is added.

Asked again through the dialog (AskUserQuestion) on 2026-12-31, in short: "do main smím slučovat i další PR této zakázky na
waveglass, a tím je nasazovat na veřejný web, vždy až po zeleném CI a nezávislé kontrole?", for the pull requests of this
order, the articles among them. The answer, verbatim: **"Ano, celou zakázku (Recommended)"**.

## Where all three agree

- **58 separate papers would mostly repeat each other.** Fifteen modes share one receiver, and 42 devices share one decoder.
- **Every entity keeps its page.** What it shares with its family stands once, in the paper; what is its own stands on its page.
- **The stage first.** The papers of the modes lean on the receiver of symbols, so `docs/stages/symbols.md` is written before them.

## What was changed in the proposals

| Proposed | Decided | Why |
|---|---|---|
| A manifest that gives each entity its paper (DeepSeek) | The paper names its members in its own front matter | One place to edit, and it cannot disagree with the paper |
| A second type of document with floors of its own (GPT) | One type: a family paper meets everything a paper meets | A second, lower bar would become the usual one |
| Two texts are copies above 2 % of common 8-word sequences (DeepSeek), 25 % (GPT) or 30 % (Nemotron) | 5 % of the shorter paper, 25 % of the shorter section, no common passage of 60 words | Measured first: the highest pair of the articles that exist has 2.0 %, the highest pair of sections 17.7 %, the longest passage 48 words. 2 % would refuse articles the owner has accepted, and 30 % would let a third of a paper be copied |
| At least 400 words for a member's section (Nemotron) | At least 200 | The exercise and the worked sequence stand on the member's page, not in the section |
| Five equations and five works for each member (Nemotron) | For each paper | It would bring the repetition back |

## Where they part

- **How the modes are cut.** GPT: five papers, by what they compare (coherent phase keying, rotating tables,
  differential keying, square amplitude keying, rings). DeepSeek: a paper for each mode, but 4-QAM inside QPSK's. Nemotron:
  one paper for all. GPT's cut was taken: each of its five has a question of its own, and none repeats another's equations.
- **How the devices are cut.** GPT: four papers, by line code. Nemotron: by the class of the device. It is left to
  whoever writes the first of them, with the check against copies to tell when a cut was wrong.

## What this does not do

- The check compares words. Two papers that say the same in other words pass it, and only a reader sees that.
- It reads the English text. The Czech one is its translation, message by message (`i18n/cs.json`).
- It does not write all the papers: on 2027-01-01, after those on steps, turning tables, grids and rings, 42 protocols still stand in `scripts/papers-baseline.json`, and no mode does.
