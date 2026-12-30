//! What a lossy line makes of a recording, and what asking for the lost pieces costs the live sound. The same line twice:
//! with the pieces and without, side by side. One line of JSON a run, and one of what the pieces cost (seconds of silence).
//!
//!   cargo run --release --example whole -- [name=value ...]
//!
//!   seconds=30 seeds=1 (or 1-6: a pair each)   once=6 (pairs side by side)   loss=0.5 (percent)   run=1 (packets lost in a row, on average)   delay=80-120 (ms one way)
//!   pause=0 (ms in which nothing passes, once)   after=0 (s recorded once the sound is back)
//!   takes=- (kB a second the line carries)   withheld=0 (ms of live sound the recorder is not given: it asks for them)
//!   most=400 (ms of sound asked for at a time at the most)
#[allow(dead_code)]
#[path = "../tests/lossy/mod.rs"]
mod lossy;

use std::collections::BTreeMap;
use std::time::Duration;

use serde_json::json;

fn main() {
    let given: BTreeMap<String, String> = std::env::args().skip(1).filter_map(|a| a.split_once('=').map(|(k, v)| (k.into(), v.into()))).collect();
    let get = |k: &str, or: &str| given.get(k).cloned().unwrap_or_else(|| or.into());
    let number = |k: &str, or: &str| get(k, or).parse::<f64>().unwrap_or_else(|_| panic!("{k} is a number"));
    let delay = get("delay", "80-120");
    let (from, to) = delay.split_once('-').expect("delay is two numbers, as 80-120");
    let seeds = get("seeds", "1");
    let case = lossy::Case { loss: number("loss", "0.5") / 100.0, run: number("run", "1"), delay: (from.parse().expect("ms"), to.parse().expect("ms")), seconds: number("seconds", "30"),
        pause: Duration::from_secs_f64(number("pause", "0") / 1000.0), takes: get("takes", "-").parse::<f64>().ok().map(|k| k * 1000.0), after: number("after", "0"), withheld: Duration::from_secs_f64(number("withheld", "0") / 1000.0), most: (number("most", "400") * 48.0) as u32, ..lossy::Case::default() };
    let (first, last) = seeds.split_once('-').unwrap_or((&seeds, &seeds));
    let seeds = first.parse().expect("a seed")..=last.parse().expect("a seed");
    let runs = lossy::pairs(case, seeds.clone(), number("once", "6") as usize);
    let s = |n: u64| (n as f64 / 48.0).round() / 1000.0;
    for (seed, (with, without)) in seeds.zip(&runs) {
        for (again, got) in [(false, without), (true, with)] {
            println!("{}", json!({ "seed": seed, "again": again, "sound_s": s(got.sent.len() as u64 / 4), "live_missing_s": s(got.lost), "asked_s": s(got.asked), "largest_piece_s": s(got.largest.into()), "gaps": got.whole.gaps.len(),
                "gaps_s": s(got.whole.gaps.iter().map(|g| g.count).sum()), "bit_for_bit": got.whole.samples == got.sent, "lasted_s": got.lasted, "back_after_s": got.back, "listener_silent_s": got.silent, "listener_silent_at_the_end_s": got.silent_after,
                "kept_kB": got.held * 4 / 1000, "packets": got.packets.0, "packets_lost": got.packets.1, "blocks_a_second": got.blocks, "packets_a_second": got.flow, "machine_late_ms": [got.late.0.as_millis() as u64, got.late.1.as_millis() as u64] }));
        }
    }
    let (each, mean, worst) = lossy::cost(&runs);
    println!("{}", json!({ "cost_s": each, "mean_s": mean, "worst_s": worst, "whole_files": runs.iter().filter(|(with, _)| with.whole.samples == with.sent).count(), "pairs": runs.len(),
        "machine_late_ms": runs.iter().flat_map(|(a, b)| [a.late.1, b.late.1]).max().map(|d| d.as_millis() as u64) }));
}
