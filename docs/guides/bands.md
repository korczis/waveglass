---
title: The bands: a view for each, as a script
description: Why every band has a view of its own, which panels it is put together from, what a panel can and cannot see, and how to write or change a band in a few lines of Rhai.
---

## Abstract

A spectrum shows everything and says little. Who is transmitting, since when, and how often? The answer needs a rule for
when a level counts as a signal, and that rule has to fit both a station that never stops and a sensor that speaks for a hundredth of
a second. This article describes how waveglass gives each of its {{band_count}} bands a view of its own, put together from shared
panels by a short script, and then examines what those panels can know. It derives how likely a burst is to be seen at
{{frame_hz}} looks a second, how high a threshold must stand so that noise does not pass for a signal, and
why a call needs two thresholds and a wait. It also gives the arithmetic behind the occupancy, the density and the map of aircraft. Three labs let you
miss bursts, raise false alarms and tear a call to pieces.

## The question, and how to read this

What can a program say about who uses a band, if all it has is a picture of the spectrum {{frame_hz}} times a second?

- To choose or change a view, read the first three sections and those from "A band is a short script" on.
- To judge what a panel tells you, read from "What the panels can see" to "How often, and how strong".
- To follow aircraft, go to "The sky".

A **look** is one frame of the spectrum, $D$ its length and $T$ the time from one to the next. $M$ is the number of spectra averaged in a look,
and a level is given in decibels over the noise.

## One view does not fit every band

Broadcast FM is a handful of stations that never stop. The [airband](band:airband) is silence with
a sentence now and then, on any of hundreds of channels. A weather sensor at
[433 MHz](band:433-mhz-ism) speaks for a fraction of a second and is gone. The spectrum and the
waterfall show all of them; what else you need differs, so each of the {{band_count}} bands opens
with a view of its own.

The views are put together from {{panel_count}} shared panels. None of them knows a band: a panel
is given what is on the air and the band's plan, and the band says which panels it wants and in
which order. Choose a panel below to see who uses it.

<!-- spec:figure -->

## What each band opens with

[FM broadcast](band:fm-broadcast) lists its stations by name, with what they play.
[Marine VHF](band:marine-vhf), [PMR446](band:pmr446) and the [2 m amateur band](band:2-m-amateur)
have numbered channels, so they open with a board on which a channel lights up while somebody
speaks. [433 MHz](band:433-mhz-ism) lists the devices heard and what they said.
[GSM 900](band:gsm-900) shows how busy each carrier is. [ADS-B](band:ads-b) lists the aircraft in
sight of the aerial and draws them both on a map of the sky and on a real map of the ground, each
with its course and the way it came.
[Wi-Fi](band:wi-fi-2-4-ghz) is bursts, best seen as the density of the spectrum: how often each level
was there.

<!-- spec:bands -->

## The list says it before a click

Every band stands in one tree: its kind, its use, its place, each branch by the alphabet of the
page's language and the places of one use from the lowest frequency up. The branch of the band
on the dial opens by itself.

The field over the tree finds a band by its name, its kind, its mode or its frequency, such as
`446` or `148-150`, in either language and without accents. Escape brings the tree back as it
was. A closed branch says how many bands it has and how many signals are heard under it now.
What you opened by hand stays open on your next visit.

The list in the radio is drawn from the same scripts and from the frequency plan. Each band stands
with its limits in MHz and with what one does there: listen in its mode, read the data of
devices, or view the spectrum. The number beside a name is how many signals stand in the band now. It
is there only while the radio looks at the band, because of the others nothing is known. A crossed
circle marks a band the chosen radio does not receive; a click on it says what the radio's range is
and leaves the radio where it was.

## What stands beside the dial

A script also says whether the band can be heard. Where it can, the card beside the dial names the
station and what it plays, or the channel, its job and who spoke last in the band. Where it cannot,
as at [433 MHz](band:433-mhz-ism), [GSM 900](band:gsm-900), [ADS-B](band:ads-b) and
[Wi-Fi](band:wi-fi-2-4-ghz), the card counts who is on the air, and the listening controls give way
to the band's pulse: how much of it was in use, second by second, over the last two minutes.

The plan does more than fill the board. A channel with a job is a preset, with a button and a key.
A station you keep yourself is one too, and it brings back [the settings of its receiver](feature:receiver-settings).
The [scan](feature:scan-presets) walks the plan and the parts of the band from the lowest frequency
to the highest.

## What the panels can see

A panel reads the same frames the spectrum is drawn from, {{frame_hz}} a second. A signal that
stands clear of the noise is on the air; what began and ended is one line of the log, with its
length and its strength. A frame looks at a short moment only, so a burst between two looks is
missed, and a length is as exact as the frames are apart.

A look takes {{spectra}} spectra of {{default_fft}} samples, which at {{default_rate_ms}} MS/s is $D$ = {{block_ms}} ms out of every $T$ = {{frame_ms}} ms. For the rest
of the time the picture sees nothing. The receiver you listen with runs without a gap, and so do the decoders of the devices.
Only the panels live on looks.

A burst that lasts $L$ and starts at any moment meets a look with the chance

$$
p = \min\left(1,\; \frac{L + D - 2m}{T}\right)
$$
<a id="eq-look"></a>

where $m$ is the part of the burst that has to fall into the look. A burst that fills only a part of it is averaged with the noise
in the rest. If it stands $S$ decibels over the noise while it lasts, and a channel opens at $\theta$ decibels, then

$$
m = D\,\frac{10^{\theta/10} - 1}{10^{S/10}}
$$
<a id="eq-part"></a>

If $m$ is more than the burst or the look has, the burst is never seen. A sensor whose burst takes 20 ms at 25 dB is seen about once in four.
That is why such senders repeat what they say. After $n$ bursts at independent moments the chance to have seen at least one is

$$
P_n = 1 - (1-p)^n
$$
<a id="eq-again"></a>

<!-- lab:glimpse -->

## When a level is a signal

Noise is not flat. In one spectrum the power of a bin is spread so widely that among thousands of bins some always stand high.
The question of when a level is more than noise was worked out for radar by [Marcum, 1960](#ref-marcum1960), and for a signal of
unknown shape by [Urkowitz, 1967](#ref-urkowitz1967): add up the energy and compare it with a threshold. That is what the panels do.
[Yucek and Arslan, 2009](#ref-yucek2009) compare it with other ways, which find weaker signals but must know what they
are looking for.

If $M$ independent spectra are averaged ([Welch, 1967](#ref-welch1967)), noise alone passes a threshold of $\lambda$ times its mean with the chance

$$
P_{\mathrm{false}} = e^{-M\lambda} \sum_{k=0}^{M-1} \frac{(M\lambda)^k}{k!}
$$
<a id="eq-false"></a>

With $N$ bins and $1/T$ looks a second, the false signals in a time $t$ are

$$
n_{\mathrm{false}} = \frac{N\,t}{T}\,P_{\mathrm{false}}
$$
<a id="eq-count"></a>

With one spectrum and a threshold of 10 dB that is about a hundred in a minute over 4096 bins. With {{spectra}} spectra at the same threshold
it is none in the lifetime of anybody. So what the page writes into its log at {{open_db}} dB is not noise. It may still be something nobody wants: a power supply, a
computer, or the receiver itself.

<!-- lab:alarm -->

## When a call begins and ends

A signal that fades crosses any single threshold many times. The log would then hold twenty calls where there was one. The
rule therefore has two thresholds and a wait. With the level $x(t)$ in the channel, a call
begins when the first of these holds, and ends when the second does:

$$
x(t) \ge \theta_{o} \qquad \max_{[t,\,t+h]} x < \theta_{c}
$$
<a id="eq-rule"></a>

Here $\theta_o$ = {{open_db}} dB, $\theta_c$ = {{close_db}} dB and $h$ = {{hang_s}} s ([src/activity.js](file:src/activity.js)). The end that is written down is the moment the level
fell, not the moment the wait was over. A longer wait would bridge deeper fades, but it would also join a question with its answer.

The [scan](feature:scan-presets) has a wait of its own, {{scan_wait_s}} s, because there it is right to stay for the answer. The list of signals beside the
spectrum has a third one. A signal at the edge of hearing would come and go in it for ever and move the rows under your pointer. Each time
one left and came back, it is therefore kept twice as long:

$$
s_k = \min\left(2^{k},\; 64\right) s_0
$$
<a id="eq-stay"></a>

with $s_0$ = {{stay_s}} s, so {{stay_most_min}} minutes at most. That the stay never shrinks, that it is bounded, and how few blinks a day can have is proven in Lean
([proofs/Waveglass/Steady.lean](file:proofs/Waveglass/Steady.lean)).

<!-- lab:calls -->

## What the receiver adds of its own

A strong station does not come alone. The two halves of the receiver, I and Q, are never quite equal, which makes a mirror image on the
other side of the centre. The converter adds odd harmonics, and those past the edge fold back in. If the strong one stands $\Delta$ from the centre, its echoes are at

$$
k\,\Delta \bmod f_s, \qquad k \in \{-1,\,-3,\,5\}
$$
<a id="eq-echo"></a>

A peak there, {{echo_db}} dB or more under the strong one, gets no channel of its own. A real station can stand in such a place too. It is
then missing in the panels as long as the strong one is there, and the spectrum still shows it. Tune the centre a little to the side: an echo moves,
a station does not.

## How often, and how strong

The occupancy of a channel is the share of the last {{duty_min}} minutes in which it was open. With calls from $a_i$ to $b_i$ in a time $W$:

$$
\rho = \frac{1}{W} \sum_i (b_i - a_i)
$$
<a id="eq-duty"></a>

A carrier of a base station has 100 %, a busy tower perhaps 20 %, and a channel of walkie-talkies next to nothing.
The share is counted from the moment you open the band, so in the first seconds it means little: one call right at the start gives 100 %. After
{{duty_min}} minutes it stands on the whole window, and older calls drop out of it one by one.

The density remembers differently. At each look every cell of the picture is multiplied by $q$ = 0.985 and the cells just seen are raised
by one. A level seen in a share $u$ of the looks ends up at

$$
c = \frac{u}{1-q}
$$
<a id="eq-fade"></a>

and a look counts for less than half after about 5 seconds. A steady carrier makes a dark line, and a burst leaves a trace that fades before your eyes.

## An example: an evening on the airband

The voice part of the airband is 19 MHz wide. At {{default_rate_ms}} MS/s the radio sees a part of it, and what lies outside is not heard at all.
Within its span nothing has to be searched: every look shows all channels at once.

- A call lasts about 5 s, so {{frame_hz}} looks a second meet it about 50 times. By equation [(1)](#eq-look) it cannot be missed, and its length is known to a
  tenth of a second.
- If a tower speaks for 5 s and the pilot answers for 5 s, with 1 s between them, the log holds two calls, because the wait is {{hang_s}} s.
- If that happens twice in {{duty_min}} minutes, the channel was open for 20 s of 120. By equation [(9)](#eq-duty) its occupancy is 17 %.
- An aircraft far away stands 8 dB over the noise. That is under {{open_db}} dB, so its calls are not in the log, although you may
  well understand them by ear. The voice takes up a few kilohertz, one bin takes about {{default_rbw_khz}} kHz, and your ear is better than a threshold.

The last point is worth remembering. A panel that shows nothing does not prove that nobody is there. It says that nobody was
strong enough for its rule. If you wait for one distant station, put the dial on its channel and listen.

## The sky

Aircraft send where they are, and [Schäfer et al., 2014](#ref-schafer2014) showed how much a network of simple receivers can learn from it. For one antenna
a flat map is enough. With the latitude $\varphi$ and the longitude $\lambda$ in degrees, and the middle of all aircraft heard at $(\varphi_0, \lambda_0)$, a place on the map in kilometres is

$$
x = 111.2\,(\lambda - \lambda_0)\cos\varphi_0 \qquad y = 111.2\,(\varphi - \varphi_0)
$$
<a id="eq-map"></a>

The middle is that of the aircraft, not of your radio. The page does not know where the radio stands, and does not ask. How far it can hear depends on the curve of the
Earth. With the heights of the antenna and the aircraft in metres, the distance in kilometres is about

$$
d \approx 4.12\left(\sqrt{h_1} + \sqrt{h_2}\right)
$$
<a id="eq-horizon"></a>

An antenna at 10 m reaches an aircraft at 10 km from about 425 km, if nothing stands in the way. A house or a hill
takes more off that than any amplifier brings.

A message takes 120 µs, much less than a look. By equation [(2)](#eq-part) only a strong one is seen in the spectrum at all. The aircraft in the list do not come from looks, though:
the decoder reads every sample.

## Pictures and decoders

The panels show who transmits, where and for how long. They decode no Wi-Fi and no phone call; what
a thermometer, a door contact or an [aircraft](protocol:mode-s) sends is read by the
[protocol records](feature:device-protocols). What the [band views](feature:band-views) do and do not do is on their page.

## A band is a short script

A band is one file, `bands/<id>.rhai`. [Rhai](https://rhai.rs) is a small language made to be
embedded; a script's last value is a map that says what the band is. Three keys are enough:

```rhai
// The least a band can be: a name, a frequency and a receiver. Everything left out follows from them.
#{ label: "CB radio", mhz: 27.205, mode: "am" }
```

Everything left out follows a convention: the mode gives the tuning step and the width of a
channel, a plan of channels gives the board. This is a whole band as the radio uses it:

<!-- spec:script -->

## A contract checks it

A contract, [`server/band.schema.json`](file:server/band.schema.json), checks what the script
answers, so a wrong mode or a misspelt key is refused with its name instead of breaking the view.
A script reads no file and no network, and ends after a set number of operations. Every key and its
default is in [`bands/README.md`](file:bands/README.md).

## The frequency finds it

The frequency on the dial leads to the band, and the band brings its receiver, its decoders and its
panels. The closest hold wins: a channel, then a part, then the whole band. The way is drawn
under the band's name in five steps: frequency, module, receiver, decoder, view. Point at a step and it says
what it did; press it to go elsewhere, change the script, take the band's receiver, see what was decoded or
turn to the next panel.

A link may name a band, as in [`?module=ads-b`](site:app/?module=ads-b), or give only a frequency, as in
[`?f=125&listen=121.5`](site:app/?f=125&listen=121.5); the band fills in the rest. The rules are in
[`bands/README.md`](file:bands/README.md).

## Add a panel

A panel is one file, `src/panels/<name>.js`: a title and a function that paints what it is given. A
card beside the dial is the same in `src/cards/`. Being in the folder puts it in the page; add its
name to the contract, and any band can ask for it. What a panel is given, and the parts panels
share, are at the top of [`src/panels/kit.js`](file:src/panels/kit.js).

A panel may also ask for something outside. The map of the aircraft gets its ground from OpenFreeMap's server
when it is opened; without it the aircraft stand on an empty map, and the sky panel needs nothing.

## Change one now

Where no module has the frequency, **Write a module** starts one that already works there. It stays in this
browser, stands in the list with the others, and wins over a shipped band that holds the frequency no closer.
Its script can be saved to a file and opened elsewhere; an address never carries one.

Open a band in [the radio](site:app/?f=446.100&sr=2&m=nfm) and press **Edit this view**. The same
interpreter, compiled to WebAssembly, runs in the page: it names the line that is wrong, shows your
version as soon as you apply it and keeps it in your browser until you reset it. To give a band to
everybody, add the file and run `node scripts/bands.mjs`; the radio, its
[HTTP API](operation:get-api-bands), the [agent tool](tool:presets) and this page read the result.

## Limits

- The equations take the noise as even over the span and unchanged in time. Near a strong station, or beside a power supply, it is neither.
- A signal is measured from the noise around it, not from one number for the whole picture. The floor is a curve: at each place a low rank of the levels nearby, raised to the mean of the noise. It holds until
  signals fill most of what is nearby. A signal as wide as that, such as Wi-Fi across the whole view, lifts the curve under itself and is shown weaker than it is. Each place looks at a quarter of the view, an eighth to either side
  (the default of algoglyph's `FloorRules`, taken in [native/spectrum.rs](file:native/spectrum.rs)), so the curve is free of such a signal only from an eighth of the view beside its edge.
- The second lab treats a carrier as if it stood in the middle of a bin. Between two bins it is weaker.
- Bursts are taken as independent. A sender that repeats itself in step with the looks can be missed for a long time.
- Nothing here says who somebody is. A channel has the name its plan gives it, and anybody can transmit there.
- How often each band is really in use has not been measured for this article. The figures in the text are examples.

## Conclusion

A band's view is a choice of panels, and that choice fits in a few lines. What the panels say rests on three decisions: how often to look, how high to put the threshold
and how long to wait. Each has a price that can be calculated. Looks miss short bursts, a high threshold misses weak stations, and a long wait joins what was apart. waveglass
chooses so that what it writes down was really there, and accepts that something may be missing. For what must not be missed there are decoders, which read every sample.

Next: [how the samples get to the page](guide:architecture), or [what gain does to the noise](guide:hardware).

## References

<!-- references:begin -->
1. <a id="ref-marcum1960"></a>J. Marcum: [A statistical theory of target detection by pulsed radar](https://doi.org/10.1109/TIT.1960.1057560). *IRE Transactions on Information Theory* 6(2), 59-267, 1960.
2. <a id="ref-urkowitz1967"></a>H. Urkowitz: [Energy detection of unknown deterministic signals](https://doi.org/10.1109/PROC.1967.5573). *Proceedings of the IEEE* 55(4), 523-531, 1967.
3. <a id="ref-yucek2009"></a>T. Yucek, H. Arslan: [A survey of spectrum sensing algorithms for cognitive radio applications](https://doi.org/10.1109/SURV.2009.090109). *IEEE Communications Surveys & Tutorials* 11(1), 116-130, 2009.
4. <a id="ref-welch1967"></a>P. Welch: [The use of fast Fourier transform for the estimation of power spectra: A method based on time averaging over short, modified periodograms](https://doi.org/10.1109/TAU.1967.1161901). *IEEE Transactions on Audio and Electroacoustics* 15(2), 70-73, 1967.
5. <a id="ref-schafer2014"></a>M. Schäfer, M. Strohmeier, V. Lenders, I. Martinovic, M. Wilhelm: [Bringing up OpenSky: A large-scale ADS-B sensor network for research](https://doi.org/10.1109/IPSN.2014.6846743). *Proceedings of the 13th International Symposium on Information Processing in Sensor Networks* 83-94, 2014.
<!-- references:end -->
