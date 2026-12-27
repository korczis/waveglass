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
#[test]
fn off_a_spectrum_it_finds_them_too() {
    for c in cases()["airs"].as_array().unwrap() {
        let (mut seen, skip) = (Lines::default(), list(&c["skip"]));
        let mut db = vec![-60.0f32; 1024];
        fn look(db: &[f32]) -> Spectrum<'_> { Spectrum { freq: 151_000_000, rate: 2_400_000, fft: 16_384, db, floor: -60.0 } }
        for t in 1..=n(&c["looks"]) {
            db.fill(-60.0);
            let there: Vec<Vec<i64>> = c["lines"].as_array().unwrap().iter().map(list).filter(|l| l[3] == 0 || t == 1 || t % l[3] != 0).collect();
            for l in &there { db[(l[0] - l[2]).max(0) as usize..=(l[0] + l[2]).min(1023) as usize].fill(l[1] as f32 - 60.0); }
            seen.look(&look(&db), there.iter().map(|l| (149.8e6 + (l[0] as f64 + 0.5) * 2_343.75, l[1] as f32 - 60.0)));
        }
        assert_eq!(seen.settled(), n(&c["looks"]) >= i64::from(READINGS));
        let rows = seen.rows(&look(&db), &list(&c["rasters"]), c["anyWidth"] == true, |hz| skip.iter().any(|x| (x - hz).abs() < 5_000));
        let rows: Vec<Vec<i64>> = rows.into_iter().map(|r| vec![r.spacing, r.at.len() as i64, i64::from(r.blurred)]).collect();
        assert_eq!(rows, c["rows"].as_array().unwrap().iter().map(|r| vec![n(&r[0]), n(&r[1]), i64::from(r[2] == true)]).collect::<Vec<_>>(), "{}", c["what"]);
    }
    assert_eq!([16_384, 4_096, 1_024].map(|fft| bare_bins(1_024, fft)), [2, 3, 6]);
}
