//! Bridges found by UDP broadcast: a radio bridge announces itself, a web server listens and keeps a table.
//!
//! Both are opt-in. The beacon is server/bridge-beacon.schema.json. A beacon is untrusted input: it is read
//! only up to a size, must match its schema, enters a table of bounded length and leaves it soon after the
//! last one. It says on which port the bridge answers and never where: the address is the datagram's own
//! source. That source can be forged, so an entry of the table is a claim and not yet a bridge: whoever
//! lists it asks the machine there first who it is, and nothing here authenticates a network.
//!
//! So a beacon must leave from an address its bridge answers on, and a web server beside the bridge must
//! hear it too. Neither comes by itself: a socket bound to nothing sends from the network's address even for
//! a radio that listens on the loopback alone, and Linux does not give a broadcast back to its own machine.
//! routes() says from where and to where the beacons of a bridge go; to this machine they go by multicast on
//! the loopback, which reaches every web server here, with or without a network.
use std::io;
use std::net::{IpAddr, Ipv4Addr, SocketAddrV4, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use socket2::{Domain, Socket, Type};
use waveglass_rhai::contract::check;


/// The UDP port beacons go to and are heard on, unless told otherwise.
pub const PORT: u16 = 8074;
/// The group of this machine: joined and sent to on the loopback only.
pub const HERE: Ipv4Addr = Ipv4Addr::new(239, 255, 80, 74);
/// Between two beacons of a radio.
pub(crate) const EVERY: Duration = Duration::from_secs(2);
/// Three beacons lost in a row, and a little.
pub const EXPIRE: Duration = Duration::from_secs(7);
/// Bytes of a datagram.
pub const SIZE_MAX: usize = 1024;
/// A table no flood fills.
pub const BRIDGES_MAX: usize = 32;
/// What a radio says of itself: the beacon's fields but its schema and port.
pub(crate) const ABOUT: [&str; 7] = ["id", "name", "driver", "device", "simulated", "frame", "tune_needs_token"];

static SCHEMA: LazyLock<Value> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../server/bridge-beacon.schema.json")).expect("the schema is JSON"));

/// A radio's account of itself, held to the beacon's schema.
pub(crate) fn announced(about: &Value, port: u16, at: &str) -> Result<Value, String> {
    let mut said = json!({ "schema": "waveglass-bridge/1", "port": port });
    for key in ABOUT {
        said[key] = about[key].clone();
    }
    check(&said, &SCHEMA, at).map(|()| said)
}

/// The datagram of a bridge that answers on `port`; an error for one no listener would take. The schema
/// bounds every field, so the longest one fits SIZE_MAX (a test holds it).
pub fn beacon(about: &Value, port: u16) -> Result<Vec<u8>, String> {
    announced(about, port, "the beacon").map(|said| said.to_string().into_bytes())
}

/// The beacon in a datagram, or None for anything else.
fn read(raw: &[u8]) -> Option<Value> {
    let said = Some(raw).filter(|r| r.len() <= SIZE_MAX).and_then(|r| serde_json::from_slice(r).ok())?;
    check(&said, &SCHEMA, "the beacon").ok().map(|()| said)
}

/// (source, destination) of the beacons of a bridge that listens on `address`, where `to` is the network's
/// destination. A source of None is the network's own choice.
pub fn routes(address: Ipv4Addr, to: SocketAddrV4) -> Vec<(Option<Ipv4Addr>, SocketAddrV4)> {
    let everywhere = address.is_unspecified();
    let mut out = vec![(Some(if everywhere { Ipv4Addr::LOCALHOST } else { address }), SocketAddrV4::new(HERE, to.port()))];
    // what only this machine reaches is announced to nobody else
    if !address.is_loopback() || to.ip().is_loopback() {
        out.push(((!everywhere).then_some(address), to));
    }
    out
}

/// Sends the beacon from `source` every `every` until it is dropped.
pub struct Announcer {
    over: Option<Sender<()>>,
    failing: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Announcer {
    /// Starts the thread that sends `beacon`, the first one at once. An error when no socket can be opened at
    /// `source`; a beacon that cannot be sent later is none: it is printed once and tried again.
    pub fn new(beacon: Vec<u8>, source: Option<Ipv4Addr>, to: SocketAddrV4, every: Duration) -> io::Result<Self> {
        let socket = Socket::new(Domain::IPV4, Type::DGRAM, None)?;
        socket.set_broadcast(true)?;
        socket.set_multicast_if_v4(&Ipv4Addr::LOCALHOST)?;
        socket.set_multicast_ttl_v4(0)?;
        socket.bind(&SocketAddrV4::new(source.unwrap_or(Ipv4Addr::UNSPECIFIED), 0).into())?;
        let (socket, failing, (over, ended)) = (UdpSocket::from(socket), Arc::new(AtomicBool::new(false)), channel());
        let fails = failing.clone();
        let thread = std::thread::spawn(move || loop {
            // no network now: said once, tried again at the next beat
            let error = socket.send_to(&beacon, to).err();
            if let (Some(e), false) = (&error, fails.swap(error.is_some(), Ordering::SeqCst)) {
                crate::say!("waveglass: the beacon to {} was not sent: {e}", to.ip());
            }
            if ended.recv_timeout(every) != Err(RecvTimeoutError::Timeout) {
                return;
            }
        });
        Ok(Self { over: Some(over), failing, thread: Some(thread) })
    }

    /// Whether the last beacon could not be sent.
    pub fn failing(&self) -> bool {
        self.failing.load(Ordering::SeqCst)
    }
}
impl Drop for Announcer {
    fn drop(&mut self) {
        self.over.take();
        self.thread.take().map(JoinHandle::join);
    }
}

/// A bridge heard: a claim of the machine at `address`.
#[derive(Clone, Debug, PartialEq)]
pub struct Heard {
    /// What it said, held to the beacon's schema and to nothing else.
    pub beacon: Value,
    /// Where the datagram came from, which can be forged.
    pub address: IpAddr,
    /// When its last beacon came.
    pub at: Instant,
}
impl Heard {
    /// The id it claims.
    pub fn id(&self) -> &str {
        self.beacon["id"].as_str().unwrap_or("")
    }
    /// The port it claims to answer on, at `address`.
    pub fn port(&self) -> u16 {
        self.beacon["port"].as_u64().unwrap_or(0) as u16
    }
}

/// The bridges heard lately, the first heard first.
#[derive(Default)]
pub struct Table(Mutex<Vec<Heard>>);

impl Table {
    fn lately(&self, now: Instant) -> MutexGuard<'_, Vec<Heard>> {
        let mut seen = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        seen.retain(|e| now.saturating_duration_since(e.at) <= EXPIRE);
        seen
    }

    /// One datagram from `address`; true when it is a bridge's and the table took it.
    pub fn hear(&self, raw: &[u8], address: IpAddr, now: Instant) -> bool {
        let Some(beacon) = read(raw) else { return false };
        let new = Heard { beacon, address, at: now };
        let mut seen = self.lately(now);
        match seen.iter().position(|e| e.id() == new.id()) {
            // an id belongs to whoever announced it first, until it falls silent
            Some(i) if seen[i].address != address => false,
            Some(i) => {
                seen[i] = new;
                true
            }
            None if seen.len() >= BRIDGES_MAX => false,
            None => {
                seen.push(new);
                true
            }
        }
    }

    /// Those heard within [`EXPIRE`] of `now`, the first heard first. The others are forgotten by the asking.
    pub fn bridges(&self, now: Instant) -> Vec<Heard> {
        self.lately(now).clone()
    }
}

/// Feeds a Table from the beacons that arrive on a port until it is dropped.
pub struct Listener {
    /// The port it listens on: the system's choice when 0 was asked for.
    pub port: u16,
    over: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Listener {
    /// `group` is HERE; a machine that cannot join it hears the network's radios all the same.
    pub fn new(table: Arc<Table>, at: SocketAddrV4, group: Ipv4Addr) -> io::Result<Self> {
        let socket = Socket::new(Domain::IPV4, Type::DGRAM, None)?;
        // several web servers of one machine may listen, each hearing every broadcast
        socket.set_reuse_port(true)?;
        socket.bind(&at.into())?;
        if let Err(e) = socket.join_multicast_v4(&group, &Ipv4Addr::LOCALHOST) {
            crate::say!("waveglass: radios of this computer alone are not heard: {e}");
        }
        socket.set_read_timeout(Some(Duration::from_millis(500)))?;
        let socket = UdpSocket::from(socket);
        let port = socket.local_addr()?.port();
        let over = Arc::new(AtomicBool::new(false));
        let ended = over.clone();
        let thread = std::thread::spawn(move || {
            let mut raw = [0; SIZE_MAX + 1];
            while !ended.load(Ordering::SeqCst) {
                // an error is nothing within the timeout, or a network that went away for a moment
                if let Ok((n, from)) = socket.recv_from(&mut raw) {
                    table.hear(&raw[..n], from.ip(), Instant::now());
                }
            }
        });
        Ok(Self { port, over, thread: Some(thread) })
    }
}
impl Drop for Listener {
    fn drop(&mut self) {
        self.over.store(true, Ordering::SeqCst);
        self.thread.take().map(JoinHandle::join);
    }
}
