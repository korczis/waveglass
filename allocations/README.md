# Frequency plans

What each frequency is for, as the regulator says it. One folder a country; today `cz/`, the Czech
Republic.

| File | What it is |
|---|---|
| `cz/spektrum.zip` | the archive as the Czech Telecommunication Office publishes it, 27 tables in CSV |
| `cz/source.json` | whose data it is, where it comes from, on what terms, and the day it was read |
| `uses.rhai` | what each use is to somebody with a receiver: its kind, whether and where it is heard, its view |
| `../server/allocations/cz.json` | what comes out; made, never edited |

## How it is made

```sh
curl -sSLo allocations/cz/spektrum.zip https://spektrum.ctu.gov.cz/export/csv-zip
cargo run --release --manifest-path native/allocations/Cargo.toml            # write the plan
cargo run --release --manifest-path native/allocations/Cargo.toml -- --check # is it what the archive says?
```

The converter ([`native/allocations`](../native/allocations/lib.rs)) refuses an archive with a table or a
column missing, a row that names something that is not there, a name missing in one language, a piece
that runs backwards, and a hole in the plan. A use nobody has put into a kind in `uses.rhai` is refused by
its number, so a new one cannot arrive unnoticed.

Where the source contradicts itself, the converter decides in one way and writes it under `corrected`.
Today that is one block that runs into the next (22.55 to 23.55 GHz ends at 23.15), one channel that
begins inside the one before (television channel 33 begins at 566 MHz, not at 556) and eight empty rows
between 40.5 and 42.5 GHz.

## What it says

- **`blocks`** lie end to end: every frequency has exactly one. Each names the services it is given to;
  `primary` is `false` for a service that must accept interference, and `null` where the source is silent.
- **`places`** are where a use is: from, to, the use, and the general licence if one covers it. Neighbouring
  pieces of one use are joined, which neither gains nor loses a hertz (proven in
  `proofs/Waveglass/Allocations.lean`).
- **`channels`** are the ones the regulator numbers in a remark beside a use: blocks 5A to 12D of digital radio,
  television channels 21 to 48, and channels of the waterways. Each has its limits, its use and its name.
- **`steps`** say how far apart the channels of a use stand, where a remark gives one spacing. Of several it is
  the smallest, if the others are multiples of it; anything less plain is left out.
- **`digest`** changes when the content changes, not with the day of the export.

## Limits

The plan says what a frequency is given to, not who is on the air now. The regulator's web page is a
simplified presentation, and says so itself; what binds is the plan in the Collection of Laws and the
regulator's own decisions, which its page links. The conditions of each use (power, duty cycle) and the
other notes are not taken over; they stand on that page. Whether and where a use is heard, in `uses.rhai`, is
our own judgement and not the regulator's.

## Add a country

Make `allocations/<country>/` with its archive and `source.json`. The converter reads the tables of the
Czech office (`"format": "ctu/1"`); another layout needs its own reader in Rust that gives the same tables.
