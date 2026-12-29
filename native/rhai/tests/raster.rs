//! How many channels a raster has (native/rhai/raster.rs), against the cases its proof carries
//! (proofs/Waveglass/RasterCount.lean), and what a script is told of one that has too many.
use waveglass_rhai::{eval, raster::count};

const PROOF: &str = include_str!("../../../proofs/Waveglass/RasterCount.lean");

#[test]
fn a_raster_is_given_whole_or_refused_as_proven() {
    let cases: Vec<_> = PROOF.lines().filter_map(|l| l.strip_prefix("#guard count ")).collect();
    assert!(cases.len() > 5, "the proof carries its cases");
    for case in cases {
        let (asked, answer) = case.split_once(" = ").unwrap();
        let n: Vec<f64> = asked.split(' ').map(|n| n.parse().unwrap()).collect();
        let answer = answer.strip_prefix("some ").map(|n| n.parse().unwrap());
        assert_eq!(count(n[0], n[1], n[2], n[3] as usize).ok(), answer, "{case}");
    }
    assert_eq!(count(0.0, 1024.0, 1.0, 1024), Err(1025.0), "and says how many were asked for");
}

#[test]
fn no_step_is_so_fine_that_the_count_comes_round_to_none() {
    // the first is past 32 bits, the page's; the second past 64, the server's; the last has no end
    for step in ["1e-10", "1e-20", "1e-320"] {
        let step: f64 = step.parse().unwrap();
        let script = format!("channels(#{{ from: 1, to: 2, step: {step:?} }})");
        let said = eval(&script);
        assert!(said["error"]["message"].as_str().is_some_and(|m| m.contains("more than 1024")), "{step:e}: {said}");
    }
    assert!(count(f64::NAN, 2.0, 1.0, 1024).is_err());
}
