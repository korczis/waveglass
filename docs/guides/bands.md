---
title: The bands: a view for each, as a script
description: Why every band has a view of its own, which panels it is put together from, what a panel can and cannot see, and how to write or change a band in a few lines of Rhai.
---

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
The [scan](feature:scan-presets) walks the plan and the parts of the band from the lowest frequency
to the highest.

## What the panels can see

A panel reads the same frames the spectrum is drawn from, {{frame_hz}} a second. A signal that
stands clear of the noise is on the air; what began and ended is one line of the log, with its
length and its strength. A frame looks at a short moment only, so a burst between two looks is
missed, and a length is as exact as the frames are apart.

The panels show who transmits, where and for how long. They decode no Wi-Fi and no phone call; what a
thermometer, a door contact or an [aircraft](protocol:mode-s) sends is read by the
[protocol records](feature:device-protocols). What the [band views](feature:band-views) do and do not do is on
their page.

## A band is a short script

A band is one file, `bands/<id>.rhai`. [Rhai](https://rhai.rs) is a small language made to be
embedded; a script's last value is a map that says what the band is. Three keys are enough:

```rhai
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
