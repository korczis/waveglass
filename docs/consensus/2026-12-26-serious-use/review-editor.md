<!-- Claude Opus as scientific editor and information architect, alone with the brief, the repository and feature/guides-are-papers, 2026-12-27. Its proposed links are shown as code, since they lead nowhere yet. -->
# Review: editorial form and information architecture

Read, not run. "Papers branch" means `origin/feature/guides-are-papers`.

**Four premises to correct first**

1. The kind `law` holds formulas (Carson, bit rate), not statutes. No source record I found is an interception statute, so none may be cited until one is added.
2. "Never transmits" is true of the receiver only. The Flipper panel transmits after consent.
3. Survey memory is temporary: the page forgets on closing, `waveglass mcp` when it ends, and `serve` keeps none between requests.
4. The article parser accepts kinds matching `[a-z]+` only. The kind must be `usecase`; its plural and route are `use-cases`.

## 1. Situations: six, not eight

| id | Seen first | First ten minutes | Shows | Cannot show | Stop and call |
|---|---|---|---|---|---|
| `unknown-transmitter` | A carrier nobody can explain | Leave the suspect object alone. Note time, place, antenna. Tune, open Found, read Why? | `survey`, `spectrum-waterfall`, `frequency-plan` | Position, owner, purpose | It persists after your own equipment is accounted for: technical surveillance specialist |
| `change-on-site` | Something is new since yesterday | Same place, antenna and gain. Keep the session open. Ask `changes` | `survey` | Anything not looked at, or before the session | The comparison must outlive the session |
| `fixed-code-remotes` | A gate or contact acts without cause | Open 433 MHz; operate your own remote; read Devices | `device-protocols` | Rolling codes, unknown protocols, a device's own number | EV1527, HT12E or HT6P20 is read: access-control supplier |
| `lost-radio-service` | Your radio link fails | Compare the channel with its neighbours; note level and duration | `spectrum-waterfall`, `frequency-plan` | Intent, or proof of jamming | Safety or licensed service affected: the regulator, now |
| `own-voice-in-clear` | Staff use analogue radios | Test your own channel, by agreement | `receiver`, `scan-presets` | Digital or encrypted voice | You hear people who are not yours: stop |
| `keep-last-seconds` | It has just stopped | Do not retune. Call `/api/recording` | `iq-recording` | The whole span; anything beyond the buffer (30 s by default) | It may become evidence: forensic examiner before further handling |

## 2. Refuse

- **Ransomware, extortion, intrusion.** Nothing here contains, decrypts or removes.
- **"The room is clean."** Unobserved spectrum is unknown. Wired, dormant and store-only devices do not appear.
- **False base station, Wi-Fi or Bluetooth attack.** The bands show energy; no decoder identifies the network.
- **Locating or naming a sender.** There is no direction finding, and level is not distance.
- **Reading other people's traffic.**
- **Court-ready evidence.** I found no digest, signature or custody record on the archive.

Publish these as `/use-cases/#refused`. They earn more trust than a seventh case.

## 3. First screen

**EN**

> # Receive and record what is transmitting
> waveglass shows the signals a HackRF or RTL-SDR receives, when each was seen, and which frequencies were not examined. It can save the last seconds of one tuned channel. It runs on your own computer. It does not locate a transmitter, decrypt traffic or remove an intruder from your network.
>
> Choose the situation (`use-cases/`) · Test it on simulated signals (`app/?f=433.920&sr=2&m=nfm`)

**CZ**

> # Příjem a záznam toho, co vysílá
> waveglass ukazuje signály, které HackRF nebo RTL-SDR přijímá, kdy byl který zachycen a které kmitočty nikdo neprověřil. Umí uložit poslední sekundy jednoho naladěného kanálu. Běží na vašem počítači. Nenajde polohu vysílače, nedešifruje provoz a neodstraní útočníka z vaší sítě.
>
> Vybrat situaci (`use-cases/`) · Vyzkoušet na simulovaných signálech (`app/?f=433.920&sr=2&m=nfm`)

Below the actions: "If the incident is confined to computers and accounts, this is the wrong tool." / "Pokud se incident týká jen počítačů a účtů, je to nesprávný nástroj."

Take "Listen to a real radio" off this screen. That radio is shared, and a direct connection shows each side the other's public address.

| Remove | EN | CZ |
|---|---|---|
| "A software-defined radio in your browser" | Receive and record what is transmitting | Příjem a záznam toho, co vysílá |
| "Spectrum, waterfall and a WFM, NFM and AM receiver with stereo and RDS, shared by every browser, script and agent on your network." | It shows received signals, their history, and what was not examined. | Ukazuje přijaté signály, jejich historii a to, co prověřeno nebylo. |
| "Pick what you came for." | Choose the situation. Each page states the first steps, the limits and when to stop. | Vyberte situaci. Každá stránka uvádí první kroky, meze a kdy přestat. |
| "Pick a way to run it and see what talks to what, and over which protocol." | Choose where the receiver runs. The diagram shows every connection it opens. | Zvolte, kde přijímač poběží. Schéma ukazuje každé spojení, které otevírá. |
| "You want to hear a station." | Check the receiver on a known signal before you rely on it. | Než se na přijímač spolehnete, ověřte ho na známém signálu. |

"Every connection" may ship only once the topology figure includes map tiles, STUN and the relay. Change `TITLE` and `DESCRIPTION` in `scripts/landing.mjs` too; search results and cards repeat them.

## 4. Form of a use case

### Source

- `docs/use-cases/use-cases.json`: order and facts.
- `docs/use-cases/<id>.md`: the article, beginning `# <title>`, as `CARRIERS` already requires.

| Field | Type |
|---|---|
| `id` | slug, equal to the filename |
| `title` | string; ≤ 53 characters in each language, so `pageTitle` cuts nothing |
| `description` | string; 50–170 characters in each language, never truncated |
| `sign` | string: what the reader sees |
| `steps` | 3–6 of `{do, feature?: id}` |
| `shows` | 1+ of `{says, feature: id, test: string}` |
| `cannot` | 2+ of `{says, feature?: id}` |
| `stop` | 1+ of `{when, call}`; `call` is a role, never a company |
| `bands`, `protocols` | id[] |
| `legal` | 1+ of `{country: ISO-3166, source: id, at, quote, says}` |
| `exercise` | `{app: query, do, expect, test: string}` |
| `reviewed` | ISO date |

### Order on the page

1. **Facts block**, before the article: sign, steps, stop, cannot, legal. `withArticle()` already puts facts first, so the urgent reader never scrolls past an abstract.
2. **Article:** Abstract; The situation; Method; What the receiver shows; What it cannot show; The exercise; Law; Limits; Conclusion; References.
3. **Connected to.**

Keep the `PAPER` minimums unchanged: 2,500 words, five equations, five works, two labs. The mathematics is relevant: detection probability of a burst, false-alarm threshold, occupancy, and the rule-of-three bound in `native/core/ledger.rs`.

### Route layer

One `KINDS` entry, after `guide`:

- `kind: 'usecase', plural: 'use-cases', name: 'Use cases'`; routes `/use-cases/`, `/use-cases/<id>/` and the same under `/cs/`.
- `relations`: the **union** of `linked(article)` with features (`steps`, `shows`, `cannot`), bands, protocols and legal sources. A plain spread would let one list overwrite the other.
- `app`: `exercise.app`.
- `routes()` derives inverse links for guides only. Generalise that loop, so each feature, band, protocol and source page lists "Used in".

### Metadata

- **JSON-LD:** `TechArticle`, which `articleOf()` yields, with `citation`, `articleSection`, `inLanguage`; add `about` (related entities) and `dateModified` (`reviewed`). The catalogue stays `CollectionPage`. No `HowTo`, `FAQPage`, `Review` or `Service`: nothing here is a service.
- **Open Graph:** `scripts/shell.mjs` hard-codes `website`. Use `article` for pages carrying an article, with `article:modified_time`. Title and description equal the page's own.
- **Card:** the existing `writeCards`: kind, title, description, commit. No photograph, padlock or hooded figure.
- **Breadcrumbs:** waveglass / Use cases / title.
- **Sitemap, hreflang, search, JSON API, `llms.txt`:** derived from the kind. In `llms.txt`, append the first `cannot` to each entry so an agent receives the limit with the claim. Search prints the raw kind, so "usecase" needs a readable label.
- **Czech:** `i18n/cs.json`, as elsewhere. Statute quotes stay in the original with `lang`.

### Files

| File | Change |
|---|---|
| `scripts/guides.mjs` | `CARRIERS.usecase`; record loader |
| `scripts/routes.mjs` | kind; general inverse |
| `scripts/pages.mjs` | `SPECS.usecase`, `TITLES`, JSON-LD, `llms.txt` |
| `scripts/shell.mjs` | Open Graph type |
| `scripts/landing.mjs`, `site/templates/index.html` | first screen; derived list of situations |
| `scripts/quotes.mjs` | read `legal` quotes as well as the knowledge base |
| `knowledge/sources/` | statutes, using the existing `regulation` kind |
| `i18n/cs.json`, `server/entities.json`, `scripts/papers-baseline.json` | translations; regenerated; `docs/use-cases: []` |
| `test/usecases.test.mjs`, `test/entities.cjs` | gates |
| `.ai/repo/rules/project/` | new `use-cases-state-their-limits`; extend `articles-are-papers` and `every-entity-has-a-page` |

### What the gate refuses

1. A missing, unknown or wrongly typed field; a record without an article, or the reverse.
2. An article failing `lacks()`. The baseline starts empty: publish no unfinished use case.
3. A feature that is not `stable`, or any id that is no entity.
4. A `shows.test` or `exercise.test` that is not evidence of a feature the record names.
5. A cited feature whose "What it does not do" is not linked from the page.
6. A statute quote not found at its source, or no `legal` entry. Fetching belongs in the scheduled check, not every build.
7. A title or description outside its limits **in either language**.
8. Banned words, from one list per language: *guarantee, undetectable, military-grade, peace of mind, simply* and their Czech stems. Permit them inside quotations.
9. A typed number in `shows` or `cannot`; use `{{fact}}`.
10. `reviewed` older than a policy value.
11. In a browser, both languages: the exercise opens and its expected result appears; `stop` precedes the Abstract; no sideways scroll at 390 px.

A gate cannot judge whether advice is sound or a legal reading correct. A named human review must.

## 5. Gaps, ranked

1. **Memory that survives a restart**: waveglass. Without it, "new since yesterday" fails.
2. **Wide sweep with stated coverage**: waveglass. `native/core` plans it; the README says it is not used yet.
3. **Recording as a record**: waveglass for a page button and a digest; majordomus for who, when and what was done.
4. **Description of an unknown burst**: algoglyph. Timing, width and modulation estimate with error, never a guessed device name.
5. **Comparable levels**: waveglass. Store antenna, gain and place with each observation; otherwise two readings do not compare.

## Addendum A: convincing without selling

Replace persuasion with a check the reader performs. Each page carries:

- **One exercise in the radio**, on signals labelled SIMULATED, with the expected result stated beforehand.
- **Two labs**: one where detection succeeds, one where it **fails** (a burst missed between looks, a false alarm).
- **Evidence beside each claim**: feature, named test, served commit.
- **The same record as JSON**, for a colleague or an agent.

| Page | Exercise |
|---|---|
| `unknown-transmitter`, `change-on-site` | `app/?f=98&m=wfm`: Found, then Why? |
| `fixed-code-remotes` | `app/?f=433.920&sr=2&m=nfm`: the simulated door contact in Devices |
| `own-voice-in-clear` | `app/?f=446.100&sr=2&m=nfm`: scan to the simulated PMR station |
| `lost-radio-service` | needs a simulated interferer; none exists |
| `keep-last-seconds` | cannot run on the public page; show the command and say so |

The last two do not ship as interactive until that is true. No testimonials, counters, urgency or contact form. If paid help is offered, state who, for what and on what terms on one separate page; I found no such offer to describe.

## Addendum B: paper on module resolution

**Working title:** *From a Frequency to a Receiver: A Proven Choice Implemented Twice*

- **Question.** Given overlapping band records, can one frequency select a module deterministically, explainably and identically in JavaScript and Rust?
- **Method.** Candidates carry origin, grade (channel, part, range) and audibility. Rank is `6·planned + 2·grade + silent`; the least wins. Describe the earlier fault: 121.5 MHz in NFM matched no band.
- **Proof.** `hand_first` (for grade ≤ 2), `closer_first`, `best_is_best`, `held_is_found`.
- **Not proven; say so in the Abstract.** Lean covers rank and selection, not `holds()`, rounding, the `named`, `opened` and `view` branches, or that the first of equals wins. Rust answers by frequency alone. Generated cases connect the code to the proof; they do not verify the code.
- **Measurements to take.** Frequencies resolved by each grade; number and location of ties; JavaScript–Rust disagreements at and beside every edge; latency distribution against module count, with hardware stated; results with each rank term removed. Existing benchmark bounds are limits, not results.
- **Limits.** One country's plan; hand-written records; correct selection does not mean the signal is what the plan says.
- **Labs.** Move a frequency across overlapping bands; reorder equal candidates.

**Canonical copy: waveglass**, `docs/guides/modules.md`, route `/guides/modules/`, beside the code, proof and gates. It needs a place in `guides.json` and a figure.

weapon publishes no second text. Its academy lists the paper as an external lesson: title, two original sentences, prerequisites, link. Its blog may carry a dated note on what weapon learned from it. Neither copies the abstract. weapon's gate refuses an external entry with a body or without a canonical URL, and keeps that URL out of its own sitemap. Papers on weapon's internals, such as the egress permit, are canonical at weapon under the same rule.

weapon's branch `docs/use-cases-applications-content` already has an editorial register and TOML use cases. Share the register and field meanings; keep each site's own renderer.
