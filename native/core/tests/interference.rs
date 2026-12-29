//! Lines that look like interference: the server answers the cases the page answers (test/interference-cases.json).
use serde_json::Value;
use spectrum_core::even_row::READINGS;
use spectrum_core::interference::{rasters, Band, Interference, Row, Sight};

fn cases() -> Value { serde_json::from_str(include_str!("../../../test/interference-cases.json")).expect("cases") }
fn n(v: &Value) -> i64 { v.as_f64().expect("a number") as i64 }
fn list(v: &Value) -> Vec<i64> { v.as_array().expect("a list").iter().map(n).collect() }

/// The bands of a case; how the bands' own record is read is the engine's (native/radio/engine.rs).
fn bands(c: &Value) -> Vec<Band> {
    let hz = |v: &Value| (v.as_f64().expect("MHz") * 1e6).round() as i64;
    c["bands"].as_array().into_iter().flatten().map(|b| {
        let mut edges: Vec<i64> = b["parts"].as_array().unwrap().iter().flat_map(|p| [hz(&p["from"]), hz(&p["to"])]).chain(b["plan"].as_array().unwrap().iter().map(|p| hz(&p["mhz"]))).collect();
        if edges.is_empty() { edges.push(hz(&b["mhz"])); }
        Band { step: n(&b["step"]), from: *edges.iter().min().unwrap(), to: *edges.iter().max().unwrap() }
    }).collect()
}
#[test]
fn a_view_has_the_rasters_of_its_bands() {
    for c in cases()["rasters"].as_array().unwrap() { assert_eq!(rasters(&bands(c), n(&c["freq"]), n(&c["rate"]), n(&c["step"])), list(&c["rasters"]), "{}", c["what"]); }
}
/// The floor under each of 1024 bins: straight between the `floors` of a case, -60 dBFS where it has none.
fn under(c: &Value) -> Vec<f32> {
    let points: Vec<f64> = c["floors"].as_array().map_or(vec![-60.0; 2], |p| p.iter().map(|v| v.as_f64().unwrap()).collect());
    (0..1024).map(|b| {
        let x = (f64::from(b) + 0.5) / 1024.0 * (points.len() - 1) as f64;
        (points[x as usize] + (points[x as usize + 1] - points[x as usize]) * x.fract()) as f32
    }).collect()
}
/// `looks` at the air of a case, as test/interference.test.mjs draws it.
fn watch(c: &Value, seen: &mut Interference) {
    let (named, plan, floor) = (list(&c["named"]), bands(c), under(c));
    for t in 1..=n(&c["looks"]) {
        let mut db = floor.clone();
        let there: Vec<Vec<i64>> = c["lines"].as_array().unwrap().iter().map(list).filter(|l| l[3] == 0 || t % l[3] != 0).collect();
        for l in &there { db[(l[0] - l[2]).max(0) as usize..=(l[0] + l[2]).min(1023) as usize].fill(l[1] as f32 + floor[l[0] as usize]); }
        let (freq, rate) = (n(&c["freq"]), n(&c["rate"]));
        seen.see(&Sight { freq, rate, fft: n(&c["fft"]) as usize, db: &db, floor: &floor, bands: &plan, step: n(&c["step"]), occupied: n(&c["occupied"]) }, |hz| named.iter().any(|x| (x - hz).abs() < 5_000));
    }
}
#[test]
fn it_judges_an_air_as_the_page_does() {
    for c in cases()["airs"].as_array().unwrap() {
        let mut seen = Interference::default();
        watch(c, &mut seen);
        let said = seen.rows().map(|rows| rows.iter().map(|r: &Row| (r.spacing, r.coarse, r.at.len())).collect::<Vec<_>>());
        let expected = c["rows"].as_array().map(|rows| rows.iter().map(|r| (n(&r["spacing"]), r["coarse"] == true, n(&r["lines"]) as usize)).collect());
        assert_eq!(said, expected, "{}", c["what"]);
        for (i, r) in c["rows"].as_array().into_iter().flatten().enumerate() {
            if let Some(why) = r["why"].as_str() { assert_eq!(seen.rows().unwrap()[i].why(), why); }
        }
    }
}
#[test]
fn a_line_is_told_by_where_it_stands_and_a_retune_forgets() {
    let all = cases();
    let (row, lone) = (&all["airs"][0], &all["airs"][3]);
    let mut seen = Interference::default();
    watch(row, &mut seen);
    let line = 149_800_000 + (141.5 * 2_343.75) as i64;
    assert_eq!(seen.at(line, 4_000).map(|r| r.at.len()), Some(8));
    assert!(seen.at(line + 48_000, 4_000).is_none());
    let mut other = lone.clone();
    (other["freq"], other["looks"]) = (152_000_000.into(), (READINGS - 1).into());
    watch(&other, &mut seen);
    assert!(seen.rows().is_none() && seen.at(line, 4_000).is_none(), "the lines of the band before are gone");
    // one that ends leaves its place
    let mut gone = lone.clone();
    gone["lines"] = serde_json::json!([]);
    gone["freq"] = other["freq"].clone();
    watch(&gone, &mut seen);
    assert_eq!(seen.rows(), Some(&[][..]));
}
