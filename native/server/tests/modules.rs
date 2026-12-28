//! The module of a frequency: the server answers as the page does, and ranks as the proof says.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use serde_json::{json, Value};
use waveglass::modules::{automatic, hz, rank, told};
use waveglass_radio::tuning::inside;

fn lines(name: &str) -> Vec<Value> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/data").join(name);
    std::fs::read_to_string(path).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect()
}

#[test]
fn every_frequency_the_page_was_asked_is_answered_alike() {
    let all = lines("modules.jsonl");
    assert!(all.len() > 500, "{} cases", all.len());
    for by in ["channel", "part", "range", ""] {
        assert!(all.iter().any(|c| c[1] == by), "a case of {by:?}");
    }
    for c in all {
        let t = told(c[0].as_f64().unwrap()).unwrap();
        assert_eq!(json!([t["by"], t["name"], t["module"]["id"]]), json!([c[1], c[2], c[3]]), "{} MHz", c[0]);
    }
}

#[test]
fn an_edge_is_a_whole_hertz() {
    assert!(512.0003 * 1e6 > 512_000_300.0, "what the rounding is for");
    assert_eq!([hz(&json!(512.0003)), hz(&json!(0.0157)), hz(&json!(null))], [512_000_300.0, 15_700.0, 0.0]);
}

#[test]
fn the_rank_is_the_proven_one() {
    let all = lines("proven.jsonl");
    assert!(all.len() > 100);
    for c in all {
        let of = |i: usize| rank(c[i] == true, c[i + 1].as_u64().unwrap() as usize, c[i + 2] == true);
        assert_eq!(u64::from(of(4) < of(1)), c[7].as_u64().unwrap(), "{c}");
    }
}

#[test]
fn a_tune_may_leave_the_receiver_to_the_frequency() {
    let now = json!({ "freq": 98_000_000, "listen": 0, "mode": "wfm" });
    let sent = |u| automatic(u, &now, inside);
    let heard = json!({ "freq": 98_000_000, "listen": 99_100_000, "rate": 8_000_000, "mode": "wfm" });
    assert_eq!(automatic(json!({ "freq": 121_500_000, "mode": "auto" }), &heard, inside)["mode"], "am", "the station left behind does not choose");
    assert_eq!(automatic(json!({ "freq": 100_000_000, "mode": "auto" }), &heard, inside)["mode"], "wfm", "one still reached does");
    assert_eq!(sent(json!({ "listen": 121_500_000, "mode": "auto" })), json!({ "listen": 121_500_000, "mode": "am" }));
    assert_eq!(sent(json!({ "freq": 202_000_000, "listen": 204_600_000, "mode": "auto" }))["mode"], "waveglass.profile.analysis.spectrum", "DAB is not wireless microphones");
    assert_eq!(sent(json!({ "mode": "auto" }))["mode"], "wfm", "the place the radio is at");
    assert_eq!(sent(json!({ "freq": 300_000_000, "mode": "auto" })), json!({ "freq": 300_000_000 }), "no module: it keeps its receiver");
    for as_it_was in [json!({ "listen": 121_500_000 }), json!({ "mode": "nfm" }), json!([]), json!(null)] {
        assert_eq!(sent(as_it_was.clone()), as_it_was);
    }
}

#[test]
fn an_answer_carries_the_module_and_its_decoders_and_a_wrong_question_is_refused() {
    let planes = told(1090.0).unwrap();
    assert_eq!((planes["schema"].as_str(), planes["by"].as_str(), planes["mhz"].as_f64()), (Some("waveglass-module/1"), Some("channel"), Some(1090.0)));
    assert_eq!(planes["decoders"], json!([{ "id": "mode-s", "label": "Mode S" }]));
    assert_eq!(planes["module"]["panels"][0], "devices");
    assert!(planes["module"].get("plan").is_none(), "the short form: /api/modules has the rest");
    assert_eq!(told(300.0).unwrap(), json!({ "schema": "waveglass-module/1", "mhz": 300.0, "by": "", "name": "", "module": null, "decoders": [] }));
    for wrong in [0.0, -1.0, 10_001.0, f64::NAN, f64::INFINITY] {
        assert_eq!(told(wrong).unwrap_err(), "mhz must be a number from 0.001 to 10000");
    }
}
