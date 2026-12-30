//! What `waveglass read` holds in memory of a long file, and of a long pipe: a piece of it, never the whole.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::alloc::{GlobalAlloc, Layout, System};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

use waveglass::protocols::Protocols;
use waveglass::worker::{recorded, Given};
use waveglass_dsp::recording::Format;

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
static SILENCE: [u8; MIB] = [0; MIB];

#[test]
fn a_long_file_and_a_long_pipe_are_never_held_whole() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap();
    let with = Protocols::new(root, PathBuf::new());
    let dir = std::env::temp_dir().join(format!("waveglass-long-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    // eight bytes a sample at the lowest rate: many bytes with little in them to compute
    let given = Given { format: Some(Format::Cf32), rate: Some(250_000), centre: Some(433_920_000.0) };
    let most = |file: &Path, mib: usize| {
        let before = NOW.load(Relaxed);
        MOST.store(before, Relaxed);
        let said = recorded(file, given, &with).unwrap();
        assert_eq!((said["status"].as_str(), said["seconds"].as_f64()), (Some("no_match"), Some((mib as f64 * 0.524_288 * 1e3).round() / 1e3)), "{said}");
        MOST.load(Relaxed) - before
    };
    let of_file = |mib: usize| {
        let file = dir.join("long");
        std::fs::File::create(&file).unwrap().set_len((mib * MIB) as u64).unwrap(); // a hole reads as silence
        most(&file, mib)
    };
    let of_pipe = |mib: usize| {
        let pipe = dir.join(format!("pipe-{mib}"));
        assert!(Command::new("mkfifo").arg(&pipe).status().unwrap().success());
        let into = pipe.clone();
        let writer = std::thread::spawn(move || {
            let mut pipe = std::fs::OpenOptions::new().write(true).open(into).unwrap();
            for _ in 0..mib { pipe.write_all(&SILENCE).unwrap(); }
        });
        let most = most(&pipe, mib);
        writer.join().unwrap();
        most
    };
    for (what, short, long) in [("a file", of_file(4), of_file(24)), ("a pipe", of_pipe(4), of_pipe(24))] {
        println!("{what}: {short} bytes held for 4 MiB, {long} for 24");
        assert!(long < short + 4 * MIB, "{what} is held whole: {short} bytes for 4 MiB, {long} for 24");
    }
    std::fs::remove_dir_all(&dir).unwrap();
}
