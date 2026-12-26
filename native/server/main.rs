//! The `waveglass` program: `serve` is the page and the radios, a question of native/survey watches a radio
//! and answers, `mcp` is the MCP server, `rendezvous` is where a page and a radio behind NAT meet, `gate` and
//! `uplink` the public door of one at home.
use std::io::{stdin, stdout};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use waveglass::front::Site;
use waveglass::gate::{self, Gate, Times, Uplink};
use waveglass_survey as survey;
use waveglass::http::Server;
use waveglass::rendezvous::{self, Desk};

const USAGE: &str = "usage: waveglass serve  the page and the API over the radios of this machine, a process for each
  WAVEGLASS_ADDR, WAVEGLASS_PORT  where it listens (127.0.0.1, several separated by commas; 8073)
  WAVEGLASS_STATE    the folder that remembers the radios ($STATE_DIRECTORY, ~/.local/state/waveglass)
  WAVEGLASS_TOKEN    the token a tuning needs
  WAVEGLASS_ORIGINS  sites whose pages may use the radios
  WAVEGLASS_ONLY     <id>=<address>:<port>, an address that is one radio and manages nothing
  WAVEGLASS_ROOT, WAVEGLASS_PAGE  the installation and its page
  WAVEGLASS_WORKER   another program for the radios, started as <program> worker <id> <arguments>
       waveglass worker <id> <arguments>  one radio, started by serve (WAVEGLASS_SOAPYSDR names the library)
       waveglass find   the devices plugged in, as JSON
       waveglass admin-key   makes the key that manages the radios, and shows it this once
       waveglass radio list|add|on|off|keep|remove   manages them (WAVEGLASS_URL, WAVEGLASS_ADMIN_KEY)
       waveglass driver list          every driver there is, one's own in WAVEGLASS_STATE/drivers/*.rhai
       waveglass driver check [file]  whether one's own make a record, or what is wrong and where
       waveglass mcp    the MCP server over stdio
  WAVEGLASS_URL     the radio's address (http://127.0.0.1:8073)
  WAVEGLASS_BRIDGE  which radio of a web server that reaches several
  WAVEGLASS_TOKEN   the token a radio asks for before it tunes
       waveglass rendezvous  where a page and a radio behind NAT find each other
  WAVEGLASS_ADDR, PORT   where it listens (0.0.0.0, 8075)
  WAVEGLASS_RADIOS       who may wait: id:sha256-of-its-secret, separated by commas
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
fn state() -> PathBuf {
    let own = or(env("WAVEGLASS_STATE"), &env("STATE_DIRECTORY"));
    PathBuf::from(or(own, &format!("{}/.local/state/waveglass", env("HOME"))))
}

fn admin_key() -> Result<(), String> {
    let (key, dir) = (waveglass::supervisor::secret().map_err(|e| e.to_string())?, state());
    let path = dir.join("admin.sha256");
    std::fs::create_dir_all(&dir).and_then(|()| std::fs::write(&path, waveglass::front::digest(&key))).map_err(|e| format!("{}: {e}", path.display()))?;
    println!("{key}");
    eprintln!("The admin key, shown this once: {} keeps only its digest. Restart the server to use it; a key made before is void then.", path.display());
    Ok(())
}

fn root() -> PathBuf {
    let exe = std::env::current_exe().ok().and_then(|e| e.canonicalize().ok());
    let here = exe.as_deref().and_then(|e| e.ancestors().nth(3)).map(|r| r.display().to_string()).unwrap_or_default(); // <root>/server/native/waveglass
    PathBuf::from(or(env("WAVEGLASS_ROOT"), &here))
}

fn serve() -> Result<(), String> {
    let site = Site::open(&env, &state(), root())?;
    // untested-begin: it ends by a signal, which writes no reading; the_program_makes_a_key_serves_and_manages runs these lines
    site.ways().for_each(|(addr, what)| println!("waveglass on http://{addr} ({what})"));
    site.run();
    Ok(())
    // untested-end
}

fn radio(args: &[String]) -> Result<(), String> {
    let server = waveglass::manage::Server { url: or(env("WAVEGLASS_URL"), "http://127.0.0.1:8073"), key: env("WAVEGLASS_ADMIN_KEY") };
    println!("{}", server.run(&args.iter().map(String::as_str).collect::<Vec<_>>())?);
    Ok(())
}

fn driver(args: &[String]) -> Result<(), String> {
    let drivers = waveglass::drivers::Drivers::new(root().join("drivers"), state().join("drivers"));
    println!("{}", waveglass::drivers::command(&drivers, &args.iter().map(String::as_str).collect::<Vec<_>>())?);
    Ok(())
}

fn find() -> Result<(), String> {
    println!("{}", waveglass::worker::found()?);
    Ok(())
}

fn worker(args: &[String]) -> Result<(), String> {
    let [id, arguments] = args else { return Err("waveglass worker <id> <arguments of the device>".into()) };
    waveglass::worker::run(id, arguments, &env, &root(), stdin(), &mut stdout())
}

fn mcp() -> Result<(), String> {
    waveglass::mcp::serve(&api(), stdin().lock(), stdout().lock()).map_err(|e| e.to_string())
}

/// One question of survey.rs, answered from what the radio shows meanwhile.
fn ask(question: &str, args: &[String]) -> Result<(), String> {
    println!("{:#}", api().ask(question, &survey::command(args)?)?);
    Ok(())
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

fn gate() -> Result<(), String> {
    let gate = Arc::new(Gate::new(&env("WAVEGLASS_GATE_UPLINK"), Times::default())?);
    let server = Server::bind(&format!("0.0.0.0:{}", or(env("PORT"), "8076"))).map_err(|e| e.to_string())?;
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
        "serve" => serve(),
        "admin-key" => admin_key(),
        _ if args.first().is_some_and(|a| a == "radio") => radio(&args[1..]),
        _ if args.first().is_some_and(|a| a == "driver") => driver(&args[1..]),
        "find" => find(),
        _ if args.first().is_some_and(|a| a == "worker") => worker(&args[1..]),
        "mcp" => mcp(),
        "rendezvous" => rendezvous(),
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
