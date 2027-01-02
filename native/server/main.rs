//! The `waveglass` program. Every setting is an option and a variable of the environment; a secret is a
//! variable alone, because the options of a running program can be read by everybody on its machine.
use std::io::{stdin, stdout, Write};
use std::net::Ipv4Addr;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;

use clap::{Args, CommandFactory, Parser, Subcommand};
use serde_json::{json, Value};
use waveglass::discovery;
use waveglass::drivers::Drivers;
use waveglass::entrance::{self, Entrance};
use waveglass::front::{self, Site};
use waveglass::gate::{self, Gate, Uplink};
use waveglass::guests::{self, Guests};
use waveglass::http::Server;
use waveglass::protocols::{self, Protocols};
use waveglass::remote::{self, Reception};
use waveglass::rendezvous::{self, Desk};
use waveglass::worker::Given;
use waveglass::web::{self, Beacons, Own, Radios, Web};
use waveglass_survey as survey;

/// A software-defined radio in a browser window
#[derive(Parser)]
#[command(name = "waveglass", version, max_term_width = 110)]
struct Cli {
    #[command(subcommand)]
    what: What,
}

#[derive(Subcommand)]
enum What {
    /// The page and the API over the radios of this machine, a process for each
    #[command(after_help = "WAVEGLASS_TOKEN      the token a tuning needs\nWAVEGLASS_SCOUT      0: the names of the band's other stations are not read in the background\nWAVEGLASS_KEEP_S     how many of the last seconds of a channel are kept, 0 to 600 [default: 30]\nWAVEGLASS_SERVICES   the systemd units the station card shows, separated by commas [default: waveglass]\nWAVEGLASS_SOAPYSDR   the SoapySDR library to load")]
    Serve(Serve),
    /// One radio and its API, for a web server elsewhere, or with --page for a browser
    #[command(after_help = "WAVEGLASS_TOKEN      the token a tuning needs; --antenna-power does not start without one\nWAVEGLASS_STATION    the name it is shown by, without it the host's\nWAVEGLASS_SCOUT      0: the names of the band's other stations are not read in the background\nWAVEGLASS_KEEP_S     how many of the last seconds of a channel are kept, 0 to 600 [default: 30]\nWAVEGLASS_SERVICES   the systemd units the station card shows, separated by commas [default: waveglass]\nWAVEGLASS_SOAPYSDR   the SoapySDR library to load")]
    Bridge(Bridge),
    /// The page and the API over bridges elsewhere; it needs no radio
    #[command(after_help = "WAVEGLASS_LISTEN_KEY  the key to listen with, shown to the bridges of --bridges that ask for one\nWAVEGLASS_TOKEN       with --listen key, the token a tuning needs here; the bridges' own is the same")]
    Web(Elsewhere),
    /// One radio of `serve`, which starts it
    #[command(hide = true)]
    Worker { id: String, arguments: String },
    /// The devices plugged in, as JSON
    Find,
    /// Reads a recording from a file: a Flipper's .sub, or the samples of a HackRF, rtl_433 or URH
    #[command(after_help = "The answer is JSON. A name such as g001_433.92M_250k.cu8 says the format, the rate and the centre itself. A SigMF recording is not read here: give its samples alone, with --format, --rate and --centre.")]
    Read {
        /// The file, of any length, or - for what comes on the standard input
        file: PathBuf,
        /// How its samples lie: cs8, cu8, cs16, cu16 or cf32
        #[arg(long)]
        format: Option<String>,
        /// Samples a second
        #[arg(long)]
        rate: Option<u32>,
        /// The frequency in the middle of the recording, in hertz
        #[arg(long)]
        centre: Option<f64>,
        #[command(flatten)]
        state: State,
    },
    /// Makes the key that manages the radios, and shows it this once
    AdminKey(State),
    /// Makes the key that listening needs with WAVEGLASS_LISTEN=key, and shows it this once
    ListenKey(State),
    /// Manages the radios of a running server
    #[command(after_help = "WAVEGLASS_ADMIN_KEY  the key `waveglass admin-key` made")]
    Radio {
        #[command(flatten)]
        at: At,
        #[command(subcommand)]
        what: Manage,
    },
    /// The drivers there are, one's own among them
    Driver {
        #[command(flatten)]
        state: State,
        #[command(subcommand)]
        what: Driver,
    },
    /// The device protocols there are, one's own among them
    Protocol {
        #[command(flatten)]
        state: State,
        #[command(subcommand)]
        what: Protocol,
    },
    /// The MCP server over stdio
    #[command(after_help = "WAVEGLASS_TOKEN       the token a radio asks for before it tunes\nWAVEGLASS_LISTEN_KEY  the key to listen with, where the radio asks for one")]
    Mcp(At),
    /// The radio's side of a connection from anywhere: brings a radio at home to the rendezvous
    #[command(after_help = "WAVEGLASS_REMOTE_SECRET  what it shows the rendezvous, 32 characters or more\nWAVEGLASS_REMOTE_KEY     the key to tune, 16 characters or more\nWAVEGLASS_TOKEN          the radio's own token\nWAVEGLASS_LISTEN_KEY     the key to listen with, where the radio asks for one\nWAVEGLASS_RELAY_KEY, WAVEGLASS_RELAY_TOKEN  a relay for networks without a direct way")]
    Remote(Remote),
    /// Keys for guests, each limited and revoked alone
    Guest {
        #[command(flatten)]
        of: Issuer,
        #[command(subcommand)]
        what: Keys,
    },
    /// Where a page and a radio behind NAT find each other
    Rendezvous {
        /// The address to listen on
        #[arg(long, env = "WAVEGLASS_ADDR", default_value = "0.0.0.0")]
        addr: String,
        /// The port to listen on
        #[arg(long, env = "PORT", default_value_t = 8075)]
        port: u16,
        /// Who may wait: id:sha256-of-its-secret, separated by commas
        #[arg(long, env = "WAVEGLASS_RADIOS", default_value = "")]
        radios: String,
    },
    /// The public door of a rendezvous that runs beside the radio
    Gate {
        /// The port to listen on, at every address
        #[arg(long, env = "PORT", default_value_t = 8076)]
        port: u16,
        /// The SHA-256 of the uplink's secret
        #[arg(long, env = "WAVEGLASS_GATE_UPLINK", default_value = "")]
        uplink: String,
        /// Who says where a request comes from, for bounds of one caller: `peer`, where no proxy stands before the gate, or a header its proxy sets itself, whatever a client sent. Not set, there are only the bounds for all together
        #[arg(long, env = "WAVEGLASS_GATE_CALLERS", default_value = "")]
        callers: String,
    },
    /// Beside that rendezvous: brings it the gate's questions
    #[command(after_help = "WAVEGLASS_GATE_SECRET  the secret, 32 characters or more")]
    Uplink {
        /// The gate's https address
        #[arg(long, env = "WAVEGLASS_GATE", default_value = "")]
        gate: String,
        /// The rendezvous it stands beside
        #[arg(long, env = "WAVEGLASS_GATE_HOME", default_value = "http://127.0.0.1:8075")]
        home: String,
    },
    /// A question of native/survey
    #[command(external_subcommand)]
    Ask(Vec<String>),
}

#[derive(Args)]
struct Listen {
    /// The address to listen on; several separated by commas
    #[arg(long, env = "WAVEGLASS_ADDR", default_value = "127.0.0.1")]
    addr: String,
    /// The port to listen on
    #[arg(long, env = "WAVEGLASS_PORT", default_value_t = 8073)]
    port: u16,
    /// Sites whose pages may use the radio, https://host separated by commas
    #[arg(long, env = "WAVEGLASS_ORIGINS", default_value = "")]
    origins: String,
    /// Who may see and hear the radio: all, or key, who holds the one `waveglass listen-key` made
    #[arg(long, env = "WAVEGLASS_LISTEN", default_value = "all")]
    listen: String,
    /// Whose word counts on where a request comes from, for the limit on wrong keys: <address of a proxy>=<the header it sets>, such as 127.0.0.1=X-Forwarded-For; several separated by commas [default: nobody's, the connection says it]
    #[arg(long, env = "WAVEGLASS_CALLERS", default_value = "")]
    callers: String,
    /// What a guest's press does on a device shared from the served page, until its owner chooses there [default: at-once]
    #[arg(long, env = "WAVEGLASS_GUEST_PRESSES", value_parser = front::PRESSES)]
    guest_presses: Option<String>,
}
impl Listen {
    fn presses(&self) -> Result<Option<&'static str>, String> {
        front::guest_presses(self.guest_presses.as_deref().unwrap_or_default())
    }
}
#[derive(Args)]
struct State {
    /// The folder that remembers the radios, the drivers of one's own and the digests of the admin key and the listening key [default: ~/.local/state/waveglass]
    #[arg(long, env = "WAVEGLASS_STATE")]
    state: Option<PathBuf>,
}
impl State {
    fn dir(&self) -> PathBuf {
        let service = || Some(env("STATE_DIRECTORY")).filter(|s| !s.is_empty()).map(PathBuf::from);
        self.state.clone().or_else(service).unwrap_or_else(|| PathBuf::from(env("HOME")).join(".local/state/waveglass"))
    }
    fn drivers(&self) -> Drivers {
        Drivers::new(root().join("drivers"), self.dir().join("drivers"))
    }
    fn protocols(&self) -> Protocols {
        Protocols::new(root(), self.dir().join("protocols"))
    }
}
#[derive(Args)]
struct Serve {
    #[command(flatten)]
    listen: Listen,
    #[command(flatten)]
    state: State,
    /// The page served at /: the radio, not the landing [default: dist/app/index.html of the installation]
    #[arg(long, env = "WAVEGLASS_PAGE")]
    page: Option<PathBuf>,
    /// <id>=<address>:<port>, an address that is one radio and manages nothing; several separated by commas
    #[arg(long, env = "WAVEGLASS_ONLY", default_value = "")]
    only: String,
    /// Another program for the radios, started as <program> worker <id> <arguments>
    #[arg(long, env = "WAVEGLASS_WORKER")]
    worker: Option<PathBuf>,
}
#[derive(Args)]
struct Bridge {
    #[command(flatten)]
    listen: Listen,
    #[command(flatten)]
    state: State,
    /// SoapySDR's arguments of the device, or driver=sim for the simulated radio
    #[arg(long, env = "WAVEGLASS_DEVICE", default_value = "driver=hackrf")]
    device: String,
    /// The id a page's address names this radio by; a new one for each start when not set
    #[arg(long, env = "WAVEGLASS_BRIDGE_ID", default_value = "")]
    id: String,
    /// A page to serve at /, such as dist/app/index.html; without one it is a bridge alone
    #[arg(long, env = "WAVEGLASS_PAGE")]
    page: Option<PathBuf>,
    /// Let whoever may tune also turn on a switch that puts a voltage on the antenna: it can damage what is connected.
    /// It needs WAVEGLASS_TOKEN; without one the program does not start
    #[arg(long, env = "WAVEGLASS_ANTENNA_POWER", value_parser = clap::builder::FalseyValueParser::new())]
    antenna_power: bool,
    /// Announce this radio to the web servers of the network
    #[arg(long, env = "WAVEGLASS_DISCOVERY", value_parser = clap::builder::FalseyValueParser::new())]
    discover: bool,
    /// The UDP port of the beacons
    #[arg(long, env = "WAVEGLASS_DISCOVERY_PORT", default_value_t = discovery::PORT)]
    discovery_port: u16,
    /// Where the beacon goes: the broadcast address of the network, or one web server
    #[arg(long, env = "WAVEGLASS_DISCOVERY_ADDR", default_value_t = Ipv4Addr::BROADCAST)]
    discovery_addr: Ipv4Addr,
}
#[derive(Args)]
struct Elsewhere {
    #[command(flatten)]
    listen: Listen,
    #[command(flatten)]
    state: State,
    /// The page served at / [default: dist/app/index.html of the installation]
    #[arg(long, env = "WAVEGLASS_PAGE")]
    page: Option<PathBuf>,
    /// Bridges to reach without discovery, http://host:port separated by commas
    #[arg(long, env = "WAVEGLASS_BRIDGES", value_delimiter = ',')]
    bridges: Vec<String>,
    /// Find the bridges that announce themselves on the network
    #[arg(long, env = "WAVEGLASS_DISCOVERY", value_parser = clap::builder::FalseyValueParser::new())]
    discover: bool,
    /// The UDP port of the beacons
    #[arg(long, env = "WAVEGLASS_DISCOVERY_PORT", default_value_t = discovery::PORT)]
    discovery_port: u16,
}
#[derive(Args)]
struct At {
    /// The radio's address
    #[arg(long, env = "WAVEGLASS_URL", default_value = "http://127.0.0.1:8073")]
    url: String,
    /// Which radio of a server that reaches several
    #[arg(long, env = "WAVEGLASS_BRIDGE", default_value = "")]
    bridge: String,
}
impl At {
    fn api(&self) -> waveglass::mcp::Api {
        waveglass::mcp::Api::new(&self.url, &env("WAVEGLASS_TOKEN"), &self.bridge).listening(&env("WAVEGLASS_LISTEN_KEY"))
    }
}
#[derive(Subcommand)]
enum Manage {
    /// The radios, and how each fares
    List,
    /// Adds a radio, switched off; serial=<serial> tells its device from another
    Add { id: String, driver: String, #[arg(value_name = "KEY=VALUE")] settings: Vec<String> },
    /// Starts a radio, and again with the server from then on
    On { id: String },
    /// Stops a radio; it stays in the list and keeps the tuning it starts with
    Off { id: String },
    /// It starts with the tuning it has now
    Keep { id: String },
    /// What its job received and kept, the newest last
    Readings { id: String, #[arg(default_value = "20")] count: String },
    /// What it is for: shown, set by a kind and its tuning (watch freq=433920000) or by a file (job.json), or start, stop, remove
    Job { id: String, #[arg(value_name = "WHAT")] what: Vec<String> },
    /// Takes a radio out of the list
    Remove { id: String },
}
#[derive(Subcommand)]
enum Driver {
    /// Every driver there is
    List,
    /// Whether one's own make a record, or what is wrong and where
    Check { file: Option<String> },
}
#[derive(Subcommand)]
enum Protocol {
    /// Every protocol there is, and the folders left out
    List,
    /// Whether one's own hold, or what is wrong and where; of one folder, the record it makes
    Check { folder: Option<String> },
}
#[derive(Args)]
struct Issuer {
    /// The file with the guests' keys as they are, so as secret as the keys themselves (ADR 0018)
    #[arg(long, env = "WAVEGLASS_REMOTE_GUESTS", default_value = "")]
    guests: String,
    /// The radio a link opens
    #[arg(long, env = "WAVEGLASS_REMOTE_ID", default_value = "")]
    id: String,
    /// The page a link opens
    #[arg(long, env = "WAVEGLASS_PAGE", default_value = "https://korczis.github.io/waveglass/app/")]
    page: String,
}
#[derive(Subcommand)]
enum Keys {
    /// Makes a guest's key and shows its link this once
    Add {
        name: String,
        /// The guest hears and sees, and tunes nothing
        #[arg(long)]
        listen: bool,
        /// The key is over after so many days, 1 to 3650
        #[arg(long)]
        days: Option<String>,
    },
    /// The guests, what each may do and until when; no key is shown
    List,
    /// Ends a guest's key, and the call it holds
    Revoke { name: String },
}
#[derive(Args)]
struct Remote {
    /// The radio it brings, by the address it is served at
    #[arg(long, env = "WAVEGLASS_REMOTE_RADIO", default_value = "http://127.0.0.1:8073")]
    radio: String,
    /// Where the radio waits for callers [default: the page's own, server/remote.json]
    #[arg(long, env = "WAVEGLASS_RENDEZVOUS")]
    rendezvous: Option<String>,
    /// STUN servers separated by commas; set and empty, none [default: server/remote.json]
    #[arg(long, env = "WAVEGLASS_STUN")]
    stun: Option<String>,
    /// The id the rendezvous knows it by, and a page's address names it by
    #[arg(long, env = "WAVEGLASS_REMOTE_ID", default_value = "")]
    id: String,
    /// The name the page shows it by
    #[arg(long, env = "WAVEGLASS_REMOTE_NAME", default_value = "")]
    name: String,
    /// Who may listen: all or key
    #[arg(long, env = "WAVEGLASS_REMOTE_LISTEN", default_value = "key")]
    listen: String,
    /// Callers at once; one more place is kept for who holds the key
    #[arg(long, env = "WAVEGLASS_REMOTE_CALLERS", default_value = "4")]
    callers: String,
    /// The UDP ports a firewall lets through, such as 50000-50100
    #[arg(long, env = "WAVEGLASS_REMOTE_PORTS", default_value = "")]
    ports: String,
    /// The file of the guests' keys, made by `waveglass guest`
    #[arg(long, env = "WAVEGLASS_REMOTE_GUESTS", default_value = "")]
    guests: String,
    /// The TURN service that gives the relay's credentials
    #[arg(long, env = "WAVEGLASS_RELAY_API", default_value = remote::RELAY_API)]
    relay_api: String,
}

fn env(name: &str) -> String {
    std::env::var(name).unwrap_or_default()
}
fn root() -> PathBuf {
    let exe = || std::env::current_exe().ok()?.canonicalize().ok()?.ancestors().nth(3).map(PathBuf::from); // <root>/server/native/waveglass
    Some(env("WAVEGLASS_ROOT")).filter(|r| !r.is_empty()).map(PathBuf::from).or_else(exe).unwrap_or_default()
}
// untested-begin: it ends by a signal, which writes no reading; a_bridge_that_announces_itself_is_found runs these lines
fn page() -> PathBuf {
    root().join("dist/app/index.html")
}
// untested-end

/// What a command was asked for. A line of the log may be lost; this may not, so a reader who left is an error.
fn answer(said: impl std::fmt::Display) -> Result<(), String> {
    writeln!(stdout(), "{said}").map_err(|e| format!("the answer reached nobody: {e}"))
}

/// The answer goes out whole; a file that is not what it says ends the program with its reason too.
fn read(file: &Path, given: &Value, with: &Protocols) -> Result<(), String> {
    let said = waveglass::worker::recorded(file, Given::of(given)?, with)?;
    answer(format!("{said:#}"))?;
    if said["status"] == "error" { Err(said["why"].as_str().unwrap_or_default().to_owned()) } else { Ok(()) }
}

fn admin_key(state: &State) -> Result<(), String> {
    let (key, dir) = (waveglass::supervisor::secret().map_err(|e| e.to_string())?, state.dir());
    let path = dir.join("admin.sha256");
    std::fs::create_dir_all(&dir).and_then(|()| std::fs::write(&path, waveglass::front::digest(&key))).map_err(|e| format!("{}: {e}", path.display()))?;
    answer(&key)?;
    waveglass::complain!("The admin key, shown this once: {} keeps only its digest. Restart the server to use it; a key made before is void then.", path.display());
    Ok(())
}

fn listen_key(state: &State) -> Result<(), String> {
    let dir = state.dir();
    let key = entrance::make(&dir).map_err(|e| format!("{}: {e}", dir.join(entrance::FILE).display()))?;
    answer(&key)?;
    waveglass::complain!("The listening key, shown this once: {} keeps only its digest. Restart the server, with WAVEGLASS_LISTEN=key, to use it: a key made before is void then, and not sooner.", dir.join(entrance::FILE).display());
    Ok(())
}

fn serve(set: &Serve) -> Result<(), String> {
    let path = |p: &Option<PathBuf>| p.as_ref().map(|p| p.display().to_string()).unwrap_or_default();
    let told = |name: &str| match name {
        "WAVEGLASS_ADDR" => set.listen.addr.clone(),
        "WAVEGLASS_PORT" => set.listen.port.to_string(),
        "WAVEGLASS_ORIGINS" => set.listen.origins.clone(),
        "WAVEGLASS_ONLY" => set.only.clone(),
        "WAVEGLASS_LISTEN" => set.listen.listen.clone(),
        "WAVEGLASS_CALLERS" => set.listen.callers.clone(),
        "WAVEGLASS_GUEST_PRESSES" => set.listen.guest_presses.clone().unwrap_or_default(),
        // untested-begin: it ends by a signal, which writes no reading; the_program_makes_a_key_serves_and_manages runs these lines
        "WAVEGLASS_PAGE" => path(&set.page),
        "WAVEGLASS_WORKER" => path(&set.worker),
        other => env(other),
        // untested-end
    };
    web::origins(&set.listen.origins)?;
    let site = Site::open(&told, &set.state.dir(), root())?;
    // untested-begin: it ends by a signal, which writes no reading; the_program_makes_a_key_serves_and_manages runs these lines
    site.ways().for_each(|(addr, what)| waveglass::say!("waveglass on http://{addr} ({what})"));
    site.run();
    Ok(())
    // untested-end
}

fn bridge(set: &Bridge) -> Result<(), String> {
    let entrance = Entrance::open(&set.listen.listen, &set.state.dir(), &env("WAVEGLASS_TOKEN"), &set.listen.callers)?;
    let presses = set.listen.presses()?;
    let (origins, servers) = (web::origins(&set.listen.origins)?, web::listen(&set.listen.addr, set.listen.port)?);
    let folder = set.state.protocols().dir().display().to_string();
    let crystals = set.state.dir().join("crystals").display().to_string();
    let told = |name: &str| match name {
        protocols::DIR_ENV => folder.clone(),
        waveglass::crystals::DIR_ENV => crystals.clone(),
        other => env(other),
    };
    let own = Own::open(&set.device, &set.id, set.antenna_power, &set.state.drivers(), &told, root())?;
    // untested-begin: it ends by a signal, which writes no reading; a_bridge_that_announces_itself_is_found runs these lines
    let (about, at) = (own.about(), servers.iter().map(Server::addr).collect::<Vec<_>>());
    let discover = entrance.seeks(set.discover);
    let _says = if discover { web::announce(&about, &at, Beacons { port: set.discovery_port, to: set.discovery_addr })? } else { Vec::new() };
    at.iter().for_each(|a| waveglass::say!("waveglass on http://{a} ({})", set.device));
    if discover && at.iter().all(|a| a.ip().is_loopback()) {
        waveglass::say!("waveglass: announced on this computer only; --addr lets the network reach this radio");
    }
    web::run(Arc::new(Web { radios: Radios::Own(Box::new(own)), page: set.page.clone(), root: root(), origins, presses, entrance }), &servers);
    Ok(())
    // untested-end
}

fn elsewhere(set: &Elsewhere) -> Result<(), String> {
    let (origins, presses) = (web::origins(&set.listen.origins)?, set.listen.presses()?);
    let entrance = Entrance::open(&set.listen.listen, &set.state.dir(), &env("WAVEGLASS_TOKEN"), &set.listen.callers)?;
    entrance.lends(&env("WAVEGLASS_LISTEN_KEY"))?;
    let bridges: Vec<String> = set.bridges.iter().map(|b| b.trim().to_owned()).filter(|b| !b.is_empty()).collect();
    let beacons = entrance.seeks(set.discover).then_some(Beacons { port: set.discovery_port, to: Ipv4Addr::BROADCAST });
    let (radios, _hears) = web::elsewhere(&bridges, beacons, Default::default(), &env("WAVEGLASS_LISTEN_KEY"))?;
    // untested-begin: it ends by a signal, which writes no reading; a_bridge_and_a_web_server_are_two_programs runs these lines
    let servers = web::listen(&set.listen.addr, set.listen.port)?;
    servers.iter().for_each(|s| waveglass::say!("waveglass on http://{} (web)", s.addr()));
    web::run(Arc::new(Web { radios, page: Some(set.page.clone().unwrap_or_else(page)), root: root(), origins, presses, entrance }), &servers);
    Ok(())
    // untested-end
}

fn manage(at: &At, what: &Manage) -> Result<(), String> {
    let words: Vec<&str> = match what {
        Manage::List => vec!["list"],
        Manage::Add { id, driver, settings } => ["add", id, driver].into_iter().chain(settings.iter().map(String::as_str)).collect(),
        Manage::On { id } => vec!["on", id],
        Manage::Off { id } => vec!["off", id],
        Manage::Keep { id } => vec!["keep", id],
        Manage::Job { id, what } => ["job", id].into_iter().chain(what.iter().map(String::as_str)).collect(),
        Manage::Readings { id, count } => vec!["readings", id, count],
        Manage::Remove { id } => vec!["remove", id],
    };
    answer(waveglass::manage::Server { url: at.url.clone(), key: env("WAVEGLASS_ADMIN_KEY") }.run(&words)?)
}

fn driver(state: &State, what: &Driver) -> Result<(), String> {
    let words: Vec<&str> = match what {
        Driver::List => vec!["list"],
        Driver::Check { file } => ["check"].into_iter().chain(file.as_deref()).collect(),
    };
    answer(waveglass::drivers::command(&state.drivers(), &words)?)
}

fn protocol(state: &State, what: &Protocol) -> Result<(), String> {
    let words: Vec<&str> = match what {
        Protocol::List => vec!["list"],
        Protocol::Check { folder } => ["check"].into_iter().chain(folder.as_deref()).collect(),
    };
    answer(protocols::command(&state.protocols(), &words)?)
}

fn guest(of: &Issuer, what: &Keys) -> Result<(), String> {
    let words: Vec<&str> = match what {
        Keys::Add { name, listen, days } => ["add", name].into_iter().chain(listen.then_some("--listen")).chain(days.iter().flat_map(|d| ["--days", d])).collect(),
        Keys::List => vec!["list"],
        Keys::Revoke { name } => vec!["revoke", name],
    };
    answer(guests::command(&words, &Guests::new(&of.guests), &of.page, &of.id)?)
}

fn reach(set: Remote) -> Result<(), String> {
    let known: serde_json::Value = serde_json::from_str(include_str!("../../server/remote.json")).map_err(|e| e.to_string())?;
    let stun = || known["stun"].as_array().into_iter().flatten().filter_map(|s| s.as_str()).collect::<Vec<_>>().join(",");
    let settings = remote::Settings {
        radio: set.radio, rendezvous: set.rendezvous.unwrap_or_else(|| known["rendezvous"].as_str().unwrap_or("").into()), stun: set.stun.unwrap_or_else(stun),
        id: set.id, name: set.name, listen: set.listen, callers: set.callers, ports: set.ports, guests: set.guests, relay_api: set.relay_api,
        secret: env("WAVEGLASS_REMOTE_SECRET"), key: env("WAVEGLASS_REMOTE_KEY"), token: env("WAVEGLASS_TOKEN"), listen_key: env("WAVEGLASS_LISTEN_KEY"),
        relay_key: env("WAVEGLASS_RELAY_KEY"), relay_token: env("WAVEGLASS_RELAY_TOKEN"),
    };
    Err(Reception::new(&settings, remote::Times::default())?.run())
}

fn meet(at: &str, radios: &str) -> Result<(), String> {
    let desk = Arc::new(Desk::new(radios, rendezvous::Times::default())?);
    let server = Server::bind(at).map_err(|e| e.to_string())?;
    // untested-begin: it ends by a signal, which writes no reading; the_program_listens_where_it_is_told runs these lines
    waveglass::say!("rendezvous on http://{}", server.addr());
    rendezvous::serve(&server, desk);
    Ok(())
    // untested-end
}

fn door(port: u16, uplink: &str, callers: &str) -> Result<(), String> {
    let gate = Arc::new(Gate::new(uplink, callers, gate::Times::default())?);
    // untested-begin: a gate ends by a signal, which writes no reading; the_two_programs_meet runs these lines
    let server = Server::bind(&format!("0.0.0.0:{port}")).map_err(|e| e.to_string())?;
    waveglass::say!("gate on http://{}", server.addr());
    gate::serve(&server, &gate);
    Ok(())
    // untested-end
}

/// What a question reads beside its own arguments, as its --help says it.
const ASKED: &str = "WAVEGLASS_URL     the radio's address [default: http://127.0.0.1:8073]\nWAVEGLASS_BRIDGE  which radio of a server that reaches several\nWAVEGLASS_TOKEN   the token a radio asks for before it tunes\nWAVEGLASS_LISTEN_KEY  the key to listen with, where the radio asks for one";

/// One question of native/survey, answered from what the radio shows meanwhile.
fn ask(words: &[String]) -> Result<(), String> {
    let (question, args) = words.split_first().ok_or("ask what?")?;
    if args.iter().any(|a| a == "--help" || a == "-h") {
        return answer(format!("{}\n{ASKED}", survey::help(question).unwrap_or_default()));
    }
    let at = At { url: Some(env("WAVEGLASS_URL")).filter(|u| !u.is_empty()).unwrap_or_else(|| "http://127.0.0.1:8073".into()), bridge: env("WAVEGLASS_BRIDGE") };
    answer(format!("{:#}", at.api().ask(question, &survey::command(args)?)?))
}

fn run(what: What) -> Result<(), String> {
    match what {
        What::Serve(set) => serve(&set),
        What::Bridge(set) => bridge(&set),
        What::Web(set) => elsewhere(&set),
        What::Worker { id, arguments } => waveglass::worker::run(&id, &arguments, &env, &root(), stdin(), &mut stdout()),
        What::Find => waveglass::worker::found().and_then(answer),
        What::Read { file, format, rate, centre, state } => read(&file, &json!({ "format": format, "rate": rate, "centre": centre }), &state.protocols()),
        What::AdminKey(state) => admin_key(&state),
        What::ListenKey(state) => listen_key(&state),
        What::Radio { at, what } => manage(&at, &what),
        What::Driver { state, what } => driver(&state, &what),
        What::Protocol { state, what } => protocol(&state, &what),
        What::Mcp(at) => waveglass::mcp::serve(&at.api(), stdin().lock(), stdout().lock()).map_err(|e| e.to_string()),
        What::Remote(set) => reach(set),
        What::Guest { of, what } => guest(&of, &what),
        What::Rendezvous { addr, port, radios } => meet(&format!("{addr}:{port}"), &radios),
        What::Gate { port, uplink, callers } => door(port, &uplink, &callers),
        What::Uplink { gate, home } => Err(Uplink::new(&gate, &env("WAVEGLASS_GATE_SECRET"), &home, gate::Times::default())?.run()),
        What::Ask(words) => ask(&words),
    }
}

fn main() -> ExitCode {
    // a variable that is set and empty is one not set, as in a unit's file; no STUN server is a choice, and an empty
    // WAVEGLASS_LISTEN is refused: whoever wrote it there may have meant `key`
    for (name, value) in std::env::vars_os() {
        if value.is_empty() && name.to_str().is_some_and(|n| (n.starts_with("WAVEGLASS_") && !["WAVEGLASS_STUN", "WAVEGLASS_LISTEN"].contains(&n)) || n == "PORT") {
            std::env::remove_var(name);
        }
    }
    let questions = format!("Questions, answered in JSON from what the radio shows in 5 s, or --seconds:\n{}", survey::usage());
    let cli = Cli::command().after_help(questions).get_matches();
    let what = <Cli as clap::FromArgMatches>::from_arg_matches(&cli).unwrap_or_else(|e| e.exit()).what;
    if let What::Ask(words) = &what {
        if !survey::QUESTIONS.iter().any(|q| words.first().is_some_and(|w| w == q.name)) {
            Cli::command().error(clap::error::ErrorKind::InvalidSubcommand, format!("there is no {:?}: --help lists what there is", words.first().map_or("", |w| w))).exit();
        }
    }
    let name = std::env::args().nth(1).unwrap_or_default();
    run(what).map_or_else(|why| { waveglass::complain!("waveglass {name}: {why}"); ExitCode::FAILURE }, |()| ExitCode::SUCCESS)
}

#[cfg(test)]
mod tests {
    /// clap finds a clash of names only when a command is asked for: here every one is.
    #[test]
    fn every_command_and_option_is_well_formed() {
        <super::Cli as clap::CommandFactory>::command().debug_assert();
    }
}
