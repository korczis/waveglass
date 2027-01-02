//! What the core costs. `--check` fails past the bounds, which leave a hosted runner room.
//! (native/core/lib.rs only names the modules: there is nothing of it to measure.)
use std::hint::black_box;
use std::time::Instant;

use spectrum_core::block::{Block, Format, Joint};
use spectrum_core::follow::{Band, Follow};
use spectrum_core::even_row::find;
use spectrum_core::interference::{Interference, Sight as Air};
use spectrum_core::ledger::{Ledger, Look};
use spectrum_core::pace::Pace;
use spectrum_core::plan::{Person, Plan, Sight};
use spectrum_core::ring::Ring;
use spectrum_core::settle::Settle;
use spectrum_core::sound::{joined, Numbers, Piece, Store};
use spectrum_core::signals::Hit;
use spectrum_core::watch::{Frame, Watch};
use spectrum_core::sweep::{Cycle, Stalest, Sweep, Tour, Windows};

fn main() {
    let check = std::env::args().any(|a| a == "--check");
    let mut past = 0;
    let mut figure = |what: &str, us: f64, bound: f64| {
        println!("{what}: {us:.2} us of {bound}{}", if us < bound { "" } else { "  <- past its bound" });
        past += usize::from(us >= bound);
    };
    // everything an RTL-SDR reaches, in pieces of 10 kHz
    let windows = Windows::new(24_000_000, 1_766_000_000, 2_400_000, 20_000).expect("windows");
    let (half, hole) = windows.used();
    let mut seen = Ledger::new(10_000);
    let t = Instant::now();
    for n in 0..windows.count() {
        seen.look(&Look { centre: windows.at(n), half, hole, at: n as i64, time: 100, hits: &[] }, |r| (r.start / 1_000_000) as i16);
    }
    figure("native/core/ledger.rs: a look recorded", t.elapsed().as_secs_f64() * 1e6 / windows.count() as f64, 1_000.0);
    let t = Instant::now();
    for _ in 0..20 { black_box(seen.survey(24_000_000, 1_766_000_000, 1_000)); }
    figure("native/core/ledger.rs: a survey of the whole range", t.elapsed().as_secs_f64() * 1e6 / 20.0, 50_000.0);
    let mut plan = Person(false).or(Sweep::new(windows, 0, Cycle::default().mixed(7, 3, Stalest)));
    let t = Instant::now();
    for now in 0..2_000 { black_box(plan.next(&Sight { now, dial: 0, freq: 0, rate: 2_400_000, reach: 1_010_000, settled: true, planned: &[], live: &[], seen: &seen })); }
    figure("native/core/plan.rs, native/core/sweep.rs: the next window", t.elapsed().as_secs_f64() * 1e6 / 2e3, 2_000.0);
    let mut follow = Follow::new(Band { edges: Some((446_000_000, 446_200_000)), width: 12_500, step: 12_500, stay: 1_000 });
    let open: Vec<i64> = (0..16).map(|k| 446_006_250 + k * 12_500).collect();
    let mut dial = 0;
    let t = Instant::now();
    for now in 0..100_000 {
        if let spectrum_core::plan::Want::Go(s) = follow.next(&Sight { now, dial, freq: 446_100_000, rate: 2_000_000, reach: 810_000, settled: true, planned: &open, live: &[], seen: &seen }) { dial = s.listen.unwrap_or(dial); }
    }
    figure("native/core/follow.rs: a reading", t.elapsed().as_secs_f64() * 10.0, 20.0);
    let mut joint = Joint::default();
    let t = Instant::now();
    for n in 0..1_000_000u64 { black_box(joint.take(&Block { source: 0, epoch: 0, first: n * 100, count: 100, rate: 8_000_000, centre: 98_000_000, format: Format::I8 })); }
    figure("native/core/block.rs: a thousand blocks joined", t.elapsed().as_secs_f64() * 1e3, 500.0);
    let mut pace = Pace::default();
    let t = Instant::now();
    for _ in 0..1_000_000 { black_box(pace.races(32_768, 8_000_000, 4_096_000)); }
    figure("native/core/pace.rs: a thousand reads", t.elapsed().as_secs_f64() * 1e3, 500.0);
    let mut settle = Settle::new(8_000_000, 120_000_000, 131_072);
    let t = Instant::now();
    for n in 0..1_000_000u64 { black_box(settle.passes(32_768, n * 4_096_000)); }
    figure("native/core/settle.rs: a thousand reads", t.elapsed().as_secs_f64() * 1e3, 500.0);
    // a minute of the channel, 400,000 samples a second in blocks of 20 ms, and then on
    let mut ring = Ring::new(96_000_000);
    let bytes: std::sync::Arc<[u8]> = vec![0; 32_000].into();
    let block = |n: u64| Block { source: 0, epoch: 0, first: n * 8_000, count: 8_000, rate: 400_000, centre: 98_000_000, format: Format::I16 };
    for n in 0..3_000 { ring.put(block(n), bytes.clone()).expect("taken"); }
    let t = Instant::now();
    for n in 3_000..103_000 { black_box(ring.put(block(n), bytes.clone())).expect("taken"); }
    figure("native/core/ring.rs: a thousand blocks kept", t.elapsed().as_secs_f64() * 1e4, 1_000.0);
    let t = Instant::now();
    for _ in 0..200 { black_box(ring.last(u64::MAX)); }
    figure("native/core/ring.rs: a minute cut out", t.elapsed().as_secs_f64() * 1e6 / 200.0, 5_000.0);

    // the sound of a minute with its numbers, kept to be sent again; a piece of it; a recording put together
    let (mut numbers, mut store, samples) = (Numbers::new(48_000, 1), Store::new(2_880_000, 48_000), vec![1; 3_840]);
    let t = Instant::now();
    for _ in 0..6_000 { store.put(numbers.block(&samples, 0)); }
    figure("native/core/sound.rs: a minute numbered and kept", t.elapsed().as_secs_f64() * 1e6 / 2.0, 200_000.0);
    let t = Instant::now();
    for n in 0..1_000 { black_box(store.cut(Piece { run: 1, first: 3_000_000 + n * 1_000, count: 4_800 })); }
    figure("native/core/sound.rs: a piece cut out", t.elapsed().as_secs_f64() * 1e6 / 1e3, 500.0);
    let ten: Vec<Vec<u8>> = (0..500).map(|_| numbers.block(&samples, 0)).enumerate().filter(|(n, _)| n % 9 > 0).map(|(_, b)| b).collect();
    let t = Instant::now();
    black_box(joined(ten, 48_000, u64::MAX));
    figure("native/core/sound.rs: ten seconds put together", t.elapsed().as_secs_f64() * 1e6, 100_000.0);
    let mut watch = Watch::new(10_000, |_| 6_250);
    let (db, hits) = (vec![-80.0; 1024], (0..32).map(|k| Hit { hz: 99_100_000 + k * 25_000, db: -40.0, snr: 40.0, name: None }).collect::<Vec<_>>());
    for at in 0..2_000 { watch.see(&Frame { at: at * 100, freq: 100_000_000, rate: 2_400_000, db: &db, hits: &hits }); }
    figure("native/core/watch.rs, native/core/signals.rs: a frame of 32 peaks", t.elapsed().as_secs_f64() * 1e6 / 2e3, 2_000.0);
    // a whole frame of 1024 bins with a row of sixteen lines and eight more beside it; every fifth look searches
    let bins: Vec<usize> = (0..16).map(|k| 20 + k * 41).chain([31, 77, 183, 290, 411, 777, 852, 940]).collect();
    let floor = vec![-60.0f32; 1024];
    let mut db = floor.clone();
    for i in &bins { db[*i] = -45.0; }
    let sight = Air { freq: 151_000_000, rate: 2_400_000, fft: 16_384, db: &db, floor: &floor, bands: &[], step: 12_500, occupied: 12_500 };
    let mut lines = Interference::default();
    for _ in 0..100 { lines.see(&sight, |_| false); }
    let t = Instant::now();
    for _ in 0..1_000 { lines.see(black_box(&sight), |_| false); }
    assert_eq!(lines.rows().map(<[_]>::len), Some(1));
    figure("native/core/interference.rs: a frame of 24 lines, 16 of them a row", t.elapsed().as_secs_f64() * 1e6 / 1e3, 4_000.0);
    let mut xs: Vec<i64> = bins.iter().map(|i| (149.8e6 + (*i as f64 + 0.5) * 2_343.75) as i64).collect();
    xs.sort_unstable();
    let t = Instant::now();
    for _ in 0..200 { black_box(find(black_box(&xs), 2_930, &[12_500, 25_000, 100_000])); }
    figure("native/core/even_row.rs: a row of 16 among 24 lines", t.elapsed().as_secs_f64() * 1e6 / 200.0, 20_000.0);
    // the worst case: lines at random, among which there is no row to end the search early
    let mut dice = 7u32;
    let mut xs: Vec<i64> = (0..42).map(|_| { dice = dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223); 26_000_000 + (f64::from(dice) / 4_294_967_296.0 * 2e6) as i64 }).collect();
    xs.sort_unstable();
    let t = Instant::now();
    for _ in 0..200 { black_box(find(black_box(&xs), 2_441, &[10_000, 12_500, 25_000, 100_000])); }
    figure("native/core/even_row.rs: no row among 42 lines at random", t.elapsed().as_secs_f64() * 1e6 / 200.0, 20_000.0);
    if check && past > 0 { std::process::exit(1); }
}
