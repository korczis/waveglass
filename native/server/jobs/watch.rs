//! The job `watch`: the radio stands on a band and says how it is there. Nothing is decoded, recorded or kept
//! but the newest look.
use serde_json::{json, Value};

use super::{as_said, band, Frame, Keep, Kind, Peak};

/// How many values a row has at most: enough for a card, and one poll draws every card.
pub const ROW: usize = 64;

/// The kind `watch`.
pub static KIND: Kind = Kind {
    id: "watch",
    station: false,
    check: band,
    tunes: as_said,
    keeper: |_| Box::new(Newest(None)),
};

/// The strongest of the signals above the noise.
pub fn strongest(peaks: &[Peak]) -> Option<&Peak> {
    peaks.iter().reduce(|best, p| if p.db > best.db { p } else { best })
}

/// Which of at most `most` values the bin `i` of `bins` falls in.
fn cell(bins: usize, most: usize, i: usize) -> usize {
    i * bins.min(most) / bins
}

/// The levels as a coarse row, each value the strongest of its bins: a narrow signal is not averaged away.
pub fn row(db: &[f64], most: usize) -> Vec<i64> {
    let mut row = vec![i64::MIN; db.len().min(most)];
    for (i, level) in db.iter().enumerate() {
        let value = &mut row[cell(db.len(), most, i)];
        *value = (*value).max(level.round() as i64);
    }
    row
}

/// What a `watch` keeps: its newest look, in the place of the one before.
struct Newest(Option<Value>);
impl Keep for Newest {
    fn take(&mut self, f: Frame) {
        self.0 = Some(result(&f));
    }
    fn last(&self, _: f64) -> Option<Value> {
        self.0.clone()
    }
}

/// The ends of a frame's band, in Hz.
pub fn edges(f: &Frame) -> [i64; 2] {
    [-0.5, 0.5].map(|half| (f.freq + half * f.rate).round() as i64)
}
fn result(f: &Frame) -> Value {
    json!({ "hz": edges(f), "row": row(&f.db, ROW), "at": f.t, "floor_dbfs": f.floor, "strongest": strongest(&f.peaks).map(|p| json!({ "hz": p.hz.round() as i64, "dbfs": p.db })) })
}
