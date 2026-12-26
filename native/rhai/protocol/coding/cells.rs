//! Codings of one clock: the air is a line of cells of one length, the carrier on or off in each, and a
//! bit is a fixed pattern of them. A row has no mark, so it is found by the bits that stand before it.
//! The proof that runs and cells are each other's inverse is proofs/Waveglass/Cells.lean.
use super::super::frame::Frame;
use super::Air;
use serde_json::Value;

/// The most cells one run is read as: past it the carrier is stuck or the burst is over.
const MOST: usize = 64;
/// The most rows kept of a burst whose check does not hold: enough to say that a device was nearly heard.
const FAILED: usize = 32;

/// The cells a zero and a one are; both have the same number of them.
pub(super) struct Symbols {
    pub zero: Vec<bool>,
    pub one: Vec<bool>,
}

/// How a record's cells stand on the air.
pub(in super::super) struct Line {
    /// The length of a cell in microseconds.
    cell: f64,
    /// By how much of a cell a run may miss a whole number of them.
    tolerance: f64,
    /// The shortest silence between two rows, in cells.
    gap: usize,
    symbols: Symbols,
}

impl Line {
    /// The line of a record; one that states no cell reads nothing.
    pub(super) fn of(record: &Value, symbols: Symbols) -> Line {
        let l = &record["line"];
        let cell = l["cell"].as_f64().unwrap_or(0.0);
        let gap = l["gap"].as_f64().map_or(MOST, |gap| (gap / cell).round() as usize).min(MOST);
        Line { cell, tolerance: l["tolerance"].as_f64().unwrap_or(0.25), gap, symbols }
    }
    /// How many cells a run is, or none where it is no whole number of them. A clock that is off is off by
    /// more in a longer run: a hundredth of a cell for each, and never by half a cell.
    fn count(&self, run: f64) -> Option<usize> {
        let n = (run / self.cell).round();
        let miss = (self.tolerance + n / 100.0).min(0.45);
        (n >= 1.0 && n <= MOST as f64 && (run / self.cell - n).abs() <= miss).then_some(n as usize)
    }
    /// The cells of each stretch between silences. A row may begin and end with cells the silence hides, so
    /// as many as one can hold without being a silence stand on both sides.
    fn stretches(&self, runs: &[f64]) -> Vec<Vec<bool>> {
        let hidden = vec![false; self.gap.saturating_sub(1)];
        let mut all = vec![hidden.clone()];
        for (i, run) in runs.iter().enumerate() {
            let on = i % 2 == 0;
            match self.count(*run) {
                Some(n) if on || n < self.gap => all.last_mut().expect("never empty").extend(vec![on; n]),
                _ => {
                    all.last_mut().expect("never empty").extend(&hidden);
                    all.push(hidden.clone());
                }
            }
        }
        all.last_mut().expect("never empty").extend(&hidden);
        all
    }
    fn cells(&self, bits: &[bool]) -> Vec<bool> {
        bits.iter().flat_map(|b| if *b { &self.symbols.one } else { &self.symbols.zero }).copied().collect()
    }
    /// The bits these cells are, or none where a pattern is neither a zero nor a one.
    fn bits(&self, cells: &[bool]) -> Option<Vec<bool>> {
        cells.chunks(self.symbols.one.len()).map(|c| if c == self.symbols.one { Some(true) } else { (c == self.symbols.zero).then_some(false) }).collect()
    }
    /// The rows of a burst: what follows each `sync` and is all bits. Bits that only look like the sync stand
    /// in a preamble or in another row, so the search goes on right behind them; only a row whose check
    /// holds is passed over whole.
    pub(super) fn rows(&self, runs: &[f64], frame: &Frame, holds: &dyn Fn(&[bool]) -> bool) -> Vec<Vec<bool>> {
        let (sync, long) = (self.cells(&frame.sync), frame.bits * self.symbols.one.len());
        let (mut rows, mut failed) = (Vec::new(), 0);
        for cells in self.stretches(runs) {
            let mut at = 0;
            while at + sync.len() + long <= cells.len() {
                let from = at + sync.len();
                let row = cells[at..].starts_with(&sync).then(|| self.bits(&cells[from..from + long])).flatten();
                let sound = row.as_deref().is_some_and(holds);
                at = if sound { from + long.max(1) } else { at + 1 };
                failed += usize::from(row.is_some() && !sound);
                if sound || failed <= FAILED {
                    rows.extend(row);
                }
            }
        }
        rows
    }
    /// The burst these bits are on the air, `repeats` rows with a silence between them.
    pub(super) fn air(&self, bits: &[bool], frame: &Frame) -> Air {
        let cells = self.cells(&[&frame.sync, bits].concat());
        // the silence before the first pulse of a row and after its last is no run of the row
        let from = cells.iter().position(|on| *on).unwrap_or(cells.len());
        let to = cells.iter().rposition(|on| *on).map_or(from, |i| i + 1);
        let one: Vec<f64> = cells[from..to].chunk_by(|a, b| a == b).scan(0, |end, run| {
            // from edge to edge, so that rounding never adds up along the row
            let start = *end;
            *end += run.len();
            Some((*end as f64 * self.cell).round() - (start as f64 * self.cell).round())
        }).collect();
        let silence = (self.gap + from + cells.len() - to) as f64 * self.cell;
        let (mut runs, mut rows) = (Vec::new(), Vec::new());
        for _ in 0..if one.is_empty() { 0 } else { frame.repeats } {
            if !runs.is_empty() {
                runs.push(silence.round());
            }
            rows.push(runs.len());
            runs.extend(&one);
        }
        let wide = self.symbols.one.len();
        let end = (to - from) as f64 * self.cell;
        let at = (0..=bits.len()).map(|i| ((((frame.sync.len() + i) * wide) as f64 - from as f64) * self.cell).clamp(0.0, end)).collect();
        Air { runs, rows, row: one.len(), at }
    }
}

#[cfg(test)]
mod tests {
    use super::super::super::samples::{heard, meter, probe, sent};
    use super::*;
    use serde_json::json;

    fn line(r: &Value) -> Line {
        Line::of(r, super::super::nrz::symbols())
    }
    #[test]
    fn a_run_is_a_whole_number_of_cells_or_none() {
        let l = line(&probe());
        for (run, is) in [(100.0, Some(1)), (124.0, Some(1)), (130.0, None), (290.0, Some(3)), (1030.0, Some(10)), (1040.0, None), (20.0, None), (6440.0, Some(64)), (6446.0, None), (6500.0, None)] {
            assert_eq!(l.count(run), is, "{run}");
        }
        let none = Line::of(&json!({}), super::super::nrz::symbols());
        assert_eq!(none.count(100.0), None, "a record without a cell reads nothing");
    }
    #[test]
    fn every_row_of_a_burst_is_read_and_counted() {
        for (r, v) in [(meter(), json!({ "id": 90, "temperature": 21.5 })), (probe(), json!({ "id": 7, "moisture": 41 }))] {
            let mut r = r;
            r["frame"]["repeats"] = json!(3);
            let runs = sent(&r, v.clone());
            let got = &heard(&r, &runs)[0];
            assert_eq!((&got["values"], &got["count"], &got["integrity"]), (&v, &json!(3), &json!("passed")));
            // a clock that is off, and pulses a receiver makes longer at the cost of the gaps
            let hurt: Vec<f64> = runs.iter().enumerate().map(|(i, x)| x * 1.02 + if i % 2 == 0 { 8.0 } else { -8.0 }).collect();
            assert_eq!(heard(&r, &hurt)[0]["count"], 3);
            // noise before the frame ends a stretch, and the frame after it is read
            let late = [&[37.0, 5000.0, 61.0, 9000.0], &runs[..]].concat();
            assert_eq!(heard(&r, &late)[0]["count"], 3);
            // a run of no length a cell has breaks one row and no other
            let mut broken = runs.clone();
            broken[9] *= 1.4;
            assert_eq!(heard(&r, &broken)[0]["count"], 2);
        }
    }
    #[test]
    fn a_preamble_longer_than_the_sync_is_passed_over() {
        let r = probe();
        let runs = sent(&r, json!({ "id": 7, "moisture": 41 }));
        let long = [&[100.0; 24], &runs[..]].concat(); // twelve more ones and zeros
        assert_eq!(heard(&r, &long), heard(&r, &runs));
    }
    #[test]
    fn a_false_sync_hides_no_row_behind_it() {
        // ones and zeros before the frame that hold the sync itself, a few cells too early
        let r = probe();
        let (l, f) = (line(&r), Frame::of(&r).unwrap());
        let v = json!({ "id": 7, "moisture": 41 });
        let row = l.rows(&sent(&r, v.clone()), &f, &|_| true).remove(0);
        for early in 1..24 {
            let before: Vec<bool> = [&f.sync[..], &vec![true; early]].concat();
            let burst = l.air(&[&before[..], &f.sync, &row].concat(), &Frame { sync: Vec::new(), ..Frame::of(&r).unwrap() });
            assert_eq!(heard(&r, &burst.runs)[0]["values"], v, "{early}");
        }
    }
    #[test]
    fn a_burst_full_of_false_syncs_is_read_in_bounded_room() {
        let r = probe();
        let (l, f) = (line(&r), Frame::of(&r).unwrap());
        let burst = l.air(&f.sync.repeat(200), &Frame { sync: Vec::new(), ..Frame::of(&r).unwrap() });
        assert_eq!(l.rows(&burst.runs, &f, &|_| false).len(), FAILED);
        assert_eq!(heard(&r, &burst.runs), json!([]));
    }
    #[test]
    fn a_cell_of_half_a_microsecond_more_adds_up_to_nothing() {
        let mut r = meter();
        r["line"]["cell"] = json!(100.5);
        let l = Line::of(&r, super::super::manchester::symbols(&r));
        let air = l.air(&[true; 200], &Frame::of(&r).unwrap());
        assert!((air.runs.iter().sum::<f64>() - air.at[200]).abs() <= 101.0, "{} and {}", air.runs.iter().sum::<f64>(), air.at[200]);
    }
    #[test]
    fn every_wrong_cell_is_found() {
        let r = probe();
        let l = line(&r);
        let f = Frame::of(&r).unwrap();
        let row = l.rows(&sent(&r, json!({ "id": 7, "moisture": 41 })), &f, &|_| true).remove(0);
        for i in 0..row.len() {
            let mut other = row.clone();
            other[i] = !other[i];
            assert_eq!(heard(&r, &l.air(&other, &f).runs), json!([]), "bit {i}");
        }
        assert!(l.air(&[false; 8], &Frame { sync: Vec::new(), ..f }).runs.is_empty(), "no pulse, no burst");
    }
}
