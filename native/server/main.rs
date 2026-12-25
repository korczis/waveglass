//! The `waveglass` program: `mcp` is the MCP server, `gate` and `uplink` the public door of a rendezvous at home.
use std::io::{stdin, stdout};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use waveglass::front::{self, Front, Settings};
use waveglass::gate::{self, Gate, Times, Uplink};
use waveglass::http::Server;
use waveglass::registry::Registry;
use waveglass::supervisor::Supervisor;

const USAGE: &str = "usage: waveglass serve  the page and the API over the radios of this machine, a process for each
  WAVEGLASS_ADDR, WAVEGLASS_PORT  where it listens (127.0.0.1, several separated by commas; 8073)
  WAVEGLASS_STATE    the folder that remembers the radios ($STATE_DIRECTORY, ~/.local/state/waveglass)
  WAVEGLASS_TOKEN    the token a tuning needs
  WAVEGLASS_ORIGINS  sites whose pages may use the radios
  WAVEGLASS_ONLY     <id>=<address>:<port>, an address that is one radio and manages nothing
  WAVEGLASS_ROOT, WAVEGLASS_PAGE, WAVEGLASS_PYTHON  the installation, its page, the radios' interpreter
       waveglass admin-key   makes the key that manages the radios, and shows it this once
       waveglass radio list|add|on|off|keep|remove   manages them (WAVEGLASS_URL, WAVEGLASS_ADMIN_KEY)
       waveglass mcp    the MCP server over stdio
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

fn state() -> PathBuf {
    let own = or(env("WAVEGLASS_STATE"), &env("STATE_DIRECTORY"));
    PathBuf::from(or(own, &format!("{}/.local/state/waveglass", env("HOME"))))
}
fn words(name: &str) -> Vec<String> {
    env(name).split(',').map(str::trim).filter(|w| !w.is_empty()).map(str::to_owned).collect()
}

fn admin_key() -> Result<(), String> {
    let (key, dir) = (waveglass::supervisor::secret().map_err(|e| e.to_string())?, state());
    let path = dir.join("admin.sha256");
    std::fs::create_dir_all(&dir).and_then(|()| std::fs::write(&path, waveglass::front::digest(&key))).map_err(|e| format!("{}: {e}", path.display()))?;
    println!("{key}");
    eprintln!("The admin key, shown this once: {} keeps only its digest. Restart the server to use it; a key made before is void then.", path.display());
    Ok(())
}

fn serve() -> Result<(), String> {
    let exe = std::env::current_exe().ok().and_then(|e| e.canonicalize().ok());
    let here = exe.as_deref().and_then(|e| e.ancestors().nth(3)).map(|r| r.display().to_string()).unwrap_or_default(); // <root>/server/native/waveglass
    let root = PathBuf::from(or(env("WAVEGLASS_ROOT"), &here));
    if !root.join("server/waveglass.py").is_file() {
        return Err(format!("no waveglass in {:?}: WAVEGLASS_ROOT names its folder", root.display().to_string()));
    }
    let dir = state();
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let page = or(env("WAVEGLASS_PAGE"), &root.join("dist/app/index.html").display().to_string()).into();
    let admin = std::fs::read_to_string(dir.join("admin.sha256")).unwrap_or_default().trim().to_owned();
    let mut ways: Vec<(String, Option<String>)> = Vec::new();
    for addr in or(env("WAVEGLASS_ADDR"), "127.0.0.1").split(',').map(str::trim) {
        let addr = if addr.contains(':') { format!("[{addr}]") } else { addr.into() };
        ways.push((format!("{addr}:{}", or(env("WAVEGLASS_PORT"), "8073")), None));
    }
    for one in words("WAVEGLASS_ONLY") {
        let (id, addr) = one.split_once('=').ok_or("WAVEGLASS_ONLY is <id>=<address>:<port>")?;
        ways.push((addr.into(), Some(id.into())));
    }
    // every address before the first radio: a second server on them would fight over the devices
    let servers = ways.into_iter().map(|(addr, only)| Server::bind(&addr).map(|s| (s, only)).map_err(|e| format!("{addr}: {e}"))).collect::<Result<Vec<_>, _>>()?;
    let radios = Registry::open(dir.join("radios.json"));
    if let Err(why) = radios.radios() {
        eprintln!("waveglass: {why}");
    }
    let set = Settings { page, root: root.clone(), origins: words("WAVEGLASS_ORIGINS"), token: env("WAVEGLASS_TOKEN"), admin };
    let front = Front::new(set, radios, Supervisor::new(Default::default(), front::python(root, or(env("WAVEGLASS_PYTHON"), "python3"))));
    let all: Vec<_> = servers.into_iter().map(|(server, only)| {
        println!("waveglass on http://{} ({})", server.addr(), only.as_deref().unwrap_or("every radio"));
        let front = front.clone();
        std::thread::spawn(move || server.serve(&[], move |asked| front.answer(asked, only.as_deref())))
    }).collect();
    all.into_iter().for_each(|t| drop(t.join()));
    Ok(())
}

fn radio(args: &[String]) -> Result<(), String> {
    let server = waveglass::manage::Server { url: or(env("WAVEGLASS_URL"), "http://127.0.0.1:8073"), key: env("WAVEGLASS_ADMIN_KEY") };
    println!("{}", server.run(&args.iter().map(String::as_str).collect::<Vec<_>>())?);
    Ok(())
}

fn mcp() -> Result<(), String> {
    let api = waveglass::mcp::Api::new(&env("WAVEGLASS_URL"), &env("WAVEGLASS_TOKEN"), &env("WAVEGLASS_BRIDGE"));
    waveglass::mcp::serve(&api, stdin().lock(), stdout().lock()).map_err(|e| e.to_string())
}

fn gate() -> Result<(), String> {
    let gate = Arc::new(Gate::new(&env("WAVEGLASS_GATE_UPLINK"), Times::default())?);
    let server = Server::bind(&format!("0.0.0.0:{}", or(env("PORT"), "8076"))).map_err(|e| e.to_string())?;
    println!("gate on http://{}", server.addr());
    gate::serve(&server, &gate);
    Ok(())
}

fn uplink() -> Result<(), String> {
    let home = or(env("WAVEGLASS_GATE_HOME"), "http://127.0.0.1:8075");
    Err(Uplink::new(&env("WAVEGLASS_GATE"), &env("WAVEGLASS_GATE_SECRET"), &home, Times::default())?.run())
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let what = args.join(" ");
    let done = match what.as_str() {
        "serve" => serve(),
        "admin-key" => admin_key(),
        _ if args.first().is_some_and(|a| a == "radio") => radio(&args[1..]),
        "mcp" => mcp(),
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
