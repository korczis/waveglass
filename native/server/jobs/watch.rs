//! The job `watch`: the radio stands on a band and says how it is there. Nothing is decoded, recorded or kept
//! but the newest look.
use serde_json::{json, Value};

use super::{band, Frame, Keep, Kind, Peak};

/// How many values a row has at most: enough for a card, and one poll draws every card.
pub const ROW: usize = 64;

/// The kind `watch`.
pub static KIND: Kind = Kind {
    id: "watch",
    about: "stands on a band: when it last received, the noise floor, the strongest signal and a coarse row of the band",
    tuning: &["freq", "rate", "fft", "gains", "switches"],
    fields: &[],
    check: band,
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

fn result(f: &Frame) -> Value {
    let edge = |half: f64| (f.freq + half * f.rate).round() as i64;
    json!({ "hz": [edge(-0.5), edge(0.5)], "row": row(&f.db, ROW), "at": f.t, "floor_dbfs": f.floor, "strongest": strongest(&f.peaks).map(|p| json!({ "hz": p.hz.round() as i64, "dbfs": p.db })) })
}
