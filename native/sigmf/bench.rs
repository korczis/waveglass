//! What a saved minute costs. `--check` fails past the bounds, which leave a hosted runner room.
use std::hint::black_box;
use std::time::Instant;

use sigmf::{read, write, About};
use spectrum_core::block::{Block, Format};
use spectrum_core::ring::Ring;

fn main() {
    let check = std::env::args().any(|a| a == "--check");
    let mut ring = Ring::new(96_000_000);
    let bytes: std::sync::Arc<[u8]> = vec![1; 32_000].into();
    for n in 0..3_000 { ring.put(Block { source: 0, epoch: 0, first: n * 8_000, count: 8_000, rate: 400_000, centre: 98_000_000, format: Format::I16 }, bytes.clone()).expect("taken"); }
    let mut out = Vec::with_capacity(97_000_000);
    let t = Instant::now();
    write(&mut out, &ring.last(u64::MAX), &About { name: "a", ended: 1e9, ..About::default() }).expect("written");
    let wrote = t.elapsed().as_secs_f64() * 1e3;
    let t = Instant::now();
    for _ in 0..100 { black_box(read(&out)).expect("read"); }
    let read = t.elapsed().as_secs_f64() * 1e4;
    let mut past = 0;
    for (what, took, unit, bound) in [("native/sigmf/lib.rs, native/sigmf/tar.rs: a minute written", wrote, "ms", 500.0), ("native/sigmf/lib.rs, native/sigmf/tar.rs: a minute opened", read, "us", 1_000.0)] {
        println!("{what}: {took:.2} {unit} of {bound}{}", if took < bound { "" } else { "  <- past its bound" });
        past += usize::from(took >= bound);
    }
    if check && past > 0 { std::process::exit(1); }
}
