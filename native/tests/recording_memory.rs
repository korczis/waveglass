//! What reading a recording holds in memory (native/recording.rs): no more for a long file than for a short one.
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

use serde_json::Value;
use waveglass_dsp::recording::{Format, Given, Reading};

struct Counted;
static NOW: AtomicUsize = AtomicUsize::new(0);
static MOST: AtomicUsize = AtomicUsize::new(0);
// SAFETY: the system's allocator does it all; beside it only two numbers are kept
unsafe impl GlobalAlloc for Counted {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        MOST.fetch_max(NOW.fetch_add(layout.size(), Relaxed) + layout.size(), Relaxed);
        System.alloc(layout)
    }
    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        NOW.fetch_sub(layout.size(), Relaxed);
        System.dealloc(at, layout);
    }
}
#[global_allocator]
static ALL: Counted = Counted;

const MIB: usize = 1 << 20;
/// A mebibyte of a band at 2.4 MS/s, heard over and over: its noise alone for 50 ms, then eight senders at once for a tenth of a second,
/// then its noise again.
/// The senders take every place the receiver has (algoglyph's `AT_ONCE`) in the first piece, where noise would take the
/// last ones some time later, and a longer file would seem to need more.
fn band() -> Vec<u8> {
    (0..MIB as u32 / 2).flat_map(|k| {
        let hiss = |n: u32| f64::from((k * 2 + n).wrapping_mul(2_654_435_761) >> 30) - 1.5;
        let on = (120_000..360_000).contains(&k) && k % 3_600 < 1_200;
        let (mut i, mut q) = (hiss(0), hiss(1));
        for n in (0..8).filter(|_| on) {
            let turn = f64::from(k) * std::f64::consts::TAU * (f64::from(n) * 250e3 - 950e3) / 2.4e6;
            (i, q) = (i + 14.0 * turn.cos(), q + 14.0 * turn.sin());
        }
        [i, q].map(|x| (127.5 + x).round() as u8)
    }).collect()
}

#[test]
fn a_long_recording_takes_no_more_memory_than_a_short_one() {
    let all: Value = serde_json::from_str(include_str!("../../server/protocols.json")).unwrap();
    let (records, piece) = (all["protocols"].as_array().unwrap(), band());
    // the most held at once while a file of so many MiB is read, whole or in its first pass alone
    let most = |mib: usize, whole: bool| {
        let given = Given { format: Some(Format::Cu8), rate: Some(2_400_000), centre: Some(433_920_000.0) };
        let before = NOW.load(Relaxed);
        MOST.store(before, Relaxed);
        let mut reading = Reading::new((mib * MIB) as u64, "x", given, records.clone());
        // one piece to see what it is, then all of them, once or twice
        for _ in 0..1 + mib * (1 + usize::from(whole)) { reading.take(&piece); }
        assert_eq!(reading.wants(), if whole { None } else { Some(0) });
        if whole { assert!(reading.answer()["report"]["bursts"].as_u64() >= Some(8)); }
        MOST.load(Relaxed) - before
    };
    // the first pass keeps a level of each 512 bytes until there are as many as in 256 MiB: both files are longer
    let (first, longer) = (most(300, false), most(1_200, false));
    // the second holds eight places of 1.25 s, 4 bytes for each 5 µs of it: 8 MB
    let (second, on) = (most(100, true), most(400, true));
    println!("the first pass: {first} bytes for 300 MiB, {longer} for 1200; the whole: {second} for 100 MiB, {on} for 400");
    assert!(longer <= first + MIB / 16 && on <= second + MIB / 4, "it grows: {first}, then {longer}; {second}, then {on}");
    assert!(second > 8_000_000, "not every place was taken, so this shows no bound: {second}");
    assert!(first.max(on) < 20 * MIB, "more than its bound: {first}, {on}");
}
