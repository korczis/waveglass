---
schema: knowledge/v1
id: landing-through-ci
kind: knowledge
class: lesson
title: "Landing through this repository's CI: a 429 is no verdict, a failed step must not fail the next, a rewritten merge needs proof to finish, a page move needs its unit"
description: "Before changing test/e2e.cjs, test/landing.cjs, the CI workflow, the deploy to the radio host, or finishing a task whose PR was squash- or rebase-merged."
status: verified
epistemics: observed
date: 2026-12-15
tags:
  - ci
  - testing
  - deploy
  - majordomus
about: ".github/workflows/ci.yml"
route: project
provenance:
  origin: authored
---

# Landing through this repository's CI

Observed while landing PRs #3 to #12 (main 20ce973 to 5c014f1), 2026-12-14/15.

**A 429 is no verdict.** Verify production of aee45c0 failed twice on one github.com blob link
answering 429 while every page check passed. `scripts/links.mjs` waits a 429 or 5xx out as
Retry-After asks (three tries, at most 30 s), then proves a GitHub blob link through
raw.githubusercontent.com at the same commit; a link still unread is `unknown` and fails. It is
used by `test/landing.cjs` and answered case by case in `test/links.test.mjs`.

**A page that came with 200 may still be cut.** The weekly check of quotations was red on main (run 52535950086) over
two quotations of the Bluetooth Core Specification. The publisher answers 200 and breaks the page off at another place
each time, so the section with both was not in it, and no error said so. Its last word tells: of 33 HTML sources the
other 32 end with `</html>`, on 2026-12-30. `scripts/quotes.mjs` reads such a page three times, keeps the longest and
names it as `cut short`; what is not found in it is unread, never missing. The record cites the publisher's PDF now,
where both stand. A check that reads somebody else's page
proves that it has the whole page before it says that something is not there.

**One failed step must not fail the steps after it.** Five failures of one CI run (49340619810)
were one cause: the steps after a failed one started from the width, receiver and `/api/iq` route
it left, and the expected count of logged 400s assumed its provocation. Each step of
`test/e2e.cjs` sets up the state it needs and cleans up in `finally`; the 400s are counted where
they are provoked. A value the chart paints on its next frame, or a label the Worker repaints
only with a block, is waited for itself (the source's count first, then the label), never read
right after the parameter that causes it.

**The last frame is not the picture.** Main went red at 97f74498 on 2026-12-30: 97.83 MHz was clicked and 97.9 played,
by a step that had passed until then. A frame of the new tuning came before the answer to the tune. The page keeps
such a frame as `last` and does not draw it, so `last`, `params` and `listen` agreed while the chart still stood at
the centre before (97.81 MHz). The step took its pixel from that chart, the next frame moved it by 40 kHz, and the
same pixel meant 97.87. Before a pixel is taken from a chart, `pictureThere()` in `test/e2e.cjs` waits until the axis
itself stands where the radio does. The page had the same weakness between press and release: `presses` in
`src/pan.js` now asks what a press means when it comes down, and a drawing answers from the frame it shows, not from
the newest one it was given.

**What comes after the page is waited for, not only the page.** Read in the suites of the articles on 2026-12-29, before
a run had failed on them. Swagger UI mounts after `load`, so `test/site.cjs` judged the API's targets before they stood
there. A solved lab scrolls to the top, and a chart that moves away under the pointer shows no tooltip however long one
waits: `test/entities.cjs` waits until the page stands still. A predicate of `waitForFunction` that throws ends the wait,
so one that reads an element still to come reads it with `?.`.

**A suite near its time limit is divided by a rule, and its length is printed.** Since 2026-12-29 the entity pages run in
two jobs side by side: `test/entities.cjs --part 1/2` takes its share of every list the site gives (routes, articles with
labs, protocols), so nobody names what is whose, and `test/entity-parts.test.mjs` proves that the parts are the whole.
Each line of its report says how many items it judged and how long it took: read those before a limit is raised or a third
part is added (a job in `ci.yml` before the deploy and one after it, and `/3` in all). The first steps of a part start
where other steps used to stand before them, so each step begins at the desktop width and none counts on the one before.

**A line that "never ran", on a commit that did not touch it, is first compared with the readings of the last green
run.** Main went red at 48588aba over the line of `src/dsp.js` that lets a station of symbols go: it had run, and its
count went with its Worker, which the page ended before the next of the readings, 200 ms apart. While coverage is
recorded a Worker is now read before it ends (`test/browser-coverage.cjs`, held by `test/browser-coverage.test.mjs`).

**A suite that loads one page some 60 times broke its renderer, and the recorder of its lines was the cause.** Read on
2026-12-30 after a red step of `test/remote.cjs` (62 loads): with `WG_COVERAGE` every document left behind stayed with
its Wasm memories, without it they went; a visitor has no recorder. While V8 counts, it holds the counters of every
function, and the literals in them hold the function's document. To end the counting and begin it again is not enough:
the new beginning takes hold of all that is not collected yet. The recorder now collects the garbage between the two at
each `goto` and `reload`, and begins again before the navigation, so what a page runs while it leaves still counts.
Measured in a real browser over 80 loads of the app in one page: 9 to 13 large reservations, flat from the 10th load on
(before: 128 at the 60th, then broken), and a renderer of about 300 MB instead of 1.6 GB, with no loss of time seen. From
the 30th load on it refuses a page that has as many documents as loads ("the page keeps what it left"; the app has 10 at every load): look then for
what holds them, never for a higher number. It was found and is held without a browser: Node's V8 answers the same words
(`Profiler.startPreciseCoverage`, `HeapProfiler.collectGarbage`), and a `vm` context with a Wasm memory stands for a
document (`test/browser-coverage.test.mjs`). A page that the page itself leaves, by a link, goes at the next `goto`.

**A failure message carries the decisive part.** `assert` cuts the input it shows at 10 000
characters; the coverage gate's self-test failed once on CI with the file it looked for sorting
after the cut. It now prints what it asked, the gate's summary line and the tail of its stderr.

**A rewritten merge needs proof before `finish`.** PRs land by rebase or squash, which changes
every sha, so the done gate (`scripts/done.mjs`) answers 10 for a worktree still at the branch tip.
Prove the content is on main (`git cherry origin/main HEAD` all `-`, or the squash commit's tree
equal to the branch head's tree with the same parent), `git reset --hard origin/main` in that
worktree, then `majordomus finish` with a note carrying `# Objective`, `# Current State` and
`# Next Action`. The mesh is enabled: `majordomus serve ensure` before `start`, or `finish --check`
fails its claim. A deleted worktree takes its open tasks with it.

**A page move needs its unit.** Since PR #6 `dist/index.html` is the landing and the radio is
`dist/app/index.html`. The radio host's service runs `waveglass bridge` and reads `WAVEGLASS_PAGE`; the deploy
installs `deploy/waveglass.service` with the code, or the host serves the landing as the radio. The radio
host reports its commit as `revision` in `api/status`; it serves no `revision.txt`.

**The mesh declaration is public.** `.ai/repo/mesh/mesh.yaml` lives in a public repository: keys
only, no address and no host name (45a9283). The leak scan with the private denylist runs before
every push.

**A step that only runs into its limit may crawl, not hang.** A browser draws a tab that lies behind another
about once a second, though the page answers at once. `test/entities.cjs` left a blank page open in front of
the one it judged, and a later step ran into 600 s twice, at the same place (runs 52659861051 and 52674856095).
Time several frames (`requestAnimationFrame`) before looking for a loop. Each step there is now refused if it
leaves a page open.

**A check through a helper names the page it reads.** The same step drew the figures in one page and measured
another, so it passed whatever they looked like, from 24 to 30 December 2026.

**A suite behind a red one is judged by nobody.** `test/site.cjs` runs after `test/entities.cjs` in one job. Three
runs of #177 stopped in the first, and only the fourth showed that the navbar's new link had left the search field
133 px of the 160 it needs. The second suite now runs whatever the first said, and the job is red all the same.

**`page.unroute` sends a held request to the network.** A request that a step's route still holds is not handed to the
context's route, even where that one matches (playwright-core 1.65): it leaves for the real address. A step of
`test/e2e.cjs` revoked a link and took its route away while the room said goodbye, and 4 minutes later "no console
errors" was red with two addresses not found. What a page may ask at any time is answered on the context for as long as
it lives (`nobodyWaits` in `test/panes.cjs`). A console error of a request now names the host and the first part of the path.

**A page says "done" when it is stored.** The same step was red in the demo: the words "The link opens nothing any more"
stood there while the write still waited for its lock, so a tab closed then kept a good link. Test each such word with a
lock that comes late and with one that fails (`test/share.test.mjs`), and let a browser step wait for the word alone.

**A suite with a line in CI may never have run.** `test/share.cjs` had its line, but its job was cancelled in one run and
stopped at an earlier step in the next, so nobody saw that its own server broke the page's data and no step could pass.
Its first real run then found a queue without a limit and a model whose cursor left the screen. Read whether the step
ran, not only which step is red. What that suite serves is now read in Node (`test/served-page.test.mjs`), and the
model too (`test/flipper.test.mjs`).

**A run under load counts what passed.** 480 runs of one property were read as clean because the search for "Error:"
found nothing; without `--test-reporter=spec` Node prints another form, and it could have found nothing in any case.
Counted properly, 1 in 168 failed, and that was a press that got lost without a word. In a test that forges what the
other side says, wait for a mark of that very message: "something was heard" is also true of one still on its way.

**A cancelled part may be a full one.** The part "Unit, gates, browser" of #180 was ended at 30 minutes with every
suite green: on main it took 27, and the sharing suite had added 6 to it. Before a suite gets its line, read how long
the parts take (`gh run view <id> --json jobs`), and put it where there is room; the limit stays, it is for a check
that hangs. The sharing suite stands with the bridges now, which took 8.

**A part that took 28 of its 30 minutes is already over.** #192 was green, and the same part then ended its deploy at the
limit: the same steps took 28 minutes on one runner and were not done in 30 on two others. Since 2027-01-02 the gates and the browser suites are
two parts. Divide a part when a green run passes 25 minutes, not when a run is red.

**A wait of so many milliseconds is none on a busy machine.** `test/room.test.mjs` and `test/share.test.mjs` refused commits
of three branches that did not touch them. The time passed while the other side had not had a turn; and one step counted on
a word that is fresh for a while, by the real clock. A wait there is now that many turns of the process, and that step has a
clock that stands. To find such a test, run it in a process that is held up again and again (`node --import` of an interval that
keeps the processor for 12 to 37 ms): what fails now and then under load fails there each time.

**The last gate's answer can be had before it runs.** "Changed lines ran under tests" is skipped when any part is red,
so a line no test runs shows only a round later. The parts leave their readings all the same: `gh run download <run>`
of `readings-*` and `rust-coverage`, the runner's path replaced by the worktree's, then `scripts/coverage.mjs` with
each `cov-*.json` as `--browser`, each lcov as `--rust` and the `nodecov` folders as `--node`. #183 was 17 lines short
that way, with three parts red for other reasons.

**A line that "never ran" between two that did.** `scripts/answers.mjs:134` was refused in #184 though two runs had gone
through the whole function. V8 gave the untaken body of a `for (…) await wait(100);` without braces a count of 0, and
drew that range on to the end of the statement after the loop. Look at the raw ranges (`nodecov/*.json` of the readings)
before a test is added or a line is exempted. With the body in braces and the way out as a `break`, the count is right.

**What the program answers is recorded from this tree's program.** The first record of `server/answers.json` came from a
binary two days old and lacked eleven fields; a local build had failed (Rust 1.90 where `.rust-version` asks for another)
under a wrapper that ended with 0. Read the build's own last line and the binary's time. Without a build here, take the
artifact `built` of the branch's own CI run and give it with `--program`.

**A step that holds an address waits until something is held.** Verify production of #183 and #184 went red on a step of
`test/radios.cjs` that passed before the deploy. Its route stood on `<origin>/app/api/status`; the published page lies under
`/waveglass/app/` and asks its server there, so the route matched nothing and the outcome was a race. An address of the
page's own is made from the page's address (`APP`), never from its origin, and the step waits for the held request
(`waitForRequest`) before it does what the request is held for. Counted afterwards, a late one would pass too.

**A step that waits for noise to do something waits by luck.** The deploy of 533e1740 (run 53048470713) stopped on a step
of `test/e2e.cjs` that held the mouse on the live line and waited 20 s for another shape to come under it. Repeated
alone it failed 18 times of 100, 10 of 60 at full speed (some 200 frames drawn meanwhile) and 8 of 40 slowed six times: it
had chosen the height while the pointer was elsewhere, and ECharts lifts the shape under the pointer over the others, so the area hid the
line that still moved. With that lifting off, 0 of 60. What a step needs the picture to do, it does to the picture itself
(paused, then drawn lower), and it asserts that it came about. Look first at what the test's own pointer changes.

**A button left down drags the next step's page.** The same failure left the mouse pressed; two steps later the move to
the target dragged the band from 98.000 to 96.898 MHz, and the click was judged against the new centre. `step` now ends
every step through `rest()` of `test/own-page.cjs`: the mouse released, its click kept from the page, a paused picture running. A step
that passed and left either is red, by name; a release that fails has a line of its own and is tried again after the next step.

**A test that CI never runs looks like one that passes.** The coverage gate called three lines of `src/entrance.js` untested
(#194) while `test/entrance.test.mjs` runs them: no job named that file. Nor did any name 56 others, 507 tests together, among them
those of the remote call, the recorder and the USB radio; they were run by hand only. All passed when they were run (2027-01-02).
CI now takes every test file it does not name from the folder itself, and `test/readings.test.mjs` refuses a workflow without
that step. Before a line is given a second test, look in the job's log for the title of the first.
