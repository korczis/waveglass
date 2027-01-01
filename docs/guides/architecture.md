---
title: The architecture: processes and data flow
description: How waveglass is built: the processes, the one receiver written once in algoglyph and run natively and as wasm, the data flow stage by stage, every module, the build that derives the site, and the gates CI holds it to.
---

## Abstract

A software radio is a program with a deadline. Samples arrive whether or not anybody is ready, several
readers want them at once, and the sound has to leave without a gap through a network that pauses.
This article describes how waveglass is built around those three facts, and gives the arithmetic
behind each decision: the time budget of a block of samples, the queue each reader has of its own, and
the depth of audio kept in hand. Three labs let you break each of them. The last one runs the very
function the player uses. Nearly all of the delay between the air and the ear is that cushion, at least
{{cushion_s}} s, while a block takes {{block_ms}} ms. What is proven, what is measured and what is only
argued is said where it is stated.

## The question, and how to read this

The spectrum and the receiver are explained in [the guide to the principle](guide:principle). Here the
question is another one: how does that arithmetic run, second after second, for several people at once,
without losing samples, without one of them spoiling it for the rest, and with a sound that does not
break?

- To find your way in the code, read the processes, the layers and the table of modules.
- To understand why it is built so, read the budget, the readers and the cushion, each with its lab.
- To change something, read the build and the gates last: they say what a change has to prove.

In the equations $f_s$ is the sample rate, $T$ the time one block takes to arrive, $S$ the time its
work takes, $K$ the room of a queue and $C$ the audio in hand.

## The way of one sample

A radio hands over {{default_rate_ms}} million samples a second. Nobody can look at that many, or hear
them. So each step passes on less than it was given: fewer samples, or a few numbers made of many. The
picture and the sound part as soon as the samples are read, and from there on neither waits for the other.
The drawing follows both. Choose one of them, or point at an arrow to read how much passes there and how
long it takes.

<!-- spec:path -->

## The processes

- **The radio host's server**, `waveglass serve`: an HTTP server with a process for each radio, which
  owns the device, cuts its samples into spectrum frames and feeds the receiver of the channel
  being listened to. It serves the page, [the HTTP API](catalogue:operations) and its OpenAPI document.
  `waveglass bridge` is one radio with the same API, and `waveglass web` the page over radios on other machines
  ([radio bridges](feature:sdr-bridges)). `waveglass remote`, `rendezvous`, `gate` and `uplink` open a radio
  behind NAT ([the topology guide](guide:topology)). All of them are one program.
- **The MCP server**, `waveglass mcp`: a separate process an agent starts over stdio (`waveglass serve`
  answers the same tools over HTTP at `/mcp`); it answers [the MCP tools](catalogue:tools) through the radio
  host's HTTP API, and the DSP chain and the site's entities from the files the site is built from.
- **The page** has three threads of its own: the main thread draws the spectrum with ECharts and
  the waterfall on a canvas and runs the controls; a Web Worker runs algoglyph's receiver (and, in
  the demo, its transmitter) as wasm; an AudioWorklet plays the audio from a ring buffer. Where
  their samples come from in each arrangement is [the topology guide](guide:topology).

## The server's layers

Each layer is a module that knows only the contract of the next
([native/rhai/contract.rs](file:native/rhai/contract.rs)), and a test reads the imports and refuses one that
reaches further ([ADR 0005](file:.ai/repo/adrs/0005-radio-web-and-bridges.md)).

- **The radio**, [native/radio/engine.rs](file:native/radio/engine.rs): the device, its one thread, the tuning
  and its checks. It speaks no HTTP.
- **The drivers**, one JSON record per radio in `drivers/` ({{drivers}}), checked against
  `server/driver.schema.json`: the sample rates, the tuning range, the gain
  stages and switches, the filter's share of the rate, whether there is a spike at the centre. Another
  SoapySDR radio is another record, or a script of yours. The RTL-SDR's record has run on the hardware, a
  dongle with the R820T tuner: every sample rate, stereo and RDS. The page's list of radio types, the ways to connect each and
  its settings come from the same record ([src/gear/types.js](file:src/gear/types.js)).
- **The web**, [native/server/web.rs](file:native/server/web.rs) for one radio and
  [native/server/front.rs](file:native/server/front.rs) for several: the page, the HTTP API and its streams,
  over any radio that keeps the contract. Neither knows a device or a DSP kernel.
- **The gateway**, [native/server/gateway.rs](file:native/server/gateway.rs): a radio behind another server's
  HTTP API, as the same contract, and the list of those the web server may reach.
- **Discovery**, [native/server/discovery.rs](file:native/server/discovery.rs): the beacon a bridge sends and
  the table of those heard, bounded, checked and soon forgotten.

Dividing a program by what each part hides, rather than by the order in which things happen, is the
criterion of [Parnas, 1972](#ref-parnas1972). Here the radio hides the device, the drivers hide what
differs between devices, and the contract hides whether the radio is in this computer at all. That is
why a radio behind another server needed a new implementation of the contract and no change to the page.

## The time budget of a block

The radio's thread reads the samples of $M$ = {{spectra}} spectra at a time, so with $N$ samples in a
spectrum one block takes

$$
T = \frac{M N}{f_s}
$$
<a id="eq-block"></a>

to arrive. At the default of {{default_rate_ms}} MS/s and $N$ = {{default_fft}} that is
{{block_samples}} samples in {{block_ms}} ms. Whatever is done with them has to be done, on average, in
less:

$$
\rho = \frac{S}{T} < 1
$$
<a id="eq-load"></a>

The share $\rho$ is what [Liu and Layland, 1973](#ref-liu1973) call the utilisation of a periodic task.
The deadline is the arrival of the next block. Equation [(2)](#eq-load) holds on average only. A
computer does other things too, and a single block may take far longer. How far the receiver is behind
after block $k$ follows the recursion of [Lindley, 1952](#ref-lindley1952):

$$
W_{k+1} = \max\left(0,\; W_k + S_k - T\right)
$$
<a id="eq-wait"></a>

While the program is behind, the samples wait in the device's buffers. If those hold $B$ seconds,
nothing is lost as long as

$$
\max_k W_k \le B
$$
<a id="eq-hold"></a>

After a pause of length $P$ the debt is worked off with the spare time of each block, so the receiver is
level with the radio again after about

$$
t_{\mathrm{level}} = \frac{P}{1-\rho}
$$
<a id="eq-level"></a>

At half load a pause of 50 ms is forgotten in 100 ms. At 95 % it takes a full second, and a second pause
within it adds to the first. That is why a program close to its budget fails at odd moments and not
steadily.

<!-- lab:budget -->

## What the budget decides

Two decisions follow. First, the budget is measured. A benchmark sends one second of simulated air at
8 MS/s through the radio's thread for every kind of reader at once, spectra, audio and the channel, and
CI refuses a change with which it takes more than {{engine_bound_ms}} ms. Second, what is not
needed for the sound does not run on that thread. The names of other stations and the devices heard are
computed beside it ([native/aside.rs](file:native/aside.rs)). That worker has a short queue, the radio
never waits for it, and what finds the queue full is dropped and counted.

The length of a block is a compromise as well. A longer one spreads the fixed costs and gives a finer
spectrum, a shorter one comes sooner. The bin of a spectrum is $f_s/N$ wide, here
{{default_rbw_khz}} kHz, so from equation [(1)](#eq-block) the two are tied together:

$$
T \cdot \frac{f_s}{N} = M
$$
<a id="eq-resolution"></a>

Half the width of a bin costs twice the wait. No faster computer changes that.

## Blocks without seams

A receiver that works in blocks must give the same sound as one that never stops. A filter of $L$ taps
needs the $L-1$ samples before the first one of a block:

$$
y[n] = \sum_{k=0}^{L-1} h[k]\,x[n-k]
$$
<a id="eq-state"></a>

For $n < L-1$ the sum reaches into the block before. If those samples were taken as zeros, every block
would begin with a transient: at blocks of {{block_ms}} ms that is a click a few hundred times a second,
heard as a buzz. So each stage keeps what it needs of the past: the filters their last samples, the
oscillators their phase, the resampler its position between two samples. [Allen, 1977](#ref-allen1977)
gives the same care to spectra taken from overlapping blocks.

The state is also why a change of station is not free. A receiver whose settings changed so that its
past no longer fits is built anew, and one whose settings allow it goes on: a new width of the channel, for
example, is set without a break. After a retune the device's own buffers still hold the old frequency, so
no spectrum is drawn from what was asked for in the first {{settle_ms}} ms.

## One receiver, written once

The receiver is algoglyph's `dsp` kernels, pinned by revision in
`native/Cargo.toml` (now `{{algoglyph_short}}`).
[scripts/native.sh](file:scripts/native.sh) builds the same Rust twice: into the
server's program ([native/receiver.rs](file:native/receiver.rs)), and into the wasm module the page
carries ([src/dsp.js](file:src/dsp.js), over the C ABI `ag_dsp_*`). Both
keep their state across blocks, so a block's edge is not heard.
[ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md) records why the DSP moved into algoglyph: the
first prototype's one-stage decimator folded a neighbour into the channel, and there is to be one
implementation of the receiver, the one algoglyph's plates show, which the server uses natively
and never as a second copy. Each stage links to the algoglyph plate that
explains it ([the DSP chain](feature:dsp-chain-plates), also served to agents as
[a tool](tool:dsp-chain) and [an operation](operation:get-api-dsp-chain)).

## What is a record, not code

Most of what waveglass knows is data, checked when it is read, so it can be changed without touching the
program:

- **Receivers.** A [receive profile](feature:receive-profiles) is a short script that names a compiled
  receiver and the range of its settings. A new one can be put in while the server runs.
- **Bands and device protocols.** [Bands](guide:bands) say what a view shows, and
  [protocol records](feature:device-protocols) how a thermometer, a remote or an aircraft is read.
- **The frequency plan.** [What each frequency is given to](feature:frequency-plan), made from the regulator's
  own tables.
- **The knowledge base.** [Modulations, signals and laws](feature:knowledge-base), each number with the words
  of its source.

## What is remembered

The radio keeps the last seconds of the channel it is tuned to listen to, in memory, and
[the recording](operation:get-api-recording) gives them as a SigMF archive
([native/sigmf](file:native/sigmf/lib.rs)). What was looked at and what was found is counted by
[one memory](feature:survey) that the page, the agents' tools and the command line share
([native/survey](file:native/survey/lib.rs)). A station you keep stays in your browser alone, with its receiver and
[every setting of it](feature:receiver-settings).

## The data flow

The figure draws the stages from [server/dsp-chain.json](file:server/dsp-chain.json), the one
file that orders them: IQ from the radio splits into the spectrum (window, FFT, waterfall, the
frames) and the receiver (from the NCO to the resampler, the audio). Follow a mode to see which
stages it runs; a stage opens its page.

Both halves are algoglyph's code from one pinned revision: compiled into the server, the same
Rust as wasm in the page when a HackRF hangs on its USB. The tests compare the server's spectrum with
one reckoned from the definition of the transform.

<!-- spec:figure -->

## One radio, many readers

One radio serves everyone who has the page open. Their networks and computers differ, and a phone in a
pocket reads slowly or not at all. What should happen to the samples it has no time for? There are three
answers.

- **Keep everything.** Items arrive every $T$ and the reader needs $S > T$ for each. The age of what it
  shows then grows without end:

$$
a(t) \approx t\left(1-\frac{T}{S}\right)
$$
<a id="eq-growth"></a>

- **Wait for the reader.** The age stays bounded, but the source now goes at the pace of the slowest
  reader. A radio cannot go slower: its samples are lost, for everybody.
- **Drop the oldest.** Each reader has a queue of its own with room for $K$ items. When it is full, its
  oldest item goes. The reader loses the share

$$
\ell = 1-\frac{T}{S}, \qquad S > T
$$
<a id="eq-loss"></a>

of the items, and what it shows is never older than

$$
a \le K\,T + 2S
$$
<a id="eq-age"></a>

because the item it takes has waited for less than $K$ arrivals, takes $S$ to be shown, and stays until
the next one replaces it. waveglass does the third
([native/radio/fan.rs](file:native/radio/fan.rs)), with the condition variables of
[Hoare, 1974](#ref-hoare1974), so a reader that waits uses no processor. Three properties of the queue are
proven in Lean ([proofs/Waveglass/Fan.lean](file:proofs/Waveglass/Fan.lean)): it never holds more than
its room, the newest item is always in it, and what it holds is the end of what came, in order and with no
gap inside.

<!-- lab:readers -->

## How long a queue should be

The room is chosen by what an item is worth. By the law of [Little, 1961](#ref-little1961) the number of
items waiting and the time they wait are the same thing seen twice:

$$
\bar K = \lambda\,\bar W
$$
<a id="eq-little"></a>

where $\lambda$ is the number of items a second. A spectrum comes every {{frame_ms}} ms and only the
latest matters, so its queue has room for {{room_frames}}, that is {{room_frames_ms}} ms. Audio must not
skip, so it has room for {{room_audio}} blocks, {{room_audio_s}} s at the default rate. The channel for a
receiver in a browser is cut into blocks of 20 ms whatever the radio's own are, and has room for
{{room_iq}}, that is {{room_iq_s}} s. With blocks of one fixed length, the length of the queue is an age.

The device itself follows the readers. It is opened for the first one and let go {{idle_release_s}} s after
the last one left, so that another program can have it.

## The sound: a cushion against the network

The last deadline is the strictest. A sound card asks for a sample every 21 µs and plays silence if there
is none. Between it and the radio lies a network that delivers in bursts. A home Wi-Fi was measured to pause
for 0.35 to 0.56 s. A pause of length $P$ is not heard if the player has at least as much audio in hand:

$$
C \ge P
$$
<a id="eq-cover"></a>

Every second of $C$ is also a second between the air and the ear. No fixed value is right for both a cable
and a train, so the player learns. It begins with {{cushion_s}} s. When it runs dry, it fills half as deep
again before it plays on, up to {{cushion_most_s}} s:

$$
C \leftarrow \min\left(C_{\max},\; C + \frac{C}{2}\right)
$$
<a id="eq-deepen"></a>

After {{cushion_calm_s}} s without a gap the target shrinks by a tenth, never below where it began. One
pause is thus heard once, and the next one of the same length is not. While the radio changes its station or
its centre no sound comes, so what is in hand shrinks. The player puts back what is missing at once, as
silence before the new sound, because later nothing would: just as much comes as is played.

You know your network better than the rule does, so you may choose where it begins. Under **Sound delay** in
the pane Sound, **Auto** is the rule above, **Short** begins with {{cushion_short_s}} s and **Steady** with
{{cushion_steady_s}} s. All three learn in the same way, each between its own bounds. Short is for a cable, or for
finding a station with the dial: a change is heard sooner, and a pause of the network is heard as a gap.

Steady is for a way that holds the sound up for a second or two and then brings it in one piece. What lies too
far above the target is dropped down to it, and with it the reserve that would cover the next hold. So Steady
lets {{cushion_steady_room_s}} s lie there. Its price is delay: after a long hold the sound stays that much later.

The second reason for a cushion is that there are two clocks. The radio makes 48000 samples a second by its
own crystal, and the sound card plays 48000 by another. If they differ by a share $\varepsilon$, the audio
in hand drains or grows, and a cushion of depth $C$ lasts

$$
t_{\mathrm{dry}} = \frac{C}{|\varepsilon|}
$$
<a id="eq-drift"></a>

For crystals that differ by 50 parts in a million and {{cushion_s}} s in hand that is over three hours. A
radio that is slower than the card runs it dry then, which is one gap. A faster one fills it, and when more
than {{cushion_room_s}} s lie above the target, the surplus is dropped. Both are counted and shown in the page,
never hidden, and the sound fades around them instead of clicking.

<!-- lab:cushion -->

## What the cushion can and cannot do

The lab shows something the rule does not say. A pause longer than the deepest target can still be covered:
what a burst brings after a gap stays in hand up to {{cushion_room_s}} s above the target, so the player
rides over pauses of up to about two seconds once it has met one. That the depth stays between its bounds
whatever the network does, and that dropping never makes the player run dry, is proven in Lean
([proofs/Waveglass/Cushion.lean](file:proofs/Waveglass/Cushion.lean)).

Why at the player, and not in the server or in the network between? Because only the player knows whether the
sound stopped. That is the argument of [Saltzer et al., 1984](#ref-saltzer1984): what can be done
completely and correctly only at the ends belongs there, and a helper on the way can only make it faster.

## The whole delay

From the antenna to the ear the parts add up:

$$
D = T + S + W + D_{\mathrm{net}} + C
$$
<a id="eq-delay"></a>

At the defaults $T$ is {{block_ms}} ms and $S$ is less than that, by equation [(2)](#eq-load). On a home
network $D_{\mathrm{net}}$ is a few milliseconds while it does not pause. $C$ is at least
{{cushion_s}} s. So the sound is more than half a second behind the air and nearly all of it is the
cushion. A faster receiver would not be heard as a shorter delay. A smaller cushion is, which is what
**Sound delay** offers.

The spectrum has no cushion: a late picture is replaced by the next one. That is why a station's peak moves on
the screen before you hear the change.

## The modules

The drawing shows the parts of the program and how often one uses another. Look into a part to see its
modules and which of them uses which. The table under it lists every module with what its first lines say
of it. Both are made from the code when this page is built, so neither can drift from it. A card and a
name lead to the page of the module: what it does, what it touches, and what it is held to.

<!-- spec:parts -->

<!-- spec:modules -->

## The build: one route layer, everything derived

[scripts/build.mjs](file:scripts/build.mjs) compiles Tailwind 4 with Flowbite's tokens
and derives a model of every page, which Zola renders with the templates of
`site/templates` ([scripts/zola.mjs](file:scripts/zola.mjs)); the pages share
their CSS and scripts. The radio stays one file with everything inlined, because a radio host
serves it alone. Nothing comes from a CDN.
[scripts/routes.mjs](file:scripts/routes.mjs) is the one place that lists pages: it reads the
data and yields a route per entity, these guides included, and its `link()` writes every link to
one ([entity pages](feature:entity-pages)). The pages, the sitemap, `llms.txt`, the search index,
the static JSON API and [the index agents read](operation:get-api-entities) all come from those
routes. The landing is rendered from the feature registry and the tree
([the landing and the matrix](feature:landing-matrix)); the README's figures and tables come from
[scripts/figures.mjs](file:scripts/figures.mjs) and a `--check` refuses a stale one; every page
meets [the site bar](feature:site-bar).

## CI and the done gate

CI runs its jobs in this order, each once those it needs have passed: {{ci_jobs}}. The first runs
the crates' tests with coverage and measures the receiver's quality and what each crate costs. The
build makes the receiver from the pinned revision and the page, once; the jobs after it test those
very files side by side. What all of them ran is then read together: a missing reading, a control no
test used and a changed line no test ran are refused. The deploy needs all of them and publishes the
build they tested; what follows it opens production in a real browser. Work is done only when it is on main, production serves
it and that check passed there: [scripts/done.mjs](file:scripts/done.mjs) answers that question
for the supervisor ([done means deployed and verified](feature:done-gate)).

## Limits

- The labs are models. The budget lab has one pause a second and work of the same length for every block; a
  real computer is less regular. The readers lab has no network. The cushion lab runs the player's own
  function, but the network and the clocks around it are invented.
- The cost of a block is held under a bound by a benchmark, not proven. The bound holds for the computer the
  benchmark runs on, and says nothing about a smaller one next to your radio.
- How much the device's own buffers hold is the driver's affair. waveglass counts the losses the driver
  reports, and cannot see one it does not.
- The figures for the network are of one home. The rule that learns is there because yours is another.
- The proofs are about the queue's and the cushion's arithmetic. That the threads around them are free of
  deadlock is argued and tested, not proven.
- The delay in equation [(15)](#eq-delay) is a sum of its parts. It has not been measured from an antenna to a
  loudspeaker.

## Conclusion

The architecture comes from three inequalities. The work on a block must be shorter than the block, so
everything the sound does not need runs beside the radio's thread. A reader's queue must be bounded, so a
slow reader loses old items of its own and nothing of anybody else's. The audio in hand must outlast the
pauses of the network, so the player learns how long those are. Each of the three is kept in one small
place, which is what makes it possible to prove two of them and to measure the third.

Next: [where each part can run](guide:topology), [which radio to give it](guide:hardware), or
[the arithmetic itself](guide:principle).

<!-- spec:adrs -->

## References

<!-- references:begin -->
1. <a id="ref-parnas1972"></a>D. L. Parnas: [On the criteria to be used in decomposing systems into modules](https://doi.org/10.1145/361598.361623). *Communications of the ACM* 15(12), 1053-1058, 1972.
2. <a id="ref-liu1973"></a>C. L. Liu, J. W. Layland: [Scheduling Algorithms for Multiprogramming in a Hard-Real-Time Environment](https://doi.org/10.1145/321738.321743). *Journal of the ACM* 20(1), 46-61, 1973.
3. <a id="ref-lindley1952"></a>D. V. Lindley: [The theory of queues with a single server](https://doi.org/10.1017/S0305004100027638). *Mathematical Proceedings of the Cambridge Philosophical Society* 48(2), 277-289, 1952.
4. <a id="ref-allen1977"></a>J. Allen: [Short term spectral analysis, synthesis, and modification by discrete Fourier transform](https://doi.org/10.1109/TASSP.1977.1162950). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 25(3), 235-238, 1977.
5. <a id="ref-hoare1974"></a>C. A. R. Hoare: [Monitors](https://doi.org/10.1145/355620.361161). *Communications of the ACM* 17(10), 549-557, 1974.
6. <a id="ref-little1961"></a>J. D. C. Little: [A Proof for the Queuing Formula: L = λW](https://doi.org/10.1287/opre.9.3.383). *Operations Research* 9(3), 383-387, 1961.
7. <a id="ref-saltzer1984"></a>J. H. Saltzer, D. P. Reed, D. D. Clark: [End-to-end arguments in system design](https://doi.org/10.1145/357401.357402). *ACM Transactions on Computer Systems* 2(4), 277-288, 1984.
<!-- references:end -->
