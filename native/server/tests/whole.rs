//! A recording over a line that loses packets is what the radio made, bit for bit, where the line can carry it; where
//! it cannot, every gap is counted and silent for its length. Two real peers of the library (tests/lossy/mod.rs).
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;
mod lossy;

use std::sync::{PoisonError, RwLock};
use std::time::Duration;

use lossy::{cost, pairs, recorded, Case, Got};
use spectrum_core::sound::SAMPLE;

/// Who measures the live sound is alone: the other tests of this file wait.
static ALONE: RwLock<()> = RwLock::new(());

/// Whether the machine was quick enough to say what a listener has. A cushion of 0.6 s hides a stop of 0.2 s, and one
/// wake in a hundred that is 40 ms late; past that the silence may be the machine's own. Then nothing is judged here, and
/// the test says so. Where CI is set it has to judge, so there a slow machine is a failure of its own name.
fn quick_enough<'a>(all: impl Iterator<Item = &'a Got>) -> bool {
    let (most, latest) = all.fold((Duration::ZERO, Duration::ZERO), |(a, b), got| (a.max(got.late.0), b.max(got.late.1)));
    let quick = most <= Duration::from_millis(40) && latest <= Duration::from_millis(200);
    println!("this machine woke {most:?} late once in a hundred times, {latest:?} at the most: {}", if quick { "judged" } else { "NOT JUDGED, the machine was too slow to tell" });
    assert!(quick || std::env::var_os("CI").is_none(), "the machine was too slow to tell, and here it has to: {most:?} and {latest:?} late");
    quick
}

/// The recording is as long as the sound was, and all of it is the radio's or a counted silence.
fn true_to(got: &Got) -> u64 {
    assert!(got.whole.known);
    assert_eq!(got.whole.samples.len(), got.sent.len(), "its length");
    let (mut at, mut silent) = (0, 0);
    for gap in &got.whole.gaps {
        let (from, to) = (gap.at as usize * SAMPLE, (gap.at + gap.count) as usize * SAMPLE);
        assert!(got.whole.samples[at..from] == got.sent[at..from], "bit for bit up to the gap at {}", gap.at);
        assert!(got.whole.samples[from..to].iter().all(|b| *b == 0) && !gap.about);
        (at, silent) = (to, silent + gap.count);
    }
    assert!(got.whole.samples[at..] == got.sent[at..], "bit for bit after the last gap");
    assert!(got.held <= got.room, "{} kept of {}", got.held, got.room);
    silent
}

#[test]
fn single_losses_and_losses_in_a_row_leave_a_recording_whole() {
    let _beside = ALONE.read().unwrap_or_else(PoisonError::into_inner);
    for (loss, run, delay) in [(0.005, 1.0, (15.0, 25.0)), (0.005, 4.0, (15.0, 25.0)), (0.005, 1.0, (40.0, 60.0))] {
        let got = recorded(Case { loss, run, delay, ..Case::default() });
        assert_eq!(true_to(&got), 0, "{loss} in runs of {run} at {delay:?}: {:?}", got.whole.gaps);
        assert!(got.packets.0 > 200, "{:?}", got.packets);
    }
}

#[test]
#[ignore = "the live sound stays away after an outage of seconds, with the repair and without: parked until the branch fix/sound-returns-after-an-outage is on main"]
fn after_an_outage_the_sound_returns_and_the_repair_does_not_delay_it() {
    let _alone = ALONE.write().unwrap_or_else(PoisonError::into_inner);
    // an easy line, one there and back in 100 ms and one in 200 ms with losses in a row, and one that takes little more than
    // the live sound; after an outage of 4 s there is enough to ask for that the pieces grow. What is judged is the time
    // after it: how long the line itself takes to come back is a matter of its timers, with the repair or without
    let easy = Case { delay: (15.0, 25.0), pause: Duration::from_secs(4), after: 10.0, ..Case::default() };
    let bad = Case { loss: 0.005, run: 4.0, ..easy };
    let narrow = Case { takes: Some(400_000.0), ..easy };
    let mut lines = Vec::new();
    for (name, line) in [("easy", easy), ("100 ms", Case { delay: (40.0, 60.0), ..bad }), ("200 ms", Case { delay: (80.0, 120.0), ..bad }), ("narrow", narrow)] {
        // both at once, so that the machine's own unrest is the same for both
        let (with, without) = std::thread::scope(|s| {
            let without = s.spawn(|| recorded(Case { again: false, ..line }));
            (recorded(line), without.join().unwrap())
        });
        for (repair, got) in [("with", &with), ("without", &without)] {
            println!("{name}, {repair} the repair: {:.1} s, the sound back after {:?} s; silent for the listener {:.2} s, {:.2} of the last 10; {} samples lost live, {} asked for, {} at a time at the most, {} missing in the file; blocks a second {:?}, packets {:?}; woke {:?} late",
                got.lasted, got.back, got.silent, got.silent_after, got.lost, got.asked, got.largest, got.whole.gaps.iter().map(|g| g.count).sum::<u64>(), got.blocks, got.flow, got.late);
        }
        lines.push((name, with, without));
    }
    // all four are told before one is judged
    if !quick_enough(lines.iter().flat_map(|(_, with, without)| [with, without])) { return; }
    for (name, with, without) in &lines {
        let (silent, lost) = (true_to(with), true_to(without));
        assert!(with.back.is_some() && without.back.is_some(), "{name}: the sound never came back");
        assert!(silent <= with.lost && (without.asked, lost) == (0, without.lost), "{name}");
        assert!(with.lost > 100_000, "{name}: the outage is in the recording, {} lost", with.lost);
        // what is heard is no worse than without; half a second of ten is let pass for chance
        assert!(with.silent_after <= without.silent_after + 0.5, "{name}: {} s silent, {} without the repair", with.silent_after, without.silent_after);
        if *name == "easy" { assert_eq!((silent, with.largest), (0, 4_800), "so little is asked for in the smallest pieces"); }
    }
}

#[test]
fn the_live_sound_pays_nothing_for_the_pieces_on_a_connection_that_lives() {
    let _alone = ALONE.write().unwrap_or_else(PoisonError::into_inner);
    // on what the connection survives; six seconds are kept from the recorder, so that they are asked for while the
    // sound goes on: the listener has all of it, and must have as much of it with the pieces beside it as without
    let easy = Case { delay: (15.0, 25.0), withheld: Duration::from_secs(6), seconds: 20.0, ..Case::default() };
    let single = Case { loss: 0.005, ..easy };
    // with 0.5 % of single losses a connection of 100 ms there and back carries about 1.22 packets / (0.1 s x sqrt 0.005),
    // 200 kB a second, no more than the sound itself: there the loss is 0.1 %, for 460
    let far = Case { loss: 0.001, delay: (40.0, 60.0), ..single };
    // eight seconds at 200 ms there and back, of a radio that keeps twelve: one question at a time and 0.1 s a question it
    // would let go of the last of them first, so the pieces must grow, and the listener not pay for that either
    let long = Case { delay: (95.0, 105.0), withheld: Duration::from_secs(8), keeps: Duration::from_secs(12), ..easy };
    // the four lines without random losses at once, then each line with them: six pairs, twelve recordings, side by side
    let mut lines: Vec<(&str, Vec<(Got, Got)>)> = std::thread::scope(|s| {
        let runs = [("easy", easy), ("a pause of 300 ms", Case { pause: Duration::from_millis(300), ..easy }), ("narrow", Case { takes: Some(400_000.0), ..easy }), ("much is owed", long)]
            .map(|(name, line)| s.spawn(move || (name, pairs(line, line.seed..=line.seed, 1))));
        runs.into_iter().map(|run| run.join().unwrap()).collect()
    });
    for (name, line) in [("single losses", single), ("single losses, 100 ms there and back", far)] { lines.push((name, pairs(line, 1..=6, 6))); }
    for (name, runs) in &lines {
        for (n, (with, without)) in runs.iter().enumerate() {
            for (repair, got) in [("with", with), ("without", without)] {
                println!("{name}, pair {}, {repair} the repair: silent for the listener {:.2} s of {:.1}; {} samples asked for, {} at a time at the most, {} missing in the file; blocks a second {:?}, packets {:?}; woke {:?} late",
                    n + 1, got.silent, got.lasted, got.asked, got.largest, got.whole.gaps.iter().map(|g| g.count).sum::<u64>(), got.blocks, got.flow, got.late);
            }
        }
        let (each, mean, worst) = cost(runs);
        println!("{name}: the pieces cost {mean:.2} s on average, {worst:.2} at the worst: {each:.2?}; the largest of each pair {:?}", runs.iter().map(|(with, _)| with.largest).collect::<Vec<_>>());
    }
    // the file is judged on any machine and of every pair, the listener's silence on a machine that is quick enough
    for (name, runs) in &lines {
        for (with, without) in runs {
            assert_eq!((true_to(with), true_to(without)), (0, without.lost), "{name}");
            assert!(without.lost >= 5 * 48_000 && with.asked >= with.lost, "{name}: enough was asked for");
        }
    }
    if !quick_enough(lines.iter().flat_map(|(_, runs)| runs.iter().flat_map(|(with, without)| [with, without]))) { return; }
    for (name, runs) in &lines {
        // Why a mean: which packets a line loses is another draw with the pieces than without, for their packets take a
        // part of the draws. One loss at a bad place is a second of silence, with the pieces or without. So one pair of a
        // line with random losses tells the draw and not the cost; six tell the cost. The bound is the one of a single pair.
        // 0.6 s of the silence are the player's first filling.
        let (each, mean, _) = cost(runs);
        let lived = each.iter().flatten().count();
        assert!(lived * 3 >= runs.len() * 2, "{name}: the connection itself lived in {lived} of {} pairs only", runs.len());
        assert!(mean <= 0.5, "{name}: the pieces cost {mean:.2} s of silence on average: {each:.2?}");
    }
    let largest = |name| lines.iter().find(|(n, _)| *n == name).unwrap().1[0].0.largest;
    assert_eq!(largest("easy"), 4_800, "little is asked for in the smallest pieces");
    assert!(largest("much is owed") >= 9_600, "and much in larger ones: {}", largest("much is owed"));
}

#[test]
fn a_connection_that_dies_ends_the_recording_in_silence_that_is_told() {
    let _beside = ALONE.read().unwrap_or_else(PoisonError::into_inner);
    for again in [true, false] {
        let got = recorded(Case { pause: Duration::from_secs(3600), seconds: 7.0, patience: Duration::from_secs(3), again, ..Case::default() });
        assert!(got.lost > 4 * 48_000 && got.back.is_none(), "five seconds of it, {} samples", got.lost);
        assert_eq!(true_to(&got), got.lost, "and all of them are told");
        let end = got.whole.gaps.last().expect("it is not whole");
        assert_eq!((end.at + end.count) as usize * SAMPLE, got.whole.samples.len(), "to its end");
    }
}

#[test]
fn a_pause_the_live_sound_does_not_survive_comes_back_from_the_radio() {
    let _beside = ALONE.read().unwrap_or_else(PoisonError::into_inner);
    let got = recorded(Case { pause: Duration::from_millis(2500), seconds: 9.0, ..Case::default() });
    assert_eq!(true_to(&got), 0, "{:?}", got.whole.gaps);
    assert!(got.lost > 10_000 && got.asked >= got.lost, "the live sound dropped {} samples, {} were asked for", got.lost, got.asked);
}

#[test]
fn what_the_radio_has_no_more_is_a_counted_silence_of_its_length() {
    let _beside = ALONE.read().unwrap_or_else(PoisonError::into_inner);
    // it keeps half a second: when the line is back, most of the pause is gone
    let got = recorded(Case { pause: Duration::from_millis(2500), seconds: 7.0, patience: Duration::from_secs(3), keeps: Duration::from_millis(500), ..Case::default() });
    let silent = true_to(&got);
    assert!(silent > 0 && silent <= got.lost, "{silent} of {}", got.lost);
    // and with nobody to ask it is all of it
    let got = recorded(Case { pause: Duration::from_millis(2500), seconds: 7.0, again: false, ..Case::default() });
    assert_eq!((true_to(&got), got.asked), (got.lost, 0));
}
