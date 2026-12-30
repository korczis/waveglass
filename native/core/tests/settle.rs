//! How many samples are passed over after a retune, until those of the new frequency arrive.
use spectrum_core::pace::HELD;
use spectrum_core::settle::Settle;

const MS: u64 = 1_000_000;
/// How many samples are passed over of reads of `count` that come at these nanoseconds.
fn over(s: &mut Settle, count: usize, at: impl IntoIterator<Item = u64>) -> usize {
    let mut all = 0;
    for at in at {
        let n = s.passes(count, at);
        all += n;
        if n < count { return all; }
    }
    panic!("{all} and no end")
}

#[test]
fn the_buffer_being_filled_and_what_the_radio_needs_are_passed_over() {
    let live = (1..).map(|n| n * 60 * MS);
    assert_eq!(over(&mut Settle::new(2_000_000, 120 * MS, 131_072), 131_072, live.clone()), 371_072);
    assert_eq!(over(&mut Settle::new(2_000_000, 120 * MS, 0), 1_000, live), 240_000, "a stream that was started after it holds nothing old");
}

#[test]
fn a_reader_held_up_after_it_passes_over_no_less() {
    // 400 ms late it finds six buffers at once
    assert_eq!(over(&mut Settle::new(2_000_000, 120 * MS, 131_072), 32_768, std::iter::repeat(400 * MS)), 371_072);
}

#[test]
fn buffers_handed_on_late_show_by_their_haste() {
    // four of them were full before the setting, and nobody had said so: 524288 samples within a millisecond
    let at = |n: u64| if n < 16 { MS } else { MS + (n - 15) * 32_768 * 500 };
    assert_eq!(over(&mut Settle::new(2_000_000, 120 * MS, 131_072), 32_768, (0..).map(at)), 524_288 - 2_000 + 240_000);
}

#[test]
fn it_ends_whatever_the_numbers() {
    assert_eq!(over(&mut Settle::new(2_000_000, 0, u64::MAX), 1 << 20, std::iter::repeat(0)), HELD as usize, "a source that keeps no time");
    let mut s = Settle::new(u32::MAX, u64::MAX, u64::MAX);
    assert_eq!((s.passes(usize::MAX, u64::MAX), s.passes(1, 0), s.passes(0, 0)), ((u64::MAX / 2 + HELD) as usize, 0, 0));
}
