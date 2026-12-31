---
schema: adr/v1
id: adr-0036
kind: adr
title: A recording is read in pieces, twice from its beginning to its end
status: proposed
date: 2026-12-30
tags:
  - dsp
  - recordings
provenance:
  origin: authored
---

# ADR 0036: a recording is read in pieces, twice from its beginning to its end

## Context

`waveglass read` and the page took a file whole into memory and refused one over 256 MiB. A minute at 2.4 million
samples a second in cu8 is 288 MB, so an ordinary recording was refused.

Two things need the whole before the first sample is heard. Noise as quiet as the quietest tenth of the recording is
put before it, so that the receiver learns the band. And a line of a Flipper's file that says how to read its pulses
may stand after them.

## Decision

- **One reader, `Reading` in `native/recording.rs`**, for the command and, as wasm, for the page. It says where in the
  file it wants the next piece and takes a piece of any size. The caller reads the file; the reader never does.
- **Two passes.** The first learns how quiet the recording is, or gathers the lines of a `.sub` and refuses what is no
  length. The second hears it. A pipe cannot be read twice, so the command copies it into a temporary file that has no
  name from the start.
- **The memory is bounded.** The levels of up to 2^19 looks of 256 samples are kept one by one, as many as a file of
  256 MiB has, so for every file read before the level is the very same. Of a longer one they are counted in steps less
  than a hundredth apart.
  The receiver of bursts holds at most eight at once, of 1.25 s each, about 8 MB. Measured on 2026-12-30 with cu8 at
  2.4 million samples a second: the command held 16.2 MB at its most for a file of 215 MB (45 s of air) and 16.4 MB for
  one of 3.2 GB (671 s), which it read in 29 s of processor time, 165 s by the clock of a busy machine.
  The page's own reader, its wasm run by Node on Linux x86_64 and not in a browser, held 142.0 MB at its most for
  537 MB (112 s of air, read in 23.0 s) and 139.6 MB for the same 3.2 GB (read in 144.8 s), Node itself included. Its
  67 readings of the longer file, the first at 1 s and the last at 661 s, are those of the command.
- **What has no room in the answer is counted in it** (`left_out`), and devices the receiver let go before the end are
  told under `earlier`. The receiver itself says how many devices it ever heard (`Devices::named`): one whose record
  allows a silence shorter than its own burst is gone before anybody can look.
- **The page has one reading, outside its panels** (`WaveglassReading` in `src/recording.js`). The panels of a band are
  made anew when the dial enters another one, and a reading held by a panel would go on with nobody able to see or stop
  it. A new panel shows the one that stands; where no panel does, a line under the band's name says that a file is read,
  stops it, and leads to the answer or to why there is none. It stands there under a scan and a job too, and while a
  scan moves the radio it keeps to the band the file was given in. Ending the reading at a retune was refused: hours of samples take minutes, and to
  tune meanwhile is ordinary.
- **A file that changed between the passes is refused.** Each pass adds up the bytes, and the sums on the way, so their
  order counts too. The time a file was changed was refused as a sign: the page has none it can trust, and a tool can
  set it back. The sum sees what was read, in the page as in the command.
- **`waveglass-recording/1` stays.** Only fields were added, and only where they have something to say.
- `proofs/Waveglass/Recording.lean` holds that whatever the pieces are, what is cut from them is what is cut from the
  whole, and that nothing is lost between them; that the sum of the pieces is the sum of the whole, and that one byte
  that differs always changes it.

## How the old reader and the new were compared

On 2026-12-30 both were built into one throwaway test, which is not kept: the old one goes with this change. It gave
461 files made by a generator with a fixed seed to each, and compared the answers as text, without the two new fields.

| Files | What they were | Answers |
|-------|----------------|---------|
| 400 | `.sub`: one to five of the records' own examples among noise, under several presets and protocols, two in five with damaged text | 78 valid, 10 ambiguous, 1 partial, 40 no match, 177 unsupported, 94 errors |
| 60 | samples in the five formats at 0.25, 1 and 2.4 MS/s, one to four examples in noise of three strengths, some cut inside a sample | 39 valid, 4 ambiguous, 10 no match, 7 errors |
| 1 | cs8 of 256 MiB, the longest read before | no match |

All 461 answers were the same. It proves nothing about recordings of real devices, which were not at hand. What stays
in the tests is the new reader against itself: pieces of eight sizes, from one byte up, against the whole.

## Consequences

The length of a recording is no limit any more, and the memory it takes has a bound that does not grow with it. The price
is time: the file is read from its beginning to its end twice.

A SigMF recording is not read this way, and both the command and the page say so. `native/replay.rs` hears one whole:
its samples come in parts with gaps between them, each with its own centre, and its answer is another one. Its archives
are the last seconds a radio kept, ten minutes at most.
