# Bands

One file is one band: `bands/<id>.rhai`. Its last expression is a map that says what the band is and
what its view shows. `node scripts/bands.mjs` evaluates every file, checks it against
[`server/band.schema.json`](../server/band.schema.json) and writes `server/bands.json`, which the
radio, the MCP server, the site and the tests read. Nothing else lists the bands.

The shortest band that works:

```rhai
#{ label: "CB radio", mhz: 27.205, mode: "am" }
```

Everything left out follows a convention:

| Key | What it is | Left out |
| --- | --- | --- |
| `label` | the name in the list | required |
| `mhz` | the centre the radio tunes to | required |
| `mode` | what receives it: the short name (`wfm`, `nfm`, `am`, `usb`, `lsb`) or the id of a [receiver](../docs/reference.md#receivers); `waveglass.profile.analysis.spectrum` for a band only looked at | required |
| `hear` | for a band only looked at: what **Listen anyway** receives it with | none |
| `kind` | the branch of the tree it stands in, a kind of [`allocations/uses.rhai`](../allocations/uses.rhai) | that of the plan's use with the nearest limits |
| `about` | one or two sentences for the view | none |
| `step` | the tuning step, Hz | the receiver's: 100 kHz in WFM, 12.5 kHz in NFM, 25 kHz in AM, 100 Hz in SSB |
| `rate` | the span to open, Hz | 8 MHz |
| `width` | how wide one signal is, Hz | what the profile says a signal occupies: 220 kHz in WFM, 12.5 kHz in NFM, 10 kHz in AM, 2.8 kHz in SSB |
| `plan` | the band's channels, `[#{ name, mhz, about?, width? }]`, `width` in Hz where one differs from the band's | none: what is heard makes its own |
| `parts` | named parts of the band, drawn over the spectrum | none |
| `panels` | the panels of the view, first one open | `stations` for `wfm`; with a plan `channels`, `activity`, `log`; else `activity`, `log`; `found` joins them everywhere |
| `audible` | whether there is anything to hear | `true`; `false` puts the band's pulse in place of the listening controls |
| `card` | the card beside the dial: `station`, `channel` or `traffic` | `traffic` when not audible, `station` for `wfm`, else `channel` |
| `start` | where the dial lands when the band opens, MHz | nowhere: the band is looked at |
| `gain` | dB for the gain stages the band needs, by their ids in [`drivers/`](../drivers/): `#{ lna: 32, vga: 50, tuner: 100 }` | the gain stays as it is |
| `stay` | how long a scan stays on one that never stops, seconds | 8 for `wfm`, 30 otherwise |

The list in the radio is a tree ([how it works](../docs/tree.md); `src/tree.js`, `src/band-tree.js`): kinds by the
alphabet, in each its bands and the uses of the frequency plan. Each band stands with its limits in MHz, taken from `plan` and `parts` (from `mhz` when it has
neither), and with what one does there: listen in its mode, read `data` (a view with the `devices`
panel) or `view` the spectrum. A band the chosen radio does not receive carries a crossed circle. Where the radio
looks, a number says how many signals stand in the band; a band out of view gets none, because
nobody looked.

The `gain` is set when you open the band, by a click, a link or the dial, within what the radio offers: more
than it has means its most, and a stage it has not is left out. The sliders show it and change it, a gain in
the link wins, and when you go to a band without a `gain`, what stood before comes back, also after the page
is loaded again, unless you moved the slider. On a shared radio that another page left in such a band, the gain
the radio starts with comes back: what stood before is known to that page alone
([`src/band-gain.js`](../src/band-gain.js)). It names stages only: no band switches an amplifier or a bias tee.

A script has the whole of [Rhai](https://rhai.rs) and three helpers: `channels(#{ from, to, step,
first, prefix })` for a raster, `channel(name, mhz)` and `segment(from, to, name)`. It has no files,
no network and no clock, and it ends after a million operations.

The panels are components, each in a file of its own under `src/panels/`, and any band may use any
of them: `stations`, `channels`, `activity`, `log`, `found`, `occupancy`, `density`, `devices`, `sky`,
`map`, `constellation`. `devices`, `sky` and `map` show what the decoders read from the samples, and
`constellation` the points of a receiver of symbols, which brings it to any view by itself; the others stand on
the spectrum. The cards beside the dial live the same way under `src/cards/`.

Three examples to start from, each a whole file to copy:

| Example | Copy it to | What it is |
|---|---|---|
| [`examples/bands/cb-radio.rhai`](../examples/bands/cb-radio.rhai) | `bands/` | a band of three keys, in place of the shipped CB radio |
| [`examples/panels/loudest.js`](../examples/panels/loudest.js) | `src/panels/` | a panel: the strongest transmissions heard, each with a bar |
| [`examples/cards/last-call.js`](../examples/cards/last-call.js) | `src/cards/` | a card: who was heard last, and when |

A panel or a card then needs its name in `server/band.schema.json`, and a band that asks for it. Run
`node scripts/bands.mjs`, `node scripts/routes.mjs` and `node scripts/build.mjs`: the build names every
new word that has no Czech one in `i18n/cs.json`, and every one there nothing says any more. The words of
these examples are in [`examples/cs.json`](../examples/cs.json). `node test/examples.cjs` does all of this
in a copy of the repository and looks at the page in a browser.

Two more things come from the plan alone. A channel with an `about` is a preset: it gets a button in
the tuning bar and a key, Shift+1 to Shift+9. The scan walks from the lowest to the highest of
`plan` and `parts`, one window after another when the band is wider than the radio sees at once.

## A band is a module

A frequency leads to a module: the band's record, with its receiver, its decoders, its card and its
panels ([`src/modules.js`](../src/modules.js), ADR 0029). The receiver has no say in which one, so
121.5 MHz is the airband in NFM too, and the page offers its receiver, AM. The order is:

1. the module the address names, `?module=airband`, until the step **Module** is pressed;
2. the band you opened, until the dial leaves it;
3. the closest hold on the frequency: a channel of `plan`, then one of `parts`, then the span between
   them. A script comes before a band made from the frequency plan;
4. a script whose centre is in view.

The steps under the band's name (frequency, module, receiver, decoder, view) show it, and each says why
when you point at it. A link needs only what differs from the module:
`?f=125&listen=121.5` takes the receiver and the step from the airband, and `?module=ads-b` opens it
where it lies. A value the link does carry wins. One
exception: in a band that is only read, such as ADS-B, a centre or a rate from which its decoder reads nothing is
moved to the nearest that works ([`src/carrier.js`](../src/carrier.js)).

The decoders are the records of [`protocols/`](../protocols/README.md) sent within the band; nobody
lists them. A panel that shows readings (`devices`, `sky`, `map`) needs one of them, and the build
refuses a script that asks for such a panel where nothing could fill it.

A program asks the same at `/api/module?mhz=121.5`, an agent with the tool `module`.
[`examples/module.mjs`](../examples/module.mjs) asks a running server and prints a line for each frequency.

**New module** in that editor writes one of your own (id `own-<label>`), kept in the browser, saved to and
opened from a `.rhai` file. It is asked before the shipped ones, so it wins a tie.
A kept script that does not run stops neither the page nor the others: the page says how many there are, and
the editor lists each with what is wrong, to be mended or deleted. A script the page cannot show is not kept.

To try a change without a build, open the band in the radio and press **Edit this view**: the same
interpreter runs in the page, says what is wrong and on which line, and keeps your version in your
browser until you reset it.
