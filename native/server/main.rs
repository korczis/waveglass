//! The `waveglass` program: a question of survey.rs watches a radio and answers; `mcp` is the MCP server, `gate` and `uplink` the public door of a rendezvous at home.
use std::io::{stdin, stdout};
use std::process::ExitCode;
use std::sync::Arc;

use waveglass::gate::{self, Gate, Times, Uplink};
use waveglass_survey as survey;

const USAGE: &str = "usage: waveglass mcp    the MCP server over stdio
  WAVEGLASS_URL     the radio's address (http://127.0.0.1:8073)
  WAVEGLASS_BRIDGE  which radio of a web server that reaches several
  WAVEGLASS_TOKEN   the token a radio asks for before it tunes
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

fn api() -> waveglass::mcp::Api {
    waveglass::mcp::Api::new(&env("WAVEGLASS_URL"), &env("WAVEGLASS_TOKEN"), &env("WAVEGLASS_BRIDGE"))
}
fn mcp() -> Result<(), String> {
    waveglass::mcp::serve(&api(), stdin().lock(), stdout().lock()).map_err(|e| e.to_string())
}

/// One question of survey.rs, answered from what the radio shows meanwhile.
fn ask(question: &str, args: &[String]) -> Result<(), String> {
    println!("{:#}", api().ask(question, &survey::command(args)?)?);
    Ok(())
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
        _ if args.first().is_some_and(|a| survey::QUESTIONS.iter().any(|q| q.name == a)) => ask(&args[0], &args[1..]),
        "mcp" => mcp(),
        "gate" => gate(),
        "uplink" => uplink(),
        _ => {
            eprintln!("{USAGE}\n{}         watch the radio for 5 s, or --seconds, and answer in JSON", survey::usage());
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
