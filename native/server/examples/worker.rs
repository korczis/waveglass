//! The smallest worker: a radio process in a page of Rust, with no radio in it. Copy it to serve a receiver
//! waveglass has no driver for. The contract is in supervisor.rs; the API a real one serves is server/openapi.json.
use std::io::{stdin, Read};
use std::sync::Mutex;

use serde_json::{json, Value};
use waveglass::http::Server;
use waveglass::supervisor::{SECRET_ENV, SECRET_HEADER};

fn main() {
    let secret = std::env::var(SECRET_ENV).expect("a worker is started by waveglass, which gives it a secret");
    // the server is gone when our input ends, and so are we
    std::thread::spawn(|| {
        let _ = stdin().read_to_end(&mut Vec::new());
        std::process::exit(0);
    });
    let server = Server::bind("127.0.0.1:0").expect("a loopback port");
    println!("{}", json!({ "waveglass": "worker/1", "port": server.addr().port() }));
    let tuning = Mutex::new(json!({ "freq": 98_000_000, "mode": "wfm" }));
    server.serve(&[("Content-Type", "application/json")], move |asked| {
        if asked.header(&SECRET_HEADER.to_lowercase()) != secret {
            return (401, Some(json!({ "error": "this radio answers its own server only" }).to_string()));
        }
        let mut now = tuning.lock().unwrap();
        let (status, said) = match (asked.method.as_str(), asked.path.as_str()) {
            ("GET", "/healthz") => (200, json!({ "ok": true, "streaming": false, "error": (now["freq"] == 0).then_some("there is nothing at 0 Hz") })),
            ("GET", "/api/params") => (200, now.clone()),
            ("POST", "/api/tune") => match asked.body(4096).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) {
                Some(Value::Object(update)) if update.keys().all(|k| !now[k].is_null()) => {
                    update.into_iter().for_each(|(k, v)| now[k] = v);
                    (200, now.clone())
                }
                _ => (400, json!({ "error": "a tuning is an object of freq and mode" })),
            },
            _ => (404, json!({ "error": "not found" })),
        };
        (status, Some(said.to_string()))
    });
}
