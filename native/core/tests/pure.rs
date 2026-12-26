//! The core decides and does nothing else: no dependency, no clock, thread, file or network.
use std::path::Path;

#[test]
fn it_depends_on_nothing_and_reaches_for_nothing() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let manifest = std::fs::read_to_string(root.join("Cargo.toml")).unwrap();
    assert!(!manifest.contains("[dependencies"), "it has a dependency");
    let mut read = 0;
    for file in std::fs::read_dir(root).unwrap().map(|f| f.unwrap().path()).filter(|p| p.extension().is_some_and(|e| e == "rs") && !p.ends_with("bench.rs")) {
        let text = std::fs::read_to_string(&file).unwrap();
        for word in ["std::fs", "std::net", "std::io", "std::time", "std::thread", "std::sync", "std::env", "std::process", "std::ffi", "unsafe", "extern "] {
            assert!(!text.contains(word), "{}: {word}", file.display());
        }
        read += 1;
    }
    assert!(read >= 5, "{read} files read");
}
