//! The `waveglass` program: `mcp` is the MCP server, `rendezvous` is where a page and a
//! radio behind NAT meet, `gate` and `uplink` the public door of one at home.
use std::io::{stdin, stdout};
use std::process::ExitCode;
use std::sync::Arc;

use waveglass::gate::{self, Gate, Times, Uplink};
use waveglass::remote::{self, Reception};
use waveglass::rendezvous::{self, Desk};

const USAGE: &str = "usage: waveglass mcp    the MCP server over stdio
  WAVEGLASS_URL     the radio's address (http://127.0.0.1:8073)
  WAVEGLASS_BRIDGE  which radio of a web server that reaches several
  WAVEGLASS_TOKEN   the token a radio asks for before it tunes
       waveglass rendezvous  where a page and a radio behind NAT find each other
  WAVEGLASS_ADDR, PORT   where it listens (0.0.0.0, 8075)
  WAVEGLASS_RADIOS       who may wait: id:sha256-of-its-secret, separated by commas
       waveglass remote  the radio's side: it brings a radio at home to that rendezvous
  WAVEGLASS_REMOTE_RADIO    the radio's address (http://127.0.0.1:8073)
  WAVEGLASS_RENDEZVOUS      the rendezvous (server/remote.json's)
  WAVEGLASS_STUN            STUN servers, separated by commas (server/remote.json's)
  WAVEGLASS_REMOTE_ID, _SECRET   who it is there; the secret has 32 characters or more
  WAVEGLASS_REMOTE_NAME     its public name (the radio's label)
  WAVEGLASS_REMOTE_LISTEN   who may see and hear it: all or key (key)
  WAVEGLASS_REMOTE_KEY      the key that tunes, 16 characters or more
  WAVEGLASS_REMOTE_CALLERS  how many at once (4)
  WAVEGLASS_REMOTE_PORTS    the UDP ports it uses, as 60100-60199 (any)
  WAVEGLASS_RELAY_KEY, _TOKEN, _API  a TURN key, its secret, and where its credentials are asked for
  WAVEGLASS_TOKEN           the token the radio asks for before it tunes
       waveglass gate   the public door of a rendezvous that runs at home
  PORT                   where it listens (8076)
  WAVEGLASS_GATE_UPLINK  the SHA-256 of the uplink's secret
       waveglass uplink beside that rendezvous: brings it the gate's questions
  WAVEGLASS_GATE         the gate's https address
  WAVEGLASS_GATE_SECRET  the secret, 32 characters or more
  WAVEGLASS_GATE_HOME    the rendezvous (http://127.0.0.1:8075)";

fn env(name: &str) -> String {
    std::env::var(name).unwrap_or_default()
}
fn or(value: String, default: &str) -> String {
    if value.is_empty() { default.into() } else { value }
}

fn mcp() -> Result<(), String> {
    let api = waveglass::mcp::Api::new(&env("WAVEGLASS_URL"), &env("WAVEGLASS_TOKEN"), &env("WAVEGLASS_BRIDGE"));
    waveglass::mcp::serve(&api, stdin().lock(), stdout().lock()).map_err(|e| e.to_string())
}

fn rendezvous() -> Result<(), String> {
    let desk = Arc::new(Desk::new(&env("WAVEGLASS_RADIOS"), rendezvous::Times::default())?);
    let at = format!("{}:{}", or(env("WAVEGLASS_ADDR"), "0.0.0.0"), or(env("PORT"), "8075"));
    let server = waveglass::http::Server::bind(&at).map_err(|e| e.to_string())?;
    // untested-begin: it ends by a signal, which writes no reading; the_program_listens_where_it_is_told runs these lines
    println!("rendezvous on http://{}", server.addr());
    rendezvous::serve(&server, desk);
    Ok(())
    // untested-end
}

fn remote() -> Result<(), String> {
    let known: serde_json::Value = serde_json::from_str(include_str!("../../server/remote.json")).map_err(|e| e.to_string())?;
    let stun: Vec<_> = known["stun"].as_array().into_iter().flatten().filter_map(|s| s.as_str()).collect();
    let settings = remote::Settings {
        radio: or(env("WAVEGLASS_REMOTE_RADIO"), "http://127.0.0.1:8073"),
        rendezvous: or(env("WAVEGLASS_RENDEZVOUS"), known["rendezvous"].as_str().unwrap_or("")),
        stun: std::env::var("WAVEGLASS_STUN").unwrap_or_else(|_| stun.join(",")), // set and empty: none
        id: env("WAVEGLASS_REMOTE_ID"),
        name: env("WAVEGLASS_REMOTE_NAME"),
        listen: or(env("WAVEGLASS_REMOTE_LISTEN"), "key"),
        callers: or(env("WAVEGLASS_REMOTE_CALLERS"), "4"),
        ports: env("WAVEGLASS_REMOTE_PORTS"),
        secret: env("WAVEGLASS_REMOTE_SECRET"),
        key: env("WAVEGLASS_REMOTE_KEY"),
        token: env("WAVEGLASS_TOKEN"),
        relay_api: or(env("WAVEGLASS_RELAY_API"), remote::RELAY_API),
        relay_key: env("WAVEGLASS_RELAY_KEY"),
        relay_token: env("WAVEGLASS_RELAY_TOKEN"),
    };
    Err(Reception::new(&settings, remote::Times::default())?.run())
}

fn gate() -> Result<(), String> {
    let gate = Arc::new(Gate::new(&env("WAVEGLASS_GATE_UPLINK"), Times::default())?);
    let server = waveglass::http::Server::bind(&format!("0.0.0.0:{}", or(env("PORT"), "8076"))).map_err(|e| e.to_string())?;
    // untested-begin: a gate ends by a signal, which writes no reading; the_two_programs_meet runs these lines
    println!("gate on http://{}", server.addr());
    gate::serve(&server, &gate);
    Ok(())
    // untested-end
}

fn uplink() -> Result<(), String> {
    let home = or(env("WAVEGLASS_GATE_HOME"), "http://127.0.0.1:8075");
    Err(Uplink::new(&env("WAVEGLASS_GATE"), &env("WAVEGLASS_GATE_SECRET"), &home, Times::default())?.run())
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let what = args.join(" ");
    let done = match what.as_str() {
        "mcp" => mcp(),
        "rendezvous" => rendezvous(),
        "remote" => remote(),
        "gate" => gate(),
        "uplink" => uplink(),
        _ => {
            eprintln!("{USAGE}");
            return ExitCode::from(2);
        }
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("waveglass {what}: {e}");
            ExitCode::FAILURE
        }
    }
}
