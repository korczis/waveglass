//! The lines of a spectrum and the rows among them: the server finds what the page finds (test/even-row-cases.json).
use serde_json::Value;
use spectrum_core::even_row::{bare_bins, find, Lines, Spectrum, READINGS};

fn cases() -> Value { serde_json::from_str(include_str!("../../../test/even-row-cases.json")).expect("cases") }
fn n(v: &Value) -> i64 { v.as_f64().expect("a number") as i64 }
fn list(v: &Value) -> Vec<i64> { v.as_array().expect("a list").iter().map(n).collect() }

#[test]
fn it_finds_the_rows_the_page_finds() {
    for c in cases()["find"].as_array().unwrap() {
        let row = c["row"].as_object().map(|r| (n(&r["spacing"]), list(&r["at"])));
        assert_eq!(find(&list(&c["xs"]), n(&c["tol"]), &list(&c["rasters"])), row, "{}", c["what"]);
    }
}
/// The floor under each of 1024 bins: straight between the `floors` of a case, -60 dBFS where it has none.
fn under(c: &Value) -> Vec<f32> {
    let points: Vec<f64> = c["floors"].as_array().map_or(vec![-60.0; 2], |p| p.iter().map(|v| v.as_f64().unwrap()).collect());
    (0..1024).map(|b| {
        let x = (f64::from(b) + 0.5) / 1024.0 * (points.len() - 1) as f64;
        (points[x as usize] + (points[x as usize + 1] - points[x as usize]) * x.fract()) as f32
    }).collect()
}
#[test]
fn off_a_spectrum_it_finds_them_too() {
    for c in cases()["airs"].as_array().unwrap() {
        let (mut seen, skip) = (Lines::default(), list(&c["skip"]));
        let floor = under(c);
        let mut db = floor.clone();
        let look = |db: &[f32], seen: &mut Lines| seen.look(&Spectrum { freq: 151_000_000, rate: 2_400_000, fft: 16_384, db, floor: &floor });
        for t in 1..=n(&c["looks"]) {
            db.copy_from_slice(&floor);
            let there: Vec<Vec<i64>> = c["lines"].as_array().unwrap().iter().map(list).filter(|l| l[3] == 0 || t == 1 || t % l[3] != 0).collect();
            for l in &there { db[(l[0] - l[2]).max(0) as usize..=(l[0] + l[2]).min(1023) as usize].fill(l[1] as f32 + floor[l[0] as usize]); }
            look(&db, &mut seen);
        }
        assert_eq!(seen.settled(), n(&c["looks"]) >= i64::from(READINGS));
        let rows = seen.rows(&Spectrum { freq: 151_000_000, rate: 2_400_000, fft: 16_384, db: &db, floor: &floor }, &list(&c["rasters"]), c["anyWidth"] == true, |hz| skip.iter().any(|x| (x - hz).abs() < 5_000));
        let rows: Vec<(i64, i64, Vec<i64>)> = rows.into_iter().map(|r| (r.spacing, r.at.len() as i64, r.fine)).collect();
        assert_eq!(rows, c["rows"].as_array().unwrap().iter().map(|r| (n(&r[0]), n(&r[1]), list(&r[2]))).collect::<Vec<_>>(), "{}", c["what"]);
    }
    assert_eq!([16_384, 4_096, 1_024].map(|fft| bare_bins(1_024, fft)), [2, 3, 6]);
}
