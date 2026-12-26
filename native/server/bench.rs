//! What the programs cost: one line a figure, by the module it is of. `--check` refuses a figure past
//! its bound (exit 1); the bounds leave a loaded CI runner room and still catch a tenfold loss.
use std::io::{Read, Write};
use std::net::TcpStream;
use std::process::Command;
use std::sync::Arc;
use std::time::Instant;

use serde_json::json;
use waveglass::gate::passes;
use waveglass::http::Server;
use waveglass::rooms::Rooms;
use waveglass::mcp::{describe, serve, Api};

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
    let rooms = Rooms::new(std::time::Duration::ZERO, std::time::Duration::from_secs(90));
    let item = json!({ "after": 0, "say": ["x".repeat(2000)] }).to_string();
    figure("native/server/rooms.rs: a frame said and heard", fastest(200, || {
        for side in [0, 1] {
            assert_eq!(rooms.exchange("0123456789abcdef0123456789abcdef", side, &item).0, 200);
        }
    }), 5.0);
    figure("native/server/http.rs: a request and its answer", fastest(100, || {
        let mut to = TcpStream::connect(at).expect("it listens");
        to.write_all(b"GET / HTTP/1.1\r\n\r\n").expect("it reads");
        let mut said = String::new();
        to.read_to_string(&mut said).expect("it answers");
        assert!(said.ends_with("{}"));
    }), 20.0);
    server.stop();
    figure("native/server/main.rs and native/server/lib.rs: the program starts", fastest(10, || {
        assert_eq!(Command::new(env!("CARGO_BIN_EXE_waveglass")).output().expect("it runs").status.code(), Some(2));
    }), 200.0);
    if std::env::args().any(|a| a == "--check") && wrong > 0 {
        std::process::exit(1);
    }
}
