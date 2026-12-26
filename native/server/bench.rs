//! What the programs cost: one line a figure, by the module it is of. `--check` refuses a figure past
//! its bound (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss.
use std::io::{Read, Write};
use std::net::TcpStream;
use std::process::Command;
use std::sync::Arc;
use std::time::Instant;

use serde_json::json;
use waveglass::contract::check;
use waveglass::discovery::{beacon, Table};
use waveglass::gate::passes;
use waveglass::gateway::{self, Gateway};
use waveglass::guests::Guests;
use waveglass::http::Server;
use waveglass::mcp::{describe, serve, Api};
use waveglass::remote::{proof, public};
use waveglass::rendezvous::{self, Desk, Times};

/// The fastest of `n` runs, in milliseconds: the others measure the machine's other work.
fn fastest(n: usize, mut run: impl FnMut()) -> f64 {
    (0..n).map(|_| {
        let t = Instant::now();
        run();
        t.elapsed().as_secs_f64() * 1e3
    }).fold(f64::INFINITY, f64::min)
}

fn main() {
    let mut wrong = 0;
    let mut figure = |name: &str, ms: f64, bound: f64| {
        println!("{name}: {ms:.3} ms{}", if ms <= bound { "" } else { "  <- past its bound" });
        wrong += usize::from(ms > bound);
    };
    let api = Api::new("", "", "");
    let ask = |method: &str, params| format!("{}\n", json!({ "id": 1, "method": method, "params": params }));
    let say = |text: &str| {
        let mut out = Vec::new();
        serve(&api, text.as_bytes(), &mut out).expect("it answers");
        assert!(out.len() > 50);
    };
    let tools = ask("tools/list", json!({}));
    figure("native/server/mcp.rs: tools/list", fastest(200, || say(&tools)), 5.0);
    let station = ask("tools/call", json!({ "name": "entity", "arguments": { "kind": "station", "id": "99-1-mhz" } }));
    figure("native/server/mcp.rs: entity, one station", fastest(200, || say(&station)), 5.0);
    let audio: Vec<[f32; 2]> = (0..480_000).map(|i| [(i as f32 * 0.1).sin() / 2.0; 2]).collect();
    figure("native/server/mcp.rs: listen, 10 s of audio described", fastest(5, || { describe(&audio).expect("audio"); }), 1000.0);
    let schema = serde_json::from_str(include_str!("../../server/remote-radio.schema.json")).expect("a schema");
    let about = json!({ "schema": "waveglass-remote-radio/1", "id": "attic", "name": "Attic", "driver": "sim", "device": "Simulated radio",
        "simulated": true, "covers": [1, 6000], "modes": ["wfm", "nfm", "am"], "listen": "all", "tune": "key" });
    figure("native/server/contract.rs: a radio's record checked", fastest(200, || check(&about, &schema, "the radio").expect("it matches")), 1.0);
    // a stranger's request is judged before anything else is done with it
    figure("native/server/gate.rs: 1000 paths judged", fastest(50, || {
        for i in 0..500 {
            assert!(passes("POST", &format!("/radios/attic-{i}/call")).is_some());
            assert!(passes("POST", &format!("/radios/../{i}/call")).is_none());
        }
    }), 5.0);
    let server = Arc::new(Server::bind("127.0.0.1:0").expect("a port"));
    let (at, serving) = (server.addr(), server.clone());
    std::thread::spawn(move || serving.serve(&[], |_| (200, Some("{}".into()))));
    figure("native/server/http.rs: a request and its answer", fastest(100, || {
        let mut to = TcpStream::connect(at).expect("it listens");
        to.write_all(b"GET / HTTP/1.1\r\n\r\n").expect("it reads");
        let mut said = String::new();
        to.read_to_string(&mut said).expect("it answers");
        assert!(said.ends_with("{}"));
    }), 20.0);
    server.stop();
    let desk = Arc::new(Desk::new("", Times::default()).expect("a desk"));
    let server = Arc::new(Server::bind("127.0.0.1:0").expect("a port"));
    let (at, serving) = (server.addr(), server.clone());
    std::thread::spawn(move || rendezvous::serve(&serving, desk));
    figure("native/server/rendezvous.rs: the list of radios", fastest(100, || {
        let mut to = TcpStream::connect(at).expect("it listens");
        to.write_all(b"GET /radios HTTP/1.1\r\n\r\n").expect("it reads");
        let mut said = String::new();
        to.read_to_string(&mut said).expect("it answers");
        assert!(said.contains("radios"));
    }), 20.0);
    server.stop();
    // each beacon of the network, forged ones too
    let table = Table::default();
    let said = json!({ "id": "attic", "name": "Attic", "driver": "sim", "device": "Simulated radio", "simulated": true, "frame": "frame/1", "tune_needs_token": false });
    let raw = beacon(&said, 8073).expect("a beacon");
    figure("native/server/discovery.rs: a beacon heard", fastest(200, || {
        assert!(table.hear(&raw, [127, 0, 0, 1].into(), Instant::now()));
    }), 1.0);
    let gateway = Gateway::new(&["http://127.0.0.1:9"], Arc::new(Table::default()), gateway::Times::default()).expect("a gateway");
    figure("native/server/gateway.rs: the bridges listed", fastest(200, || assert_eq!(gateway.bridges().len(), 1)), 1.0);
    let sdp = format!("v=0\r\na=fingerprint:sha-256 AA\r\n{}", "a=candidate:1 1 udp 9 192.0.2.7 5 typ srflx raddr 192.0.2.8 rport 5\r\n".repeat(20));
    figure("native/server/remote.rs: an answer proven and cleared of addresses", fastest(200, || {
        assert!(proof("correct horse battery", "radio", &sdp).len() == 64 && !public(&sdp).contains("192.0.2.8"));
    }), 5.0);
    let file = std::env::temp_dir().join(format!("waveglass-bench-guests-{}.json", std::process::id()));
    let guests = Guests::new(&file.to_string_lossy());
    let last = (0..waveglass::guests::MOST).map(|i| guests.add(&format!("g{i}"), true, None).expect("a guest").key).last().expect("a key");
    figure("native/server/guests.rs: a caller looked up on a full list", fastest(200, || assert!(guests.who(|k| k == last).is_some())), 10.0);
    let _ = std::fs::remove_file(&file);
    figure("native/server/main.rs and native/server/lib.rs: the program starts", fastest(10, || {
        assert_eq!(Command::new(env!("CARGO_BIN_EXE_waveglass")).output().expect("it runs").status.code(), Some(2));
    }), 200.0);
    if std::env::args().any(|a| a == "--check") && wrong > 0 {
        std::process::exit(1);
    }
}
