//! The layers stay apart (rule project.layers-stay-apart): what each may stand on, read from the crates'
//! manifests and the modules' own words.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::fs;
use std::path::PathBuf;

const RADIO: [&str; 2] = ["waveglass_radio", "waveglass_dsp"];
/// The modules of the server that hold a radio of their own; every other one reaches a radio over HTTP.
const HOLDS: [&str; 3] = ["main.rs", "web.rs", "worker.rs"];
const NETWORK: [&str; 7] = ["ureq", "tungstenite", "webrtc", "tokio", "std::net", "TcpStream", "UdpSocket"];

fn native(path: &str) -> PathBuf {
    PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/..")).join(path)
}
/// Every module of a crate by its path in it, in each folder below too. Another crate's folder is its own, what is
/// built is nobody's, and a test or an example may reach what the layer it stands beside may not.
fn sources(dir: &str) -> Vec<(String, String)> {
    let (mut all, mut folders) = (Vec::new(), vec![native(dir)]);
    while let Some(folder) = folders.pop() {
        for path in fs::read_dir(&folder).unwrap().map(|e| e.unwrap().path()) {
            let name = path.strip_prefix(native(dir)).unwrap().to_str().unwrap().replace('\\', "/");
            if path.is_dir() {
                if !["tests", "examples", "target"].contains(&name.as_str()) && !path.join("Cargo.toml").exists() { folders.push(path); }
            } else if name.ends_with(".rs") && !name.starts_with("bench") {
                all.push((name, fs::read_to_string(path).unwrap()));
            }
        }
    }
    all.sort();
    all
}
/// The lines of code that name what this layer may not; a comment may.
fn reaches(name: &str, source: &str, banned: &[&str]) -> Vec<String> {
    source.lines().map(|l| l.split("//").next().unwrap()).flat_map(|l| banned.iter().filter(move |b| l.contains(**b))).map(|b| format!("{name} reaches {b}")).collect()
}

// native/core stands below all: it depends on nothing, which its own tests/pure.rs holds
#[test]
fn no_layer_reaches_up_or_sideways() {
    let web: Vec<String> = sources("server").iter().filter(|(n, _)| !HOLDS.contains(&n.as_str())).flat_map(|(n, s)| reaches(n, s, &RADIO)).collect();
    assert_eq!(web, Vec::<String>::new(), "only {HOLDS:?} hold a radio");
    for dir in ["radio", "."] {
        let found: Vec<String> = sources(dir).iter().flat_map(|(n, s)| reaches(n, s, &NETWORK)).collect();
        assert_eq!(found, Vec::<String>::new(), "native/{dir} opens no connection");
    }
    for (crate_, may) in [("radio/Cargo.toml", &["waveglass-dsp", "spectrum-core", "waveglass-profile", "libloading", "serde", "serde_json"][..]), ("Cargo.toml", &["algoglyph-kernels", "serde_json", "spectrum-core", "waveglass-profile", "sigmf"])] {
        let text = fs::read_to_string(native(crate_)).unwrap();
        let needs = text.split("[dependencies]\n").nth(1).unwrap().split("\n[").next().unwrap();
        let named: Vec<&str> = needs.lines().filter(|l| !l.starts_with('#')).filter_map(|l| l.split_once(" = ")).map(|(n, _)| n).collect();
        assert_eq!(named, may, "native/{crate_}");
    }
}

/// `println!` ends the thread that spoke once nobody reads: what serves speaks through log.rs.
#[test]
fn nothing_that_serves_dies_of_its_own_log() {
    let found: Vec<String> = ["server", "radio", "core", "sigmf", "profile", "rhai", "survey", "json", "."].iter().flat_map(|dir| sources(dir)).flat_map(|(n, s)| reaches(&n, &s, &["print!(", "println!(", "dbg!("])).collect();
    assert_eq!(found, Vec::<String>::new(), "say! and complain! are for the log");
}

#[test]
fn the_check_refuses_what_it_must() {
    let read: Vec<String> = sources("server").into_iter().map(|(n, _)| n).collect();
    for name in ["main.rs", "jobs.rs", "jobs/decode.rs", "jobs/scan.rs", "jobs/watch.rs"] {
        assert!(read.iter().any(|n| n == name), "{name} is not read");
    }
    assert!(!read.iter().any(|n| n.starts_with("tests/") || n.starts_with("examples/") || n == "bench.rs"), "{read:?}");
    assert!(!HOLDS.contains(&"jobs/web.rs"), "a module in a folder is named by its whole path, so it is not taken for one that holds a radio");
    assert_eq!(reaches("gateway.rs", "// waveglass_radio is not for it\nuse waveglass_radio::engine::Radio;", &RADIO), ["gateway.rs reaches waveglass_radio"]);
    assert_eq!(reaches("hub.rs", "eprintln!(\"gone\");", &["println!("]), ["hub.rs reaches println!("]);
    assert_eq!(reaches("engine.rs", "let s = std::net::TcpStream::connect(at);", &NETWORK), ["engine.rs reaches std::net", "engine.rs reaches TcpStream"]);
}
