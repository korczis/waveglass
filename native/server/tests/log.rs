//! Nobody reads the log: each program starts with the reading end of its output closed, and does its work.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::fs;
use std::io::{pipe, Error, ErrorKind, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU16, Ordering::Relaxed};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde_json::json;
use waveglass::front::digest;
use waveglass::log::{line, Went};

mod http;
use http::{ask, until};

const SECRET: &str = "a-secret-of-a-radio-0123456789abcdef";
const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");

/// Held while a test tries a port or starts a program, so that never two do. macOS has no call that makes a socket or a
/// pipe which is closed to children from the start: a program that another test starts in that moment inherits it. The
/// port that was only tried is then in use for as long as that program runs, and a pipe's other end stays open.
fn alone() -> MutexGuard<'static, ()> {
    static ONE: Mutex<()> = Mutex::new(());
    ONE.lock().unwrap_or_else(PoisonError::into_inner)
}

struct Running(Child, &'static str);
impl Running {
    fn runs(&mut self) {
        assert_eq!(self.0.try_wait().unwrap(), None, "waveglass {} ended", self.1);
    }
}
impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}
struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
/// A folder with one radio, switched on, and a script that `says` for its worker.
fn state(name: &str, says: &str) -> Dir {
    use std::os::unix::fs::PermissionsExt;
    let dir = Dir(std::env::temp_dir().join(format!("waveglass-log-{name}-{}", std::process::id())));
    fs::create_dir_all(&dir.0).unwrap();
    let radios = json!({ "schema": "waveglass-radios/1", "revision": 1, "radios": [{ "id": "a", "name": "Attic", "driver": "sim", "enabled": true }] });
    fs::write(dir.0.join("radios.json"), radios.to_string()).unwrap();
    let script = dir.0.join("worker");
    fs::write(&script, format!("#!/bin/sh\n{says}\n")).unwrap();
    fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
    dir
}
/// An output whose reader has left.
fn unread() -> Stdio {
    let (reader, writer) = pipe().unwrap();
    drop(reader);
    writer.into()
}
fn program(args: &[&str], env: &[(&str, &str)]) -> Command {
    let mut c = Command::new(env!("CARGO_BIN_EXE_waveglass"));
    c.args(args).env("WAVEGLASS_ROOT", ROOT).env("WAVEGLASS_ADDR", "127.0.0.1").envs(env.iter().copied()).stdin(Stdio::null()).stdout(unread()).stderr(unread());
    c
}
fn start(what: &'static str, env: &[(&str, &str)]) -> Running {
    let _alone = alone();
    Running(program(&[what], env).spawn().unwrap(), what)
}
/// The first of `ports` nobody holds. One in use is passed over; any other refusal is an error.
fn free(ports: impl IntoIterator<Item = u16>) -> u16 {
    let _alone = alone();
    ports.into_iter().find(|&port| match TcpListener::bind(("127.0.0.1", port)) {
        Ok(_) => true,
        Err(e) if e.kind() == ErrorKind::AddrInUse => false,
        Err(e) => panic!("{port}: {e}"),
    }).expect("a port that is free")
}
/// A port of its own: a program nobody reads cannot say which one it took. It lies below those the system hands to
/// whoever binds port 0 (from 32768 on Linux, 49152 on macOS), and none is given out twice, so no test takes it
/// before the program does.
fn port() -> String {
    static NEXT: AtomicU16 = AtomicU16::new(0);
    let own = 20000 + (std::process::id() % 400) as u16 * 30;
    free(std::iter::from_fn(|| Some(NEXT.fetch_add(1, Relaxed)).filter(|n| *n < 30).map(|n| own + n))).to_string()
}
fn listens(port: &str) -> bool {
    std::net::TcpStream::connect(format!("127.0.0.1:{port}")).is_ok()
}

#[test]
fn a_line_goes_out_whole_or_is_lost() {
    struct Gone;
    impl Write for Gone {
        fn write(&mut self, _: &[u8]) -> std::io::Result<usize> { Err(Error::from(ErrorKind::BrokenPipe)) }
        fn flush(&mut self) -> std::io::Result<()> { Ok(()) }
    }
    line(Gone, format_args!("nobody hears this"));
    let mut out = Vec::new();
    line(&mut out, format_args!("{} of {}", 1, 2));
    assert_eq!(out, b"1 of 2\n");
}

#[test]
fn a_port_in_use_is_passed_over() {
    let held = TcpListener::bind("127.0.0.1:0").unwrap();
    let (taken, next) = (held.local_addr().unwrap().port(), port().parse().unwrap());
    assert_eq!(free([taken, next]), next);
}

#[test]
fn a_server_keeps_its_radios_and_hears_what_a_worker_says() {
    let (at, dir) = (port(), state("serve", "echo first >&2; echo 'no radio in the socket' >&2; exit 3"));
    let worker = dir.0.join("worker");
    let mut server = start("serve", &[("WAVEGLASS_PORT", &at), ("WAVEGLASS_STATE", dir.0.to_str().unwrap()), ("WAVEGLASS_WORKER", worker.to_str().unwrap())]);
    until("the server listens", || listens(&at));
    // the worker's words pass through the server's log on their way to who asks
    until("the worker's last line is told", || {
        let said = ask("GET", &format!("http://127.0.0.1:{at}/api/status"), "", "").2;
        said["error"].as_str().is_some_and(|e| e.ends_with("no radio in the socket"))
    });
    server.runs();
}

#[test]
fn a_radio_behind_nat_is_reached_through_programs_nobody_reads() {
    let (radio, desk, door, page) = (port(), port(), port(), port());
    let at = |port: &str| format!("http://127.0.0.1:{port}");
    let (home, gate, bridge) = (at(&desk), at(&door), at(&radio));
    let dir = state("bridge", "");
    let waits = [("WAVEGLASS_REMOTE_RADIO", bridge.as_str()), ("WAVEGLASS_RENDEZVOUS", &home), ("WAVEGLASS_STUN", ""), ("WAVEGLASS_REMOTE_ID", "attic"),
        ("WAVEGLASS_REMOTE_NAME", "Attic"), ("WAVEGLASS_REMOTE_LISTEN", "all"), ("WAVEGLASS_REMOTE_SECRET", SECRET)];
    // the two that call come first: they say that nobody is there yet, and again when somebody is
    let mut all = vec![start("remote", &waits),
        start("uplink", &[("WAVEGLASS_GATE", &gate), ("WAVEGLASS_GATE_SECRET", SECRET), ("WAVEGLASS_GATE_HOME", &home)])];
    std::thread::sleep(http::MS(300));
    all.push(start("bridge", &[("WAVEGLASS_PORT", &radio), ("WAVEGLASS_DEVICE", "driver=sim"), ("WAVEGLASS_STATE", dir.0.to_str().unwrap())]));
    all.push(start("rendezvous", &[("PORT", &desk), ("WAVEGLASS_RADIOS", &format!("attic:{}", digest(SECRET)))]));
    all.push(start("gate", &[("PORT", &door), ("WAVEGLASS_GATE_UPLINK", &digest(SECRET))]));
    all.push(start("web", &[("WAVEGLASS_PORT", &page), ("WAVEGLASS_BRIDGES", &bridge)]));
    until("every program listens", || [&radio, &desk, &door, &page].iter().all(|p| listens(p)));
    until("the radio waits behind the gate", || ask("GET", &format!("{gate}/radios"), "", "").2["radios"][0]["id"] == "attic");
    until("the page's server reaches the radio", || ask("GET", &format!("{}/api/bridges", at(&page)), "", "").2["bridges"][0]["online"] == true);
    all.iter_mut().for_each(Running::runs);
}

#[test]
fn an_answer_nobody_takes_is_an_error_and_no_panic() {
    let (mut asked, reader) = {
        let _alone = alone();
        let (reader, writer) = pipe().unwrap();
        (program(&["driver", "list"], &[]).stderr(writer).spawn().unwrap(), reader)
    };
    let said = std::io::read_to_string(reader).unwrap();
    assert_eq!(asked.wait().unwrap().code(), Some(1));
    assert!(said.starts_with("waveglass driver: the answer reached nobody: "), "{said}");
}

#[test]
fn the_log_says_how_far_a_call_came_that_never_opened() {
    let offer = "v=0\r\na=candidate:1 1 udp 9 192.0.2.7 4000 typ host\r\na=candidate:2 1 udp 9 192.0.2.8 4000 typ host\r\na=candidate:3 1 udp 9 198.51.100.7 4000 typ srflx raddr 192.0.2.7 rport 4000\r\n";
    let went = Went::default();
    went.note("ice", "checking");
    went.note("call", "connecting");
    let said = went.unopened(offer, "v=0\r\n").unwrap();
    let (ways, steps) = said.split_once("; ms: ").unwrap();
    assert_eq!(ways, "a caller was answered and its channel never opened; ways named by the page: 2 host, 1 srflx, by the radio: none");
    let words: Vec<_> = steps.split([' ', ',']).filter(|w| w.parse::<u32>().is_err() && !w.is_empty()).collect();
    assert_eq!(words, ["ice", "checking", "call", "connecting"]);
    assert!(!said.contains("192.0.2"), "{said}");
    went.opened();
    went.note("ice", "completed");
    assert_eq!(went.unopened(offer, ""), None, "it opened");
}
