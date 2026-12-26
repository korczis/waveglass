//! The fullest row of evenly spaced places among lines, and nothing else: whole Hz in, a row out. What a row means is
//! interference.rs's to say. The page has the same in src/even-row.js (test/even-row-cases.json, read by the tests
//! of both); its place is algoglyph (https://github.com/korczis/algoglyph/issues/204). Proof: proofs/Waveglass/EvenRow.lean.

pub const LINES: usize = 5;
const FAR: i64 = 20;
const FULL: (i64, i64) = (4, 5);

/// How far `x` is from the nearest place of a row that starts at `from`, Hz.
pub fn off(from: i64, d: i64, x: i64) -> i64 {
    let r = (x - from).rem_euclid(d);
    r.min(d - r)
}
fn fits(from: i64, d: i64, tol: i64, xs: &[i64]) -> Vec<i64> {
    xs.iter().copied().filter(|x| off(from, d, *x) <= tol).collect()
}
/// Whether few places between the first line and the last are empty.
fn full(d: i64, tol: i64, xs: &[i64]) -> bool {
    FULL.1 * xs.len() as i64 >= FULL.0 * ((xs[xs.len() - 1] - xs[0] + tol).div_euclid(d) + 1)
}
/// Without the strangers far outside that happen to stand on its places: the end with the wider gap goes first.
fn trim(d: i64, tol: i64, mut row: Vec<i64>) -> Vec<i64> {
    while row.len() >= LINES && !full(d, tol, &row) {
        let last = row.len() - 1;
        row.remove(if row[1] - row[0] > row[last] - row[last - 1] { 0 } else { last });
    }
    row
}
/// Whether `xs`, lowest first, are a row: enough lines, few places empty, and no raster.
pub fn is_row(d: i64, tol: i64, rasters: &[i64], xs: &[i64]) -> bool {
    if xs.len() < LINES {
        return false;
    }
    let on_raster = |r: &i64| xs.iter().all(|x| off(xs[0], *r, *x) <= tol);
    full(d, tol, xs) && !rasters.iter().any(on_raster)
}
/// The straight line through a row's places: its start and its spacing.
fn through(from: i64, d: i64, xs: &[i64]) -> (i64, i64) {
    let n = xs.len() as f64;
    let k: Vec<f64> = xs.iter().map(|x| ((x - from) as f64 / d as f64).round()).collect();
    let (mk, mx) = (k.iter().sum::<f64>() / n, xs.iter().map(|x| *x as f64).sum::<f64>() / n);
    let slope = k.iter().zip(xs).map(|(k, x)| (k - mk) * (*x as f64 - mx)).sum::<f64>() / k.iter().map(|k| (k - mk).powi(2)).sum::<f64>();
    ((mx - slope * mk).round() as i64, slope.round() as i64)
}
/// The fullest row among `xs` (lowest first): its spacing and its lines; of two as full, the wider spacing.
pub fn find(xs: &[i64], tol: i64, rasters: &[i64]) -> Option<(i64, Vec<i64>)> {
    let mut best: Option<(i64, Vec<i64>)> = None;
    for (i, a) in xs.iter().enumerate() {
        for b in &xs[i + 1..] {
            for m in 1..=(b - a) / (FAR * tol) {
                let d = ((b - a) as f64 / m as f64).round() as i64;
                let most = best.as_ref().map_or(0, |(_, at)| at.len());
                // both ends may be off: the line through all is not
                if xs.iter().filter(|x| off(*a, d, **x) <= 2 * tol).count() < LINES.max(most) {
                    continue;
                }
                let (mut d, mut at) = (d, trim(d, 2 * tol, fits(*a, d, 2 * tol, xs)));
                for _ in 0..2 {
                    if at.len() >= LINES { // the second time without the strangers of the first
                        let row = through(at[0], d, &at);
                        (d, at) = (row.1, trim(row.1, tol, fits(row.0, row.1, tol, xs)));
                    }
                }
                let better = best.as_ref().is_none_or(|(was, _)| (at.len(), d) > (most, *was));
                if better && is_row(d, tol, rasters, &at) {
                    best = Some((d, at));
                }
            }
        }
    }
    best
}
