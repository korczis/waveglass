//! The `waveglass` program: `waveglass mcp` is the MCP server.
use std::io::{stdin, stdout};
use std::process::ExitCode;

const USAGE: &str = "usage: waveglass mcp    the MCP server over stdio
  WAVEGLASS_URL     the radio's address (http://127.0.0.1:8073)
  WAVEGLASS_BRIDGE  which radio of a web server that reaches several
  WAVEGLASS_TOKEN   the token a radio asks for before it tunes";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args != ["mcp"] {
        eprintln!("{USAGE}");
        return ExitCode::from(2);
    }
    let env = |name: &str| std::env::var(name).unwrap_or_default();
    let api = waveglass::mcp::Api::new(&env("WAVEGLASS_URL"), &env("WAVEGLASS_TOKEN"), &env("WAVEGLASS_BRIDGE"));
    match waveglass::mcp::serve(&api, stdin().lock(), stdout().lock()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("waveglass mcp: {e}");
            ExitCode::FAILURE
        }
    }
}
