//! The row among lines: the server finds what the page finds (test/even-row-cases.json).
use serde_json::Value;
use spectrum_core::even_row::find;

fn n(v: &Value) -> i64 { v.as_f64().expect("a number") as i64 }
fn list(v: &Value) -> Vec<i64> { v.as_array().expect("a list").iter().map(n).collect() }

#[test]
fn it_finds_the_rows_the_page_finds() {
    for c in serde_json::from_str::<Value>(include_str!("../../../test/even-row-cases.json")).expect("cases")["find"].as_array().unwrap() {
        let row = c["row"].as_object().map(|r| (n(&r["spacing"]), list(&r["at"])));
        assert_eq!(find(&list(&c["xs"]), n(&c["tol"]), &list(&c["rasters"])), row, "{}", c["what"]);
    }
}
