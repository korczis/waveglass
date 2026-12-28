//! Which records a burst looks like, the likeliest first, when nothing has read it or more than one record has.
//!
//! The order comes from two things that can be seen without reading a bit: how near the pulses and gaps are to
//! the times a record states, and how near a row's length is to its frame's. The rank is their product, from 0 to
//! 1. It is an order and no probability, and it never makes a reading: `examine` alone says what a burst is.
//!
//! Two records of one timing and one length rank the same, and stand side by side with the same number.
use super::{list, pair, MAX_RUNS};
use serde_json::{json, Value};

/// How far off a length is from the one asked for, as a share of it.
fn off(x: f64, want: f64) -> f64 {
    if want > 0.0 { (x - want).abs() / want } else { f64::INFINITY }
}
/// 1 for a length met exactly, 0 for one off by twice the tolerance or more.
fn near(error: f64, tolerance: f64) -> f64 {
    (1.0 - error / (2.0 * tolerance)).clamp(0.0, 1.0)
}
/// How near a row of `n` bits is to one of `least` to `most`.
fn length(n: f64, least: f64, most: f64) -> f64 {
    let past = (least - n).max(n - most).max(0.0);
    (1.0 - past / least.max(1.0)).clamp(0.0, 1.0)
}

/// A line of cells: each run is one or two of them (any number in NRZ), and a long gap ends a row.
fn cells(record: &Value, runs: &[f64], tolerance: f64, bits: f64) -> f64 {
    let line = &record["line"];
    let (cell, gap, free) = (line["cell"].as_f64().unwrap_or(0.0), line["gap"].as_f64().unwrap_or(f64::INFINITY), line["code"] == "nrz");
    let (mut fit, mut judged, mut row, mut best) = (0.0, 0.0, 0.0, 0.0_f64);
    for (i, run) in runs.iter().enumerate() {
        if i % 2 == 1 && *run > gap * 0.6 {
            best = best.max(row);
            row = 0.0;
            continue;
        }
        let n = if free { (run / cell).round().max(1.0) } else if off(*run, cell) < off(*run, 2.0 * cell) { 1.0 } else { 2.0 };
        fit += near((run / cell - n).abs(), tolerance);
        judged += 1.0;
        row += if free { n } else { n / 2.0 };
    }
    // a preamble of a length nobody states stands before the frame
    fit / judged * length(best.max(row), bits, bits + 40.0)
}

/// A line of pairs: each pulse and gap is a zero, a one or the mark, and a gap longer than any bit's ends a row.
fn pairs(record: &Value, runs: &[f64], tolerance: f64, bits: f64) -> f64 {
    let line = &record["line"];
    let gap_first = line["first"] == "gap";
    let unit = match line["unit"].is_array().then(|| pair(&line["unit"])) {
        None => 1.0,
        Some([low, high]) => {
            let shortest = runs.iter().step_by(2).copied().fold(f64::INFINITY, f64::min);
            let short: Vec<f64> = runs.iter().step_by(2).copied().filter(|r| *r < shortest * 1.6).collect();
            let unit = short.iter().sum::<f64>() / short.len() as f64;
            if unit < low * 0.9 || unit > high * 1.1 {
                return 0.0;
            }
            unit
        }
    };
    let symbols = ["zero", "one", "mark"].map(|k| pair(&line[k]).map(|x| x * unit));
    let marked = symbols[2][0] > 0.0;
    let (pulse, gap) = if gap_first { (1, 0) } else { (0, 1) };
    let longest = symbols[0][gap].max(symbols[1][gap]);
    let (mut fit, mut judged, mut row, mut rows, mut seen) = (0.0, 0.0, 0.0, Vec::new(), [false; 3]);
    for two in runs[usize::from(gap_first)..].chunks(2) {
        // the burst's last pulse has no gap after it, and a gap with no pulse after it is no symbol
        let error = |s: &[f64; 2]| off(two[0], s[0]).max(two.get(1).map_or(0.0, |x| off(*x, s[1])));
        if gap_first && two.len() < 2 {
            continue;
        }
        let known = if marked { 3 } else { 2 };
        let (best, which) = symbols[..known].iter().enumerate().map(|(i, s)| (error(s), i)).fold((f64::INFINITY, 0), |a, b| if b.0 < a.0 { b } else { a });
        judged += 1.0;
        if best > tolerance && two.get(gap).is_some_and(|g| *g > longest * 1.6) {
            // the silence between two rows: where a record has no mark, its pulse is still the row's last bit
            if !marked {
                fit += near(off(two[pulse], symbols[0][pulse]).min(off(two[pulse], symbols[1][pulse])), tolerance);
                row += 1.0;
            }
            rows.push(std::mem::take(&mut row));
            continue;
        }
        fit += near(best, tolerance);
        seen[which] = true;
        if which == 2 && best <= tolerance { rows.push(std::mem::take(&mut row)) } else { row += 1.0 }
    }
    rows.push(row);
    let least = if line["complement"] == true { 2.0 * bits } else { bits };
    let more = record["frame"]["lead"][1].as_f64().unwrap_or(0.0) + record["frame"]["tail"].as_f64().unwrap_or(0.0) + 1.0;
    let long = rows.iter().map(|n| length(*n, least, least + more)).fold(0.0, f64::max);
    // a burst of one symbol alone fits half of every record
    let both = if seen[0] && seen[1] { 1.0 } else { 0.6 };
    if judged > 0.0 { fit / judged * both * long } else { 0.0 }
}

/// How much a burst looks like one record's, from 0 to 1.
fn fit(record: &Value, runs: &[f64]) -> f64 {
    let line = &record["line"];
    let (tolerance, bits) = (line["tolerance"].as_f64().filter(|t| *t > 0.0).unwrap_or(0.25), record["frame"]["bits"].as_f64().unwrap_or(0.0));
    if line["cell"].as_f64().is_some_and(|c| c > 0.0) { cells(record, runs, tolerance, bits) } else { pairs(record, runs, tolerance, bits) }
}

/// The records a burst looks like, `[{ protocol, category, fit }]`, the likeliest first and at most `most`. Records
/// that fit alike keep one number and stand by name. `hz` is the burst's carrier, as `examine` takes it.
pub fn rank(records: &[Value], burst: &Value, most: usize) -> Value {
    let runs: Vec<f64> = list(burst, "runs").iter().filter_map(Value::as_f64).filter(|r| *r > 0.0).take(MAX_RUNS).collect();
    if runs.is_empty() || runs.len() < list(burst, "runs").len().min(MAX_RUNS) {
        return json!([]);
    }
    let heard = |r: &&Value| match (burst["hz"].as_f64(), r["radio"]["mhz"].as_f64(), r["radio"]["within"].as_f64()) {
        (Some(hz), Some(mhz), Some(within)) => (hz / 1e6 - mhz).abs() <= within,
        _ => true,
    };
    let name = |r: &Value| r["id"].as_str().unwrap_or_default().to_owned();
    let mut all: Vec<(i64, String, &Value)> = records.iter().filter(heard).filter(|r| r["line"].is_object())
        .map(|r| ((fit(r, &runs) * 100.0).round() as i64, name(r), r)).filter(|x| x.0 > 0).collect();
    all.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    all.truncate(most);
    all.into_iter().map(|(n, id, r)| json!({ "protocol": id, "category": r["category"], "fit": n as f64 / 100.0 })).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shipped() -> Vec<Value> {
        let all: Value = serde_json::from_str(include_str!("../../../server/protocols.json")).unwrap();
        list(&all, "protocols").iter().filter(|r| r["radio"]["kind"] == "ook").cloned().collect()
    }
    fn alike(a: &Value, b: &Value) -> bool {
        // times measured on two devices are never the same to the last microsecond
        let times = |r: &Value| ["zero", "one", "mark"].map(|k| pair(&r["line"][k])).concat();
        let near = times(a).iter().zip(times(b)).all(|(x, y)| (x - y).abs() <= 0.03 * y);
        (a["line"] == b["line"] || a["line"]["zero"].is_array() && near) && a["frame"]["bits"] == b["frame"]["bits"] && a["frame"]["lead"] == b["frame"]["lead"]
    }

    /// Each shipped example is a burst of its own record: that record is among the first three, twins in timing aside,
    /// though every pulse is off by up to a tenth.
    #[test]
    fn a_record_is_among_the_first_three_for_its_own_burst() {
        let all = shipped();
        for record in &all {
            let runs: Vec<f64> = list(&record["example"], "runs").iter().enumerate().map(|(i, r)| r.as_f64().unwrap() * [1.0, 0.94, 1.08, 0.97, 1.04][i % 5]).collect();
            let said = rank(&all, &json!({ "runs": runs, "hz": record["radio"]["mhz"].as_f64().unwrap() * 1e6 }), 40);
            let mine = said.as_array().unwrap().iter().find(|x| x["protocol"] == record["id"]).unwrap_or_else(|| panic!("{} is not there: {said}", record["id"]));
            let before = said.as_array().unwrap().iter().filter(|x| x["fit"].as_f64() > mine["fit"].as_f64()).filter(|x| !alike(all.iter().find(|r| r["id"] == x["protocol"]).unwrap(), record)).count();
            assert!(before < 3, "{} has {before} before it: {said}", record["id"]);
            assert_eq!(mine["category"], record["category"]);
        }
    }

    #[test]
    fn a_word_that_begins_with_its_gap_is_ranked_though_the_burst_ends_on_one() {
        let all = shipped();
        let record = all.iter().find(|r| r["id"] == "ht12e").unwrap();
        let mut runs: Vec<f64> = list(&record["example"], "runs").iter().map(|r| r.as_f64().unwrap()).collect();
        for _ in 0..2 {
            let said = rank(&all, &json!({ "runs": runs }), 3);
            assert!(said.as_array().unwrap().iter().any(|x| x["protocol"] == "ht12e"), "{said}");
            runs.push(20_000.0); // the silence after the burst
        }
    }

    #[test]
    fn it_orders_and_names_nothing_that_does_not_fit() {
        let all = shipped();
        let burst = |runs: Value| json!({ "runs": runs });
        for silent in [json!([]), json!([1, 0]), json!([500, "a"]), json!(null)] {
            assert_eq!(rank(&all, &burst(silent), 5), json!([]));
        }
        let nexus = all.iter().find(|r| r["id"] == "nexus-th").unwrap();
        let said = rank(&all, &json!({ "runs": nexus["example"]["runs"] }), 3);
        let fits: Vec<f64> = said.as_array().unwrap().iter().map(|x| x["fit"].as_f64().unwrap()).collect();
        assert!(fits.len() == 3 && fits.windows(2).all(|w| w[0] >= w[1]) && fits[0] <= 1.0, "{said}");
        assert_eq!(rank(&all, &json!({ "runs": nexus["example"]["runs"], "hz": 868e6 }), 5), json!([]), "none of them sends there");
        assert_eq!(rank(&all, &burst(json!([3.0, 2.0, 4.0, 3.0, 2.0])), 5), json!([]), "needles are no device");
        assert_eq!(rank(&[json!({ "id": "bare", "line": {}, "frame": {} }), json!({ "id": "none" })], &burst(json!([500, 500])), 5), json!([]), "a record without its times fits nothing");
    }
}
