//! A symbol is an on-off pair, which covers both ways cheap transmitters send a bit: by the length of the
//! gap (PPM) or of the pulse (PWM). The proof over this reader is proofs/Waveglass/Decoder.lean, that of
//! its rows proofs/Waveglass/Framing.lean.
use super::super::pair;
use super::Air;
use serde_json::Value;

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
    /// One time unit in microseconds. A transmitter clocked by a resistor states its times as
    /// multiples of a unit nobody knows beforehand: the shortest pulses of the burst are one unit.
    fn unit(&self, runs: &[f64]) -> Option<f64> {
        let Some([low, high]) = self.unit else { return Some(1.0) };
        let on = || runs.iter().step_by(2).copied();
        let shortest = on().fold(f64::INFINITY, f64::min);
        let (sum, n) = on().filter(|r| *r < shortest * 1.6).fold((0.0, 0), |(s, n), r| (s + r, n + 1));
        let unit = sum / f64::from(n.max(1));
        (unit >= low && unit <= high).then_some(unit)
    }
    /// The symbol of a pulse and the gap after it; the burst's last pulse has no gap.
    fn symbol(&self, on: f64, off: Option<f64>, unit: f64) -> Symbol {
        let near = |x: f64, want: f64| (x - want * unit).abs() <= want * unit * self.tolerance;
        let is = |s: [f64; 2]| near(on, s[0]) && off.map_or(true, |x| near(x, s[1]));
        match off {
            Some(_) if is(self.mark) => Symbol::Mark,
            // without its gap only a pulse of a length of its own is a bit
            None if self.zero[0] == self.one[0] => Symbol::None,
            _ if is(self.zero) => Symbol::Zero,
            _ if is(self.one) => Symbol::One,
            _ => Symbol::None,
        }
    }
    /// The rows of a burst: what stands between two marks, or a mark and an end, and is all bits. A record
    /// without a mark has its rows apart by a gap no bit has. `lead` is how many ones may stand before the
    /// `bits`; they are taken off, so a preamble that lost its first pulse is no other frame.
    pub(super) fn rows(&self, runs: &[f64], bits: usize, lead: Option<[usize; 2]>, tail: usize) -> Vec<Vec<bool>> {
        let marked = self.mark[0] > 0.0;
        let Some(unit) = self.unit(runs) else { return Vec::new() };
        let mut rows = Vec::new();
        let mut row = Vec::new();
        // gap-first: skip the burst's opening sync pulse and read (gap, pulse) pairs, which the
        // record states in that order; the pilot and the next sync then form one mark pair. unit()
        // above still measured the original runs, so the sync pulse counted.
        let start = usize::from(self.gap_first);
        for p in runs.get(start..).unwrap_or(&[]).chunks(2) {
            if !self.gap_first && marked && p.len() == 1 && row.len() == bits {
                break; // the pulse that closes the last row, not one bit more
            }
            match self.symbol(p[0], p.get(1).copied(), unit) {
                Symbol::Zero => row.push(false),
                Symbol::One => row.push(true),
                other => {
                    // a last bit whose gap ran into the silence after the burst is still a bit
                    // (pulse-first only; a gap-first word ends on a whole pulse-gap-… pair)
                    if other == Symbol::None && !self.gap_first && (row.len() + 1 == bits || tail > 0 || !marked) && self.zero[0] != self.one[0] {
                        match self.symbol(p[0], None, unit) {
                            Symbol::Zero => row.push(false),
                            Symbol::One => row.push(true),
                            _ => {}
                        }
                    }
                    rows.push(std::mem::take(&mut row));
                }
            }
        }
        rows.push(row);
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
    use super::super::super::samples::{gapfob, heard, remote, sent};
    use serde_json::json;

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
