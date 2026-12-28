//! How bits stand on the air. A coding turns the runs of a burst into rows of bits and back; it knows
//! nothing of what they say. `line.code` of a record names it, and without one it is `pairs`. A new
//! coding is a new file here and one line in `Coding::of`.
use super::frame::Frame;
use serde_json::Value;

mod cells;
mod complement;
mod manchester;
mod nrz;
mod pairs;

/// A burst as it is sent, and where in it each thing stands: who draws it need not know the coding.
pub(super) struct Air {
    /// How long the carrier is on, off, on, ... in microseconds.
    pub runs: Vec<f64>,
    /// The run each row starts at.
    pub rows: Vec<usize>,
    /// How many runs a row is, without the silence after it.
    pub row: usize,
    /// When each bit of the first row starts, in microseconds from the first run, and when the last one ends.
    pub at: Vec<f64>,
}

/// The coding a record states.
pub(super) enum Coding {
    /// A bit is a pulse and a gap, of lengths of their own.
    Pairs(pairs::Line),
    /// A bit is two such symbols, the second the complement of the first.
    Complement(pairs::Line),
    /// A bit is one or two cells of one length, each with the carrier on or off.
    Cells(cells::Line),
}

impl Coding {
    /// The coding of a record, or nothing for a name that is none.
    pub fn of(record: &Value) -> Option<Coding> {
        match record["line"]["code"].as_str() {
            None if record["line"]["complement"] == true => Some(Coding::Complement(pairs::Line::of(record))),
            None => Some(Coding::Pairs(pairs::Line::of(record))),
            Some("manchester") => Some(Coding::Cells(cells::Line::of(record, manchester::symbols(record)))),
            Some("nrz") => Some(Coding::Cells(cells::Line::of(record, nrz::symbols()))),
            Some(_) => None,
        }
    }
    /// The rows of a burst that have the frame's length. `holds` says whether a check in a row is the one its
    /// bits make: a coding without a mark needs it to know where a row really was.
    pub fn rows(&self, runs: &[f64], frame: &Frame, holds: &dyn Fn(&[bool]) -> bool) -> Vec<Vec<bool>> {
        match self {
            Coding::Pairs(line) => line.rows(runs, frame.bits, frame.lead, frame.tail),
            Coding::Complement(line) => complement::rows(line, runs, frame.bits),
            Coding::Cells(line) => line.rows(runs, frame, holds),
        }
    }
    /// The burst these bits are on the air: the inverse of `rows`.
    pub fn air(&self, bits: &[bool], frame: &Frame) -> Air {
        match self {
            Coding::Pairs(line) => line.air(bits, frame.lead.map_or(0, |[_, most]| most), frame.repeats),
            Coding::Complement(line) => complement::air(line, bits, frame.repeats),
            Coding::Cells(line) => line.air(bits, frame),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_record_names_its_coding() {
        for (code, is) in [(json!(null), true), (json!("manchester"), true), (json!("nrz"), true), (json!("semaphore"), false)] {
            assert_eq!(Coding::of(&json!({ "line": { "code": code } })).is_some(), is, "{code}");
        }
    }
}
