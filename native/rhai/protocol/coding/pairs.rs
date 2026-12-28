//! A symbol is an on-off pair, which covers both ways cheap transmitters send a bit: by the length of the
//! gap (PPM) or of the pulse (PWM). The proof over this reader is proofs/Waveglass/Decoder.lean, that of
//! its rows proofs/Waveglass/Framing.lean, that of its splinters and its unit proofs/Waveglass/Splinter.lean.
use super::super::pair;
use super::Air;
use serde_json::Value;

/// How far the gap of a mark may be off, at most, whatever a record allows its bits. A sender counts that gap by its
/// own clock, and it is many units long, so what a receiver does to the edges of a pulse is nothing beside it.
const MARK_GAP: f64 = 0.25;

/// How many pulses of a burst have to be alike before their length is taken for its unit.
const ALIKE: usize = 3;
/// A burst that loses more than one run in so many to its splinters was not broken by noise: it is a device with
/// shorter times than this record's, and joining those would make a burst nobody sent.
const BROKEN: usize = 4;

/// How a record's bits stand on the air.
pub(in super::super) struct Line {
    zero: [f64; 2],
    one: [f64; 2],
    mark: [f64; 2],
    tolerance: f64,
    unit: Option<[f64; 2]>,
    // gap-first coding (first = "gap"): a bit is the gap before its pulse, not the pulse then the
    // gap. Chips like the Holtek HT12E and HT6P20 key this way. The reader is the same one run later.
    gap_first: bool,
}

/// What a pulse and the gap after it are.
#[derive(PartialEq, Clone, Copy)]
enum Symbol {
    Zero,
    One,
    Mark,
    None,
}

impl Line {
    pub(super) fn of(record: &Value) -> Line {
        let l = &record["line"];
        Line {
            zero: pair(&l["zero"]),
            one: pair(&l["one"]),
            mark: pair(&l["mark"]),
            tolerance: l["tolerance"].as_f64().unwrap_or(0.25),
            unit: l["unit"].is_array().then(|| pair(&l["unit"])),
            gap_first: l["first"].as_str() == Some("gap"),
        }
    }
    /// The shortest pulse and the shortest gap that are any symbol's of this record, at the fastest clock
    /// it allows and at the edge of its tolerance.
    fn least(&self) -> [f64; 2] {
        let fastest = self.unit.map_or(1.0, |[low, _]| low) * (1.0 - self.tolerance);
        let of = |i: usize| [self.zero[i], self.one[i], self.mark[i]].into_iter().filter(|x| *x > 0.0).fold(f64::INFINITY, f64::min) * fastest;
        if self.gap_first { [of(1), of(0)] } else { [of(0), of(1)] }
    }
    /// The burst without its splinters. Noise in a gap that stays over the cut for a moment is a pulse too
    /// short for any symbol, and it breaks the gap in two; a pulse is broken the same way. Such a run and
    /// the one after it are given back to the one before (proofs/Waveglass/Splinter.lean).
    fn whole(&self, runs: &[f64]) -> Vec<f64> {
        let least = self.least();
        let mut out: Vec<f64> = Vec::with_capacity(runs.len());
        let mut given = false; // whether the run before this one was given back
        for (i, r) in runs.iter().enumerate() {
            match out.last_mut() {
                Some(before) if given || *r < least[i % 2] => {
                    *before += r;
                    given = !given;
                }
                _ => out.push(*r),
            }
        }
        out
    }
    /// One time unit in microseconds. A transmitter clocked by a resistor states its times as
    /// multiples of a unit nobody knows beforehand: the shortest pulses of the burst are one unit. The
    /// shortest that are alike: a single one is noise where three agree on another length.
    fn unit(&self, runs: &[f64]) -> Option<f64> {
        let Some([low, high]) = self.unit else { return Some(1.0) };
        let mut on: Vec<f64> = runs.iter().step_by(2).copied().collect();
        on.sort_by(f64::total_cmp);
        let alike = |s: &[f64]| s[ALIKE - 1] < s[0] * 1.6;
        let shortest = on.windows(ALIKE).find(|s| alike(s)).map_or(*on.first()?, |s| s[0]);
        let (sum, n) = on.iter().filter(|r| (shortest..shortest * 1.6).contains(*r)).fold((0.0, 0), |(s, n), r| (s + r, n + 1));
        let unit = sum / f64::from(n.max(1));
        (unit >= low && unit <= high).then_some(unit)
    }
    /// The symbol of a pulse and the gap after it; the burst's last pulse has no gap.
    fn symbol(&self, on: f64, off: Option<f64>, unit: f64) -> Symbol {
        let near = |x: f64, want: f64| (x - want * unit).abs() <= want * unit * self.tolerance;
        let is = |s: [f64; 2]| near(on, s[0]) && off.map_or(true, |x| near(x, s[1]));
        match off {
            Some(x) if near(on, self.mark[0]) && (x - self.mark[1] * unit).abs() <= self.mark[1] * unit * self.tolerance.min(MARK_GAP) => Symbol::Mark,
            // without its gap only a pulse of a length of its own is a bit
            None if self.zero[0] == self.one[0] => Symbol::None,
            _ if is(self.zero) => Symbol::Zero,
            _ if is(self.one) => Symbol::One,
            _ => Symbol::None,
        }
    }
    /// Whether this pair is a pulse and a gap that the bits of this record have, put together as none of them has.
    /// Whoever sent the row then keys it another way. A click has neither length and only ends the row it fell into.
    fn goes_on(&self, on: f64, off: Option<f64>, unit: f64) -> bool {
        let a_bits = |x: f64, k: usize| [self.zero, self.one].iter().any(|s| (x - s[k] * unit).abs() <= s[k] * unit * self.tolerance);
        a_bits(on, 0) && off.is_some_and(|x| a_bits(x, 1))
    }
    /// Whether this pair stands where this record has its mark and is another device's: the pulse of the mark,
    /// then a gap longer than any bit's and shorter than the mark's. A longer one is the silence between two rows,
    /// which some senders put after a row's closing pulse, and the last gap of a burst is that of the air.
    fn other_mark(&self, on: f64, off: Option<f64>, unit: f64, last: bool) -> bool {
        let pulse = (on - self.mark[0] * unit).abs() <= self.mark[0] * unit * self.tolerance;
        let longest = self.zero[1].max(self.one[1]) * (1.0 + self.tolerance);
        !last && pulse && off.is_some_and(|x| x > longest * unit && x < self.mark[1] * unit)
    }
    /// The rows of a burst: what stands between two marks, or a mark and an end, and is all bits. A record
    /// without a mark has its rows apart by a gap no bit has. `lead` is how many ones may stand before the
    /// `bits`; they are taken off, so a preamble that lost its first pulse is no other frame.
    pub(super) fn rows(&self, runs: &[f64], bits: usize, lead: Option<[usize; 2]>, tail: usize) -> Vec<Vec<bool>> {
        let marked = self.mark[0] > 0.0;
        let mended = self.whole(runs);
        let runs = if (runs.len() - mended.len()) * BROKEN > runs.len() { runs } else { &mended[..] };
        let Some(unit) = self.unit(runs) else { return Vec::new() };
        let mut rows = Vec::new();
        let mut row = Vec::new();
        let mut foreign = false; // the row holds a pulse that is no bit of this record: none of it is read
        // gap-first: skip the burst's opening sync pulse and read (gap, pulse) pairs, which the
        // record states in that order; the pilot and the next sync then form one mark pair. unit()
        // above still measured the original runs, so the sync pulse counted.
        let start = usize::from(self.gap_first);
        let pairs = runs.get(start..).unwrap_or(&[]);
        let last = pairs.len().div_ceil(2).saturating_sub(1);
        for (i, p) in pairs.chunks(2).enumerate() {
            if !self.gap_first && marked && p.len() == 1 && row.len() == bits {
                break; // the pulse that closes the last row, not one bit more
            }
            match self.symbol(p[0], p.get(1).copied(), unit) {
                Symbol::Zero => row.push(false),
                Symbol::One => row.push(true),
                Symbol::None if marked && !self.gap_first && self.goes_on(p[0], p.get(1).copied(), unit) => foreign = true,
                other => {
                    foreign |= other == Symbol::None && marked && !self.gap_first && self.other_mark(p[0], p.get(1).copied(), unit, i == last);
                    // a last bit whose gap ran into the silence after the burst is still a bit
                    // (pulse-first only; a gap-first word ends on a whole pulse-gap-… pair)
                    if other == Symbol::None && !self.gap_first && (row.len() + 1 == bits || tail > 0 || !marked) && self.zero[0] != self.one[0] {
                        match self.symbol(p[0], None, unit) {
                            Symbol::Zero => row.push(false),
                            Symbol::One => row.push(true),
                            _ => {}
                        }
                    }
                    let done = std::mem::take(&mut row);
                    if !std::mem::take(&mut foreign) {
                        rows.push(done);
                    }
                }
            }
        }
        if !foreign {
            rows.push(row);
        }
        // the preamble is ones up to the first zero, which the frame begins with; some makes send more after
        // the frame, and nobody here knows what that says
        rows.iter()
            .filter_map(|r| {
                let ones = lead.map_or(0, |_| r.iter().take_while(|b| **b).count());
                let known = lead.is_none_or(|[least, most]| (least..=most).contains(&ones));
                (known && (bits..=bits + tail).contains(&(r.len() - ones))).then(|| r[ones..ones + bits].to_vec())
            })
            .collect()
    }
    /// The burst these bits are on the air, the inverse of `rows`: `lead` ones before a row without a mark,
    /// `repeats` rows between marks.
    pub(super) fn air(&self, bits: &[bool], lead: usize, repeats: u64) -> Air {
        let unit = self.unit.map_or(1.0, |[low, high]| (low * high).sqrt());
        let mut runs: Vec<f64> = Vec::new();
        let u = |x: f64| (x * unit).round();
        if self.gap_first {
            // a leading sync pulse, then (gap, pulse) for each bit, then the pilot that closes the row.
            // The mark is stated as [pilot, sync], so between two rows the pilot and the next sync are
            // one mark pair, and the burst's opening sync is the one run the reader skips.
            for _ in 0..repeats {
                runs.push(u(self.mark[1]));
                for b in bits {
                    let s = if *b { self.one } else { self.zero };
                    runs.push(u(s[0]));
                    runs.push(u(s[1]));
                }
                runs.push(u(self.mark[0]));
            }
            runs.pop(); // the pilot after the last row is the silence of the air, no run
        } else if self.mark[0] == 0.0 {
            // one row and nothing around it: its last gap is the silence of the air
            for b in std::iter::repeat(&true).take(lead).chain(bits) {
                runs.extend((if *b { self.one } else { self.zero }).map(u));
            }
            runs.pop();
        } else {
            for _ in 0..repeats {
                runs.extend(self.mark.map(u));
                for b in bits {
                    runs.extend((if *b { self.one } else { self.zero }).map(u));
                }
            }
            runs.extend(self.mark.map(u)); // the last row ends as every other does; its silence is no run
            runs.pop();
        }
        // a gap-first word opens on a sync pulse alone, any other on whole symbols: a mark, or the lead
        let before = if self.mark[0] == 0.0 { lead } else { 1 };
        let (first, row) = (if self.gap_first { 1 } else { 2 * before }, 2 * (bits.len() + before));
        let at = (0..=bits.len()).map(|i| runs.iter().take(first + 2 * i).sum()).collect();
        Air { rows: (0..repeats as usize).map(|r| r * row).collect(), row: row.min(runs.len()), at, runs }
    }
}

#[cfg(test)]
mod tests {
    use super::super::super::samples::{gapfob, heard, remote, sent, switch, thermometer};
    use super::Line;
    use serde_json::{json, Value};

    /// Numbers by chance, the same in every run.
    struct Chance(u64);
    impl Chance {
        fn below(&mut self, n: u64) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 >> 11) % n
        }
    }
    /// Every device of these tests that reads pairs, with a value it sends.
    fn devices() -> [(Value, Value); 4] {
        let hot = json!({ "ok": true, "temperature": -1.2, "channel": 3 });
        [(remote(), json!({ "id": 165 })), (gapfob(), json!({ "id": 163 })), (switch(), json!({ "id": 165 })), (thermometer(), hot)]
    }
    /// The burst with one run in `every` broken by up to two splinters, too short for this line, where there is room.
    fn broken(line: &Line, runs: &[f64], every: usize, chance: &mut Chance) -> Vec<f64> {
        let least = line.least();
        let mut out = Vec::new();
        for (i, r) in runs.iter().enumerate() {
            let (own, other) = (least[i % 2].ceil(), least[1 - i % 2].ceil());
            let mut left = *r;
            for _ in 0..if (i + 1) % every == 0 { chance.below(3) } else { 0 } {
                // a first piece long enough, a splinter, and something after it
                let splinter = 1.0 + chance.below(other as u64 - 1) as f64;
                if left - own - splinter >= 1.0 {
                    let first = own + chance.below((left - own - splinter) as u64) as f64;
                    out.extend([first, splinter]);
                    left -= first + splinter;
                    // the last piece may be of any length; one that breaks again starts long enough
                    if left <= own {
                        break;
                    }
                }
            }
            out.push(left);
        }
        out
    }

    #[test]
    fn a_burst_full_of_splinters_is_the_burst_that_was_sent() {
        let mut chance = Chance(7);
        for (r, v) in devices() {
            let (line, runs) = (Line::of(&r), sent(&r, v.clone()));
            assert_eq!(line.whole(&runs), runs, "a clean burst is not touched");
            for _ in 0..500 {
                let received = broken(&line, &runs, 1, &mut chance);
                let mended = line.whole(&received);
                let same = mended.len() == runs.len() && mended.iter().zip(&runs).all(|(a, b)| (a - b).abs() < 1e-6);
                assert!(same, "{}: {received:?}", r["id"]);
            }
            // broken here and there it is read as it was sent
            let received = broken(&line, &runs, 20, &mut chance);
            assert!(received.len() > runs.len());
            assert_eq!(heard(&r, &received), heard(&r, &runs), "{}: {received:?}", r["id"]);
        }
        assert_eq!(Line::of(&remote()).whole(&[]), Vec::<f64>::new());
    }

    #[test]
    fn a_burst_of_shorter_times_is_not_joined_into_one_of_longer() {
        // the remote's own burst, each of its pulses and gaps cut in three by another device's short ones
        let runs = sent(&remote(), json!({ "id": 165 }));
        let other: Vec<f64> = runs.iter().flat_map(|r| [r - 100.0, 40.0, 60.0]).collect();
        assert_eq!(Line::of(&remote()).whole(&other).len(), runs.len(), "it could be joined");
        assert_eq!(heard(&remote(), &other), json!([]));
    }

    #[test]
    fn no_time_a_symbol_may_take_is_a_splinter() {
        for (r, v) in devices() {
            let (line, runs) = (Line::of(&r), sent(&r, v));
            // the encoder's clock is the middle one: from there to the fastest, and to the edge of the tolerance
            let fastest = line.unit.map_or(1.0, |[low, high]| low / (low * high).sqrt());
            let least: Vec<f64> = runs.iter().map(|x| x * fastest * (1.0 - line.tolerance) * 1.01).collect();
            assert_eq!(line.whole(&least), least, "{}", r["id"]);
        }
    }

    #[test]
    fn the_unit_is_a_length_that_three_pulses_share() {
        let line = Line::of(&remote());
        let on = |pulses: &[f64]| pulses.iter().flat_map(|p| [*p, 900.0]).collect::<Vec<f64>>();
        assert_eq!(line.unit(&on(&[300.0, 310.0, 900.0, 290.0, 900.0])), Some(300.0));
        // one pulse, and two, that noise made shorter than the record's symbols but not too short for them
        assert_eq!(line.unit(&on(&[300.0, 310.0, 170.0, 900.0, 290.0])), Some(300.0));
        assert_eq!(line.unit(&on(&[300.0, 310.0, 170.0, 165.0, 290.0])), Some(300.0));
        // where no three are alike the shortest is the unit, as before
        assert_eq!(line.unit(&on(&[300.0, 900.0])), Some(300.0));
        assert_eq!((line.unit(&on(&[100.0, 101.0, 102.0])), line.unit(&on(&[700.0, 700.0, 700.0])), line.unit(&[])), (None, None, None));
        assert_eq!(Line::of(&thermometer()).unit(&on(&[500.0])), Some(1.0), "a clock that is known is not measured");
    }

    #[test]
    fn one_splinter_does_not_spoil_a_press() {
        let mut runs = sent(&remote(), json!({ "id": 165 }));
        let pause = runs[1];
        runs.splice(1..2, [pause - 1000.0, 60.0, 940.0]);
        assert_eq!(heard(&remote(), &runs)[0]["count"], 4, "it lies in the pause before the first word");
        // one as long as a pulse of the fastest clock cannot be told from a pulse: its word is lost, the others are not
        let mut runs = sent(&remote(), json!({ "id": 165 }));
        assert_eq!(runs[5], 900.0, "the gap of a zero");
        runs.splice(5..6, [400.0, 150.0, 350.0]);
        assert_eq!(heard(&remote(), &runs)[0]["count"], 3);
    }

    #[test]
    fn a_gap_first_record_reads_the_air() {
        // a bit keyed gap-before-pulse round-trips, at any clock the resistor sets
        let sky = sent(&gapfob(), json!({ "id": 163 }));
        for clock in [0.6, 1.0, 1.9] {
            let runs: Vec<f64> = sky.iter().map(|r| r * clock).collect();
            assert_eq!(heard(&gapfob(), &runs)[0]["raw"], "a3", "gap-first at a clock {clock} times the usual");
        }
        // reading the same gap-first burst as if it were pulse-first finds nothing: the shift is real
        let mut pulse = gapfob();
        pulse["line"]["first"] = json!("pulse");
        assert_eq!(heard(&pulse, &sky), json!([]), "a gap-first burst is no pulse-first reading");
        // the radio's runs always open on a pulse, so a lost sync drops the sync and the first gap
        // (sky[2..]); the opening word is then unframed, but a3 still reads from the later rows
        let clipped: Vec<f64> = sky[2..].to_vec();
        assert_eq!(heard(&gapfob(), &clipped)[0]["raw"], "a3", "a clipped opening still reads the later rows");
    }

    #[test]
    fn bits_after_the_frame_are_left_out() {
        let mut long = remote();
        long["frame"]["tail"] = json!(2);
        let row = 2 * 9;
        let runs = sent(&remote(), json!({ "id": 165 }));
        let more: Vec<f64> = runs[..4 * row].chunks(row).flat_map(|r| [r, &r[2..6]].concat()).chain(runs[4 * row..].to_vec()).collect();
        assert_eq!((heard(&remote(), &more), &heard(&long, &more)[0]["raw"], &heard(&long, &runs)[0]["count"]), (json!([]), &json!("a5"), &json!(4)));
    }

    #[test]
    fn a_row_that_goes_on_in_another_keying_is_not_read_up_to_there() {
        // a tag that keys its bits alike and sends short pulses after them is another device
        let row = 2 * 9;
        let runs = sent(&remote(), json!({ "id": 165 }));
        let short = 300.0; // one unit of its clock, as `sent` keys it
        let tag = |at: usize| -> Vec<f64> {
            let rows = runs[..4 * row].chunks(row).flat_map(|r| [&r[..at], &[short; 4], &r[at..]].concat());
            rows.chain(runs[4 * row..].to_vec()).collect()
        };
        assert_eq!(heard(&remote(), &tag(row)), json!([]), "behind the bits");
        assert_eq!(heard(&remote(), &tag(2)), json!([]), "before them");
        // one row that a click fell into costs that row and no other
        let hurt = [&runs[..row], &[short, short], &runs[row..]].concat();
        assert_eq!(heard(&remote(), &hurt)[0]["count"], 3);
        // a click after its last bit ends a row that was whole already: of neither length, it is nobody's keying
        let mut strict = remote();
        strict["line"]["tolerance"] = json!(0.25);
        let after = [&runs[..row], &[200.0, 2037.0], &runs[row..]].concat();
        assert_eq!(heard(&strict, &after)[0]["count"], 4);
    }

    #[test]
    fn rows_apart_by_another_gap_are_another_device() {
        // an alarm that keys the same bits and leaves 17 units between its rows, not 31
        let row = 2 * 9;
        let runs = sent(&remote(), json!({ "id": 165 }));
        let apart = |units: f64| -> Vec<f64> { runs.iter().enumerate().map(|(i, r)| if i % row == 1 { units * 300.0 } else { *r }).collect() };
        assert_eq!(heard(&remote(), &apart(17.0)), json!([]));
        assert_eq!(heard(&remote(), &apart(31.0 * 0.8))[0]["count"], 4, "a clock a little off is still its own");
        // a record that is generous with its bits is not with its mark: 22 units for 31 are another device's
        let mut wide = remote();
        wide["line"]["tolerance"] = json!(0.35);
        assert_eq!((heard(&wide, &apart(22.0)), &heard(&wide, &apart(24.0))[0]["count"]), (json!([]), &json!(4)));
        // the last gap is the silence after the burst, whatever its length
        let quiet = [&runs[..], &[17.0 * 300.0]].concat();
        assert_eq!(heard(&remote(), &quiet)[0]["count"], 4);
    }

    #[test]
    fn a_last_bit_without_its_gap_is_still_a_bit() {
        let zero = sent(&remote(), json!({ "id": 164 }));
        assert_eq!(heard(&remote(), &zero[..zero.len() - 2])[0]["count"], 4, "a zero that is last");
        let quiet = [&zero[..zero.len() - 2], &[90000.0]].concat();
        assert_eq!(heard(&remote(), &quiet)[0]["count"], 4, "and the silence after it");
        let mut runs = sent(&remote(), json!({ "id": 165 }));
        assert_eq!(heard(&remote(), &runs)[0]["count"], 4, "the closing pulse is no bit");
        runs.pop(); // the closing pulse, then the last gap
        let whole = heard(&remote(), &runs)[0]["count"].clone();
        runs.pop();
        assert_eq!((whole, &heard(&remote(), &runs)[0]["count"]), (json!(4), &json!(4)));
        let mut long = runs.clone();
        long.push(90000.0); // the silence after the burst, taken for a gap
        assert_eq!(heard(&remote(), &long)[0]["count"], 4);
        *long.iter_mut().rev().nth(1).unwrap() = 1.6 * 300.0; // neither pulse
        assert_eq!(heard(&remote(), &long)[0]["count"], 3);
        *long.iter_mut().rev().nth(1).unwrap() = 2000.0; // no pulse of its at all
        assert_eq!(heard(&remote(), &long)[0]["count"], 3);
    }
}
