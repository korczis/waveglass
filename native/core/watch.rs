//! What a radio sees, remembered: frames in, evidence and signals out. Frames of one tuning within
//! a second are one look, because ten frames of the same second are not ten chances to hear
//! somebody.
use std::ops::Range;

use crate::ledger::{Ledger, Look, NO_LEVEL};
use crate::signals::{Hit, Signals, OPENS_DB};

/// How long one look lasts, ms.
pub const LOOK_MS: i64 = 1_000;

/// One spectrum of a radio.
#[derive(Clone, Copy)]
pub struct Frame<'a> {
    pub at: i64,
    pub freq: i64,
    pub rate: i64,
    /// Levels across the whole window, dBFS, lowest frequency first.
    pub db: &'a [f32],
    pub hits: &'a [Hit],
}
struct Open {
    freq: i64,
    rate: i64,
    since: i64,
    last: i64,
    top: Vec<f32>,
    hits: Vec<Hit>,
}
/// The part of the window a look counts: how far from the centre, and how far not. The rest is the
/// filter's edge and the radio's own spike.
pub fn used(rate: i64) -> (i64, i64) {
    (rate * 2 / 5, rate / 512)
}

pub struct Watch {
    pub ledger: Ledger,
    pub signals: Signals,
    open: Option<Open>,
    /// How far from a frequency a peak may stand and still be the signal there.
    pub reach: Box<dyn Fn(i64) -> i64 + Send>,
}
impl Watch {
    /// In pieces of `cell` Hz. `reach` says for a frequency how far apart two peaks may stand and
    /// still be one signal: the bands know that.
    pub fn new(cell: i64, reach: impl Fn(i64) -> i64 + Send + 'static) -> Self {
        Self { ledger: Ledger::new(cell), signals: Signals::default(), open: None, reach: Box::new(reach) }
    }
    /// Takes a frame; one without levels is passed over.
    pub fn see(&mut self, f: &Frame) {
        if f.db.is_empty() || f.rate <= 0 {
            return;
        }
        let same = |o: &Open| (o.freq, o.rate, o.top.len()) == (f.freq, f.rate, f.db.len()) && (0..LOOK_MS).contains(&(f.at - o.since));
        if !self.open.as_ref().is_some_and(same) {
            self.close();
        }
        let o = self.open.get_or_insert_with(|| Open { freq: f.freq, rate: f.rate, since: f.at, last: f.at, top: f.db.to_vec(), hits: Vec::new() });
        o.last = f.at;
        o.top.iter_mut().zip(f.db).for_each(|(t, d)| *t = t.max(*d));
        o.hits.extend_from_slice(f.hits);
    }
    /// Ends the look that is open when its second is over. Whoever asks often asks after this: a look cut
    /// short by each question would count as many looks.
    pub fn settle(&mut self, now: i64) {
        if self.open.as_ref().is_some_and(|o| now - o.since >= LOOK_MS) {
            self.close();
        }
    }
    /// Ends the look that is open: before an answer that must hold everything seen so far.
    pub fn close(&mut self) {
        let Some(mut o) = self.open.take() else { return };
        o.hits.sort_by(|a, b| b.snr.total_cmp(&a.snr));
        let ((half, hole), low) = (used(o.rate), o.freq - o.rate / 2);
        let saw = |hz: i64| { let off = (hz - o.freq).abs(); off < half && off > hole };
        self.signals.look(o.last, saw, &o.hits, &self.reach);
        let marks: Vec<Range<i64>> = o.hits.iter().filter(|h| h.snr >= OPENS_DB).map(|h| h.hz..h.hz + 1).collect();
        let bin = |hz: i64| ((hz - low) * o.top.len() as i64 / o.rate).clamp(0, o.top.len() as i64 - 1) as usize;
        let level = |r: Range<i64>| o.top[bin(r.start)..=bin(r.end - 1)].iter().map(|d| (d * 10.0).round() as i16).max().unwrap_or(NO_LEVEL);
        let time = (o.last - o.since).max(0) as u64;
        self.ledger.look(&Look { centre: o.freq, half, hole, at: o.last, time, hits: &marks }, level);
    }
}
