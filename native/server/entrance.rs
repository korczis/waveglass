//! Who may listen: everybody, or who holds a key (ADR 0034).
//!
//! With `all`, the default, a request of [`WAYS`] goes to its answer as it came. With `key`,
//! everything a server says of its radio needs a key, and which key each request takes stands in [`WAYS`]. A request
//! that is not there reaches no answer, in either mode, so a new one works only once somebody has decided about it.
//!
//! Three keys open listening: the listening key (`waveglass listen-key`), the tuning token and the admin key. A program
//! sends its key as a bearer. A browser cannot do that with a live stream, so the page enters once, with
//! `POST /api/enter`, and gets a cookie with a session made by chance. A session listens and does nothing else: it
//! tunes nothing, manages nothing and tells nobody who is connected. It ends after 12 hours, by `POST /api/leave` and
//! with the program, and its running streams end with it.
//!
//! [`WAYS`] is not only what the routes should do: [`Entrance::guard`] itself refuses who has the wrong kind of key.
//!
//! Who guesses is stopped by address: after a few different wrong keys every key from there is refused for a minute, a right one
//! too, before it is compared ([`Tries`]). So no answer tells of a key that was tried meanwhile. Sessions, streams that run
//! and other addresses go on; whoever shares the guesser's address, behind a proxy say, is kept out with them. Against many
//! addresses it is the length of the keys that holds.
use std::collections::{BTreeMap, HashMap};
use std::io;
use std::net::{IpAddr, Shutdown, TcpStream};
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use crate::front::{body, same, say, No, TUNE_MAX};
use crate::http::{digest, Answer, Asked};
use crate::supervisor::secret;

/// Which key a request takes where listening needs one: `x-key` in `server/openapi.json`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Needs {
    /// None: the answer says nothing of the radio.
    Nothing,
    /// Any of the three keys, or a session.
    Listen,
    /// Any of the three keys, and no session.
    Bearer,
    /// The tuning token or the admin key.
    Token,
    /// The tuning token; at `waveglass serve` the admin key too.
    Tune,
    /// The admin key.
    Admin,
}

/// Every request a server answers, by its method and path, and the key it takes; `{id}` is one part of a path. What is
/// not here is answered as what the server does not have. A preflight of a browser (OPTIONS) stands beside it and needs
/// no key: it says which sites may ask, and nothing of the radio.
pub const WAYS: [(&str, &str, Needs); 48] = [
    ("GET", "/", Needs::Nothing), ("GET", "/index.html", Needs::Nothing), ("GET", "/rhai.wasm", Needs::Nothing),
    ("GET", "/profile.wasm", Needs::Nothing), ("GET", "/assets/maplibre-gl.js", Needs::Nothing),
    ("GET", "/assets/maplibre-gl.css", Needs::Nothing), ("GET", "/healthz", Needs::Nothing), ("POST", ENTER, Needs::Nothing),
    ("POST", LEAVE, Needs::Nothing), ("GET", "/openapi.json", Needs::Listen), ("GET", "/readyz", Needs::Listen),
    ("GET", "/api/bridges", Needs::Listen), ("GET", "/api/drivers", Needs::Listen), ("GET", "/api/status", Needs::Listen),
    ("GET", "/api/readings", Needs::Listen), ("GET", "/api/survey", Needs::Listen), ("GET", "/api/emissions", Needs::Listen),
    ("GET", "/api/changes", Needs::Listen), ("GET", "/api/explain", Needs::Listen), ("GET", "/api/params", Needs::Listen),
    ("GET", "/api/profiles", Needs::Listen), ("GET", "/api/plan", Needs::Listen), ("POST", "/api/plan", Needs::Listen),
    ("GET", "/api/algoglyph-modulations", Needs::Listen), ("GET", "/api/dsp-chain", Needs::Listen), ("GET", "/api/bands", Needs::Listen),
    ("GET", "/api/module", Needs::Listen), ("GET", "/api/modules", Needs::Listen), ("GET", "/api/jobs", Needs::Listen),
    ("GET", "/api/protocols", Needs::Listen), ("GET", "/api/entities", Needs::Listen), ("GET", "/api/spectrum", Needs::Listen),
    ("GET", "/api/stream", Needs::Listen), ("GET", "/api/iq", Needs::Listen), ("GET", "/api/recording", Needs::Listen),
    ("GET", "/api/audio", Needs::Listen), ("GET", "/api/ws", Needs::Listen), ("POST", "/mcp", Needs::Bearer),
    ("GET", "/api/connected", Needs::Token), ("POST", "/api/tune", Needs::Tune), ("GET", "/api/radios", Needs::Admin),
    ("POST", "/api/radios", Needs::Admin), ("PUT", "/api/radios", Needs::Admin), ("GET", "/api/radios/found", Needs::Admin),
    ("PATCH", "/api/radios/{id}", Needs::Admin), ("DELETE", "/api/radios/{id}", Needs::Admin), ("POST", "/api/profiles", Needs::Admin),
    ("DELETE", "/api/profiles/{id}", Needs::Admin),
];
/// The key a request takes, None for one that no server answers. The list of radios is asked for with a slash behind it too.
pub fn needs(method: &str, path: &str) -> Option<Needs> {
    let path = if path == "/api/radios/" { "/api/radios" } else { path };
    let is = |way: &str| match way.strip_suffix("{id}") {
        Some(before) => path.strip_prefix(before).is_some_and(|id| !id.is_empty() && !id.contains('/')),
        None => way == path,
    };
    WAYS.iter().find(|(m, way, _)| *m == method && is(way)).map(|(_, _, needs)| *needs)
}
/// The method of a request that is not in [`WAYS`], as the routes see it: none of them names it, so each refuses it
/// in its own words.
const NO_WAY: &str = "-";
const ENTER: &str = "/api/enter";
const LEAVE: &str = "/api/leave";

/// What an asker without a key is told: what is wanting, who has it and where it goes. A program older than the key shows
/// its user these words; `listen` is for a program that knows them.
fn refusal() -> Value {
    json!({ "error": "listening to this radio needs a key, and whoever runs it has one: a browser enters it in the radio's own page, a program shows it as a bearer (WAVEGLASS_LISTEN_KEY)", "listen": "key" })
}

/// Where the digest of the listening key is kept, in the folder of the server's state.
pub const FILE: &str = "listen.sha256";
/// Characters of a tuning token that opens listening too, at least: it can be guessed from the network.
const TOKEN_MIN: usize = 16;
/// Sessions at once; one more ends the one that would end first.
pub const SESSIONS: usize = 64;

/// How long things take. The tests shorten them.
#[derive(Clone, Copy)]
pub struct Times {
    /// How long a session lasts.
    pub session: Duration,
    /// How often sessions that are over are looked for: their streams run on for so long at most.
    pub look: Duration,
    /// Different wrong keys from one address, after which it is let in with none.
    pub tries: usize,
    /// For how long that is, and how long a wrong key is remembered before.
    pub shut: Duration,
}
impl Default for Times {
    fn default() -> Self {
        Self { session: Duration::from_secs(12 * 3600), look: Duration::from_secs(1), tries: 5, shut: Duration::from_secs(60) }
    }
}

/// What a connection takes of the radio.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Takes {
    /// Its spectrum.
    Sees,
    /// Its sound.
    Hears,
    /// Its signal as it is received, live or the last seconds.
    Raw,
}
impl Takes {
    const ALL: [(Self, &str); 3] = [(Self::Sees, "sees"), (Self::Hears, "hears"), (Self::Raw, "raw")];
    fn word(self) -> &'static str {
        Self::ALL[self as usize].1
    }
    /// What the answer at a path takes, when it is a stream; None for a WebSocket, which says it of each subscription.
    fn at(path: &str) -> Option<Self> {
        match path {
            "/api/stream" => Some(Self::Sees),
            "/api/audio" => Some(Self::Hears),
            "/api/iq" | "/api/recording" => Some(Self::Raw),
            _ => None,
        }
    }
}

struct Connection {
    takes: Option<Takes>,
    since: SystemTime,
    from: IpAddr,
    /// The session it runs under; None for a program with a key of its own.
    session: Option<String>,
    line: Arc<TcpStream>,
}
/// Who is here. A session is kept by the digest of what its cookie says.
#[derive(Default)]
struct Now {
    sessions: HashMap<String, SystemTime>,
    connections: BTreeMap<u64, Connection>,
    next: u64,
}
impl Now {
    /// Ends the sessions `over` holds for, and what runs under them.
    fn end(&mut self, over: impl Fn(&str, SystemTime) -> bool) {
        self.sessions.retain(|id, until| !over(id, *until));
        for c in self.connections.values() {
            if c.session.as_ref().is_some_and(|s| !self.sessions.contains_key(s)) {
                let _ = c.line.shutdown(Shutdown::Both); // its thread finds that nobody reads
            }
        }
    }
}
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}
fn unix(at: SystemTime) -> f64 {
    at.duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64().floor())
}

/// The digests of the keys; "" for one there is none of.
struct Keys {
    listen: String,
    token: String,
    admin: String,
}
#[derive(Clone, Copy, PartialEq)]
enum Key {
    Listen,
    Token,
    Admin,
}
impl Keys {
    /// Which key this is; nothing is no key, whatever is kept. It is compared with all of them, so the time says neither
    /// which nor where it differs.
    fn which(&self, key: &str) -> Option<Key> {
        if key.is_empty() {
            return None;
        }
        let given = digest(key);
        let is = [(&self.admin, Key::Admin), (&self.token, Key::Token), (&self.listen, Key::Listen)].map(|(kept, which)| same(&given, kept).then_some(which));
        is.into_iter().flatten().next()
    }
}
fn bearer(asked: &Asked) -> &str {
    asked.header("authorization").strip_prefix("Bearer ").unwrap_or_default()
}

/// Who asks: where from, and by which session. It counts what they take for as long as they take it.
#[derive(Clone)]
pub struct Place {
    now: Arc<Mutex<Now>>,
    from: IpAddr,
    line: Arc<TcpStream>,
    session: Option<String>,
}
impl Place {
    /// Counts it as taking this until the answer is dropped. Of a session that ended meanwhile the connection is over.
    pub(crate) fn hold(&self, takes: Option<Takes>) -> Held {
        let mut now = lock(&self.now);
        let id = now.next;
        now.next += 1;
        now.connections.insert(id, Connection { takes, since: SystemTime::now(), from: self.from, session: self.session.clone(), line: self.line.clone() });
        now.end(|_, _| false);
        Held { now: self.now.clone(), id }
    }
}
/// A connection that is counted; dropped, it is not any more.
pub struct Held {
    now: Arc<Mutex<Now>>,
    id: u64,
}
impl Drop for Held {
    fn drop(&mut self) {
        lock(&self.now).connections.remove(&self.id);
    }
}

/// Addresses whose wrong keys are remembered at once; one more takes the place of the one that is over first.
pub const ADDRESSES: usize = 1024;
/// The wrong keys of each address. One key shown again and again, by a program that was not told of the new one, counts once:
/// it guesses nothing.
#[derive(Default)]
pub struct Tries(HashMap<IpAddr, Tried>);
struct Tried {
    until: Instant,
    /// Their digests.
    wrong: Vec<String>,
}
impl Tries {
    /// What `compare` finds of this key, when its address may show one now; else how long it may not. The key is then not
    /// compared at all.
    pub fn look<K>(&mut self, from: IpAddr, key: &str, now: Instant, times: &Times, compare: impl FnOnce(&str) -> Option<K>) -> Result<Option<K>, Duration> {
        let from = place_of(from);
        if self.0.get(&from).is_some_and(|t| t.until <= now) {
            self.0.remove(&from);
        }
        if let Some(shut) = self.0.get(&from).filter(|t| t.wrong.len() >= times.tries) {
            return Err(shut.until - now);
        }
        let found = compare(key);
        if found.is_none() {
            if self.0.len() >= ADDRESSES && !self.0.contains_key(&from) {
                let first = self.0.iter().min_by_key(|(_, t)| t.until).map(|(at, _)| *at);
                first.map(|at| self.0.remove(&at));
            }
            let tried = self.0.entry(from).or_insert_with(|| Tried { until: now + times.shut, wrong: Vec::new() });
            let key = digest(key);
            if !tried.wrong.contains(&key) {
                tried.wrong.push(key);
                if tried.wrong.len() == times.tries { tried.until = now + times.shut; }
            }
        }
        Ok(found)
    }
    /// How many addresses are remembered.
    pub fn len(&self) -> usize {
        self.0.len()
    }
    /// Whether none is.
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}
/// An address as it is counted. Of IPv6 a whole network is one: whoever has one address there has all of them. Not so of the
/// addresses of one link (fe80::/10), which are one network for every neighbour there: each of them is counted by itself.
fn place_of(from: IpAddr) -> IpAddr {
    match from.to_canonical() {
        IpAddr::V6(at) if !at.is_loopback() && !at.is_unicast_link_local() => IpAddr::V6((u128::from(at) >> 64 << 64).into()),
        at => at,
    }
}

/// Whether a token looks as if a person had thought of it: it is no output of a generator of 128 bits, in hexadecimal
/// digits or in letters of both sizes with digits.
pub fn thought_of(token: &str) -> bool {
    let has = |is: fn(&u8) -> bool| token.bytes().any(|b| is(&b));
    let many = token.bytes().collect::<std::collections::BTreeSet<u8>>().len() >= 8;
    let hex = token.len() >= 32 && token.bytes().all(|b| b.is_ascii_hexdigit());
    let mixed = token.len() >= 22 && has(u8::is_ascii_lowercase) && has(u8::is_ascii_uppercase) && has(u8::is_ascii_digit) && !has(u8::is_ascii_whitespace);
    !(many && (hex || mixed))
}

/// The proxies an operator trusts, each with the header in which it says where a request comes from. None: the connection alone
/// says it, for anybody can write a header.
#[derive(Default)]
pub struct Proxies(Vec<(IpAddr, String)>);
impl Proxies {
    /// From WAVEGLASS_CALLERS: `<the proxy's address>=<its header>`, several separated by commas.
    pub fn new(told: &str) -> Result<Self, String> {
        let one = |way: &str| {
            let (at, header) = way.split_once('=')?;
            let header = header.trim();
            let is = (1..=64).contains(&header.len()) && header.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
            Some((at.trim().parse::<IpAddr>().ok()?.to_canonical(), is.then(|| header.to_ascii_lowercase())?))
        };
        let all = told.split(',').map(str::trim).filter(|w| !w.is_empty()).map(one).collect::<Option<_>>();
        all.map(Self).ok_or_else(|| "WAVEGLASS_CALLERS is <address of the proxy>=<its header>, such as 127.0.0.1=X-Forwarded-For".into())
    }
    /// Where a request comes from that came from this address. Of several values the last is the proxy's own: what its client
    /// sent stands before it. A trusted proxy that says no address is itself who asks.
    fn of(&self, peer: IpAddr, asked: &Asked) -> IpAddr {
        let trusted = self.0.iter().find(|(at, _)| *at == peer.to_canonical());
        trusted.and_then(|(_, header)| asked.last_header(header).rsplit(',').next()?.trim().parse().ok()).unwrap_or(peer)
    }
}

/// The entrance of a server: whether listening needs a key, which keys open it, and who is here.
pub struct Entrance {
    /// None: listening is open to everybody.
    keys: Option<Keys>,
    now: Arc<Mutex<Now>>,
    tries: Mutex<Tries>,
    times: Times,
    proxies: Proxies,
}
impl Default for Entrance {
    /// Open to everybody.
    fn default() -> Self {
        Self { keys: None, now: Arc::default(), tries: Mutex::default(), times: Times::default(), proxies: Proxies::default() }
    }
}

impl Entrance {
    /// The entrance as an operator asks for it: `word` is WAVEGLASS_LISTEN, the digests of the keys are in `state`, `token` is
    /// the tuning token and `callers` WAVEGLASS_CALLERS. An error when listening needs a key and there is none.
    pub fn open(word: &str, state: &Path, token: &str, callers: &str) -> Result<Self, String> {
        let kept = |file: &str| std::fs::read_to_string(state.join(file)).unwrap_or_default().trim().to_owned();
        let made = Self::with(word, &kept(FILE), token, &kept("admin.sha256"), Times::default()).map_err(|why| format!("{why} (its folder is {})", state.display()))?.behind(Proxies::new(callers)?);
        if made.closed() {
            crate::say!("waveglass: listening needs a key");
            if !token.is_empty() && thought_of(token) {
                crate::complain!("waveglass: WAVEGLASS_TOKEN opens listening too, and it does not look like one made by chance: whoever guesses it listens and tunes. Make one with openssl rand -hex 16");
            }
        }
        Ok(made)
    }

    /// The same from the digests of the listening key and the admin key.
    pub fn with(word: &str, listen: &str, token: &str, admin: &str, times: Times) -> Result<Self, String> {
        match word {
            "all" => return Ok(Self::default()),
            "key" => {}
            // what was written there may be a key
            _ => return Err("WAVEGLASS_LISTEN is all or key".into()),
        }
        if listen.len() != digest("").len() || !listen.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
            return Err("WAVEGLASS_LISTEN=key needs a listening key, and none is kept: `waveglass listen-key` makes one".into());
        }
        if [listen, admin].contains(&digest("").as_str()) {
            return Err("the digest kept of the listening key or the admin key is the one of no key at all: `waveglass listen-key` and `waveglass admin-key` make new ones".into());
        }
        if !token.is_empty() && token.trim().len() < TOKEN_MIN {
            return Err(format!("WAVEGLASS_TOKEN opens listening too, so with WAVEGLASS_LISTEN=key it has at least {TOKEN_MIN} characters, such as the output of openssl rand -hex 16"));
        }
        let token = if token.is_empty() { String::new() } else { digest(token) };
        if [token.as_str(), admin].contains(&listen) {
            return Err("the listening key may not be the tuning token or the admin key: who listens would tune".into());
        }
        let made = Self { keys: Some(Keys { listen: listen.into(), token, admin: admin.into() }), times, ..Self::default() };
        let now = Arc::downgrade(&made.now);
        std::thread::spawn(move || sweep(&now, times.look));
        Ok(made)
    }

    /// The same behind proxies that are believed where a request comes from.
    pub fn behind(self, proxies: Proxies) -> Self {
        Self { proxies, ..self }
    }

    /// Whether listening needs a key.
    pub fn closed(&self) -> bool {
        self.keys.is_some()
    }

    /// Whether a program that was told to look for others, or to be found by them, does so: not when listening needs a
    /// key, because a beacon says that a radio is here, and so does a question to whoever sent one.
    pub fn seeks(&self, told: bool) -> bool {
        if told && self.closed() {
            crate::say!("waveglass: --discover is left aside: with WAVEGLASS_LISTEN=key this program contacts nobody it was not named");
        }
        told && !self.closed()
    }

    /// Whether a web server may show this listening key to its bridges: one that is open itself would give what it opens to
    /// whoever reaches it.
    pub fn lends(&self, key: &str) -> Result<(), String> {
        if key.is_empty() || self.closed() {
            return Ok(());
        }
        Err("WAVEGLASS_LISTEN_KEY is set and this server is open, so everybody who reaches it would listen with that key: set WAVEGLASS_LISTEN=key here too, or take WAVEGLASS_LISTEN_KEY out".into())
    }

    /// The answer of `route`, for who may have it. `own` says that the request comes from this server's own page or from
    /// no page. What takes a key of `lacks` is not at this address, whoever asks. `route` is told who asks, for what they take later;
    /// None where everybody may.
    pub(crate) fn guard(&self, asked: &mut Asked, own: bool, lacks: &[Needs], route: impl FnOnce(&mut Asked, Option<&Place>) -> Result<Answer, No>) -> Result<Answer, No> {
        let path = asked.path.split('?').next().unwrap_or_default().to_owned();
        let preflight = asked.method == "OPTIONS";
        let needs = needs(&asked.method, &path).filter(|n| !lacks.contains(n));
        if needs.is_none() && !preflight {
            asked.method = NO_WAY.into();
        }
        let Some(keys) = &self.keys else { return route(asked, None) };
        match (asked.method.as_str(), path.as_str()) {
            ("POST", ENTER) => return self.enter(keys, asked, own),
            ("POST", LEAVE) => return self.leave(asked, own),
            // a link from the page tells nobody where this radio stands, and no other site shows the page in its own
            ("GET", "/" | "/index.html") => return route(asked, None).map(|page| page.mended(marked).with("Referrer-Policy", "same-origin").with("Content-Security-Policy", "frame-ancestors 'self'")),
            _ if preflight || needs == Some(Needs::Nothing) => return route(asked, None),
            _ => {}
        }
        let key = match bearer(asked) {
            "" => None,
            shown => match self.tried(keys, asked, shown)? { Ok(key) => key, Err(shut) => return Ok(shut) },
        };
        match self.known(key.is_some(), asked, own && needs != Some(Needs::Bearer))? {
            None => Ok(say(401, &refusal()).with("WWW-Authenticate", "Bearer")),
            Some(place) => self.may(keys, needs, key, asked).and_then(|()| route(asked, Some(&place))).map(|a| a.keeping(|| place.hold(Takes::at(&path)))),
        }
    }

    /// Whether this key, None for a session, is of the kind the table asks for. Who tunes with the admin key is refused by a server
    /// that has nobody to manage: that is the one thing its route decides.
    fn may(&self, keys: &Keys, needs: Option<Needs>, key: Option<Key>, asked: &Asked) -> Result<(), No> {
        match needs {
            Some(Needs::Token) if !matches!(key, Some(Key::Token | Key::Admin)) => Err(untold()),
            Some(Needs::Tune) if key != Some(Key::Admin) => self.tunes(asked),
            Some(Needs::Admin) if key != Some(Key::Admin) => Err(unmanaged(&keys.admin)),
            _ => Ok(()),
        }
    }

    /// Who asks, when they may listen: by a key they showed, or a session. `cookies` says whether a session counts for this request.
    fn known(&self, by_key: bool, asked: &Asked, cookies: bool) -> Result<Option<Place>, No> {
        // a cookie goes with every request of the browser: it counts for this server's own page alone, and not for an
        // agent, whose tools ask this server again with the key they were given
        let session = if by_key || !cookies { None } else { self.session(asked) };
        if !by_key && session.is_none() {
            return Ok(None);
        }
        let (peer, line) = asked.line().map_err(|e| (500, e.to_string()))?;
        Ok(Some(Place { now: self.now.clone(), from: self.proxies.of(peer, asked), line: Arc::new(line), session }))
    }

    /// Which key this is, None for a wrong one; or the answer to an address that showed too many wrong ones, which is the
    /// same whatever it shows. The address is the connection's, or what a proxy the operator trusts says.
    fn tried(&self, keys: &Keys, asked: &Asked, key: &str) -> Result<Result<Option<Key>, Answer>, No> {
        let (peer, _) = asked.line().map_err(|e| (500, e.to_string()))?;
        Ok(lock(&self.tries).look(self.proxies.of(peer, asked), key, Instant::now(), &self.times, |key| keys.which(key)).map_err(|left| {
            say(429, &json!({ "error": "too many wrong keys came from this address: for a minute none is looked at, the right one neither" })).with("Retry-After", &(left.as_secs() + 1).to_string())
        }))
    }

    /// The running session of a request's cookie. A browser says where a request comes from: another site's, or that of
    /// another port of this host, is not this page's, although the cookie comes with it.
    fn session(&self, asked: &Asked) -> Option<String> {
        if !["", "same-origin", "none"].contains(&asked.header("sec-fetch-site")) {
            return None;
        }
        let name = cookie(asked);
        let shown = asked.header("cookie").split(';').filter_map(|c| c.trim().split_once('=')).filter(|(n, _)| *n == name).map(|(_, v)| digest(v));
        let now = lock(&self.now);
        shown.into_iter().find(|id| now.sessions.get(id).is_some_and(|until| *until > SystemTime::now()))
    }

    fn enter(&self, keys: &Keys, asked: &mut Asked, own: bool) -> Result<Answer, No> {
        if !own {
            return Err((403, "only this server's own page enters here; a proxy in front of it has to keep the Host header".into()));
        }
        // a page of another site cannot send this type without asking first
        if !asked.header("content-type").starts_with("application/json") {
            return Err((415, "the key is sent as application/json".into()));
        }
        let sent: Value = serde_json::from_slice(&body(asked, TUNE_MAX)?).unwrap_or_default();
        let key = sent["key"].as_str().ok_or((400, "key: the listening key, in a JSON object".to_owned()))?;
        match self.tried(keys, asked, key)? {
            Ok(Some(_)) => {}
            Ok(None) => return Err((401, "this key does not open this radio".into())),
            Err(shut) => return Ok(shut),
        }
        let id = secret().map_err(|e| (500, e.to_string()))?;
        let mut now = lock(&self.now);
        if now.sessions.len() >= SESSIONS {
            let first = now.sessions.iter().min_by_key(|(_, until)| **until).map(|(id, _)| id.clone());
            now.end(|id, _| Some(id) == first.as_deref());
        }
        now.sessions.insert(digest(&id), SystemTime::now() + self.times.session);
        let ends = self.times.session.as_secs();
        let secure = asked.header("origin").starts_with("https://") || asked.header("x-forwarded-proto").eq_ignore_ascii_case("https");
        let kept = format!("{}={id}; Path=/; Max-Age={ends}; HttpOnly; SameSite=Strict{}", cookie(asked), if secure { "; Secure" } else { "" });
        Ok(say(200, &json!({ "ends_s": ends })).with("Set-Cookie", &kept))
    }

    fn leave(&self, asked: &Asked, own: bool) -> Result<Answer, No> {
        if !own {
            return Err((403, "only this server's own page leaves here".into()));
        }
        if let Some(session) = self.session(asked) {
            lock(&self.now).end(|id, _| id == session);
        }
        Ok(say(200, &json!({ "ok": true })).with("Set-Cookie", &format!("{}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict", cookie(asked))))
    }

    /// Whether who asks may tune, as far as the entrance knows: a key that listens and a session do not, also where no
    /// tuning token is set, which without a key at the entrance means that everybody tunes.
    pub(crate) fn tunes(&self, asked: &Asked) -> Result<(), No> {
        match &self.keys {
            Some(keys) if keys.token.is_empty() => Err((403, "with WAVEGLASS_LISTEN=key nobody tunes without a token: set WAVEGLASS_TOKEN where the server runs".into())),
            Some(keys) if keys.which(bearer(asked)) != Some(Key::Token) => Err((401, "tuning needs the bearer token".into())),
            _ => Ok(()),
        }
    }

    /// Who takes what of the radio, since when and from which address: for who holds the tuning token or the admin key.
    pub(crate) fn connected(&self, asked: &Asked) -> Result<Answer, No> {
        let Some(keys) = &self.keys else { return Err((404, "not found".into())) };
        if !matches!(keys.which(bearer(asked)), Some(Key::Token | Key::Admin)) {
            return Err(untold()); // untested: a second lock, since the door asks for this key first (may)
        }
        let now = lock(&self.now);
        let all: Vec<(Takes, &Connection)> = now.connections.values().filter_map(|c| Some((c.takes?, c))).collect();
        let mut said = json!({ "schema": "waveglass-connected/1", "now": unix(SystemTime::now()), "sessions": now.sessions.len() });
        for (takes, word) in Takes::ALL {
            said[word] = json!(all.iter().filter(|(t, _)| *t == takes).count());
        }
        said["connected"] = all.iter().map(|(takes, c)| json!({ "takes": takes.word(), "since": unix(c.since), "from": c.from.to_string(), "by": if c.session.is_some() { "session" } else { "key" } })).collect();
        Ok(say(200, &said))
    }
}

fn untold() -> No {
    (401, "who is connected is told to who holds the tuning token or the admin key".into())
}
/// Why who asks manages nothing; `kept` is the digest of the admin key, "" for none.
pub(crate) fn unmanaged(kept: &str) -> No {
    if kept.is_empty() {
        return (403, "nobody manages this server's radios yet: `waveglass admin-key` on its machine makes the key".into());
    }
    (401, "managing the radios needs the admin key".into())
}

/// Why a tune that went without a key was refused: the listening key never goes with one, so who has it is told what is
/// wanting, and not that listening needs a key.
pub(crate) fn untuned(why: String) -> String {
    if refusal()["error"] == why { "tuning needs the bearer token".into() } else { why }
}

/// The page told that listening needs a key here: it then loads nothing from anybody else. Without its mark it goes on
/// as it is, and learns of the key at the first refusal.
fn marked(page: Vec<u8>) -> Vec<u8> {
    const AFTER: &[u8] = b"<meta charset=\"utf-8\">";
    match page.windows(AFTER.len()).position(|w| w == AFTER) {
        Some(at) => [&page[..at + AFTER.len()], b"<meta name=\"waveglass-listen\" content=\"key\">", &page[at + AFTER.len()..]].concat(),
        None => page,
    }
}

/// The name of the cookie: a browser keeps one list for every port of a machine.
fn cookie(asked: &Asked) -> String {
    format!("waveglass-{}", asked.here().map_or(0, |at| at.port()))
}

/// Ends the sessions whose time is over, for as long as there is an entrance.
fn sweep(now: &Weak<Mutex<Now>>, look: Duration) {
    while let Some(now) = now.upgrade() {
        let at = SystemTime::now();
        lock(&now).end(|_, until| until <= at);
        drop(now);
        std::thread::sleep(look);
    }
}

/// `waveglass listen-key`: a new listening key, whose digest alone is kept in `state`.
pub fn make(state: &Path) -> io::Result<String> {
    let key = secret()?;
    std::fs::create_dir_all(state)?;
    std::fs::write(state.join(FILE), digest(&key))?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;

    /// The entrance alone, before routes that refuse nobody: a route that forgets to ask for its key is closed all the same.
    #[test]
    fn the_guard_itself_refuses_the_wrong_kind_of_key() {
        let door = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let keys = ["a key made by chance", "a tuning token of a good length", "the admin key"];
        let with = |token: &str, admin: &str| Entrance::with("key", &digest(keys[0]), token, admin, Times { tries: usize::MAX, ..Times::default() }).unwrap();
        let code = |entrance: &Entrance, method: &str, path: &str, key: &str, lacks: &[Needs]| {
            let mut asker = TcpStream::connect(door.local_addr().unwrap()).unwrap();
            write!(asker, "{method} {path} HTTP/1.1\r\nAuthorization: Bearer {key}\r\n\r\n").unwrap();
            let mut asked = Asked::read(door.accept().unwrap().0).unwrap();
            entrance.guard(&mut asked, true, lacks, |asked, _| if asked.method == NO_WAY { Err((404, String::new())) } else { Ok(Answer::empty(200)) }).map_or_else(|no| no.0, |answer| answer.status)
        };
        let all = with(keys[1], &digest(keys[2]));
        for (method, path, needs) in WAYS.iter().filter(|(_, path, _)| ![ENTER, LEAVE].contains(path)) {
            let may = match needs {
                Needs::Nothing => [true; 4],
                Needs::Listen | Needs::Bearer => [false, true, true, true],
                Needs::Token | Needs::Tune => [false, false, true, true],
                Needs::Admin => [false, false, false, true],
            };
            let path = path.replace("{id}", "a");
            for (key, may) in ["wrong", keys[0], keys[1], keys[2]].into_iter().zip(may) {
                assert_eq!(code(&all, method, &path, key, &[]), if may { 200 } else { 401 }, "{method} {path} with {key}");
            }
        }
        // what an address does not have is not there for who has a key, and no news for who has none
        assert_eq!(["wrong", keys[0], keys[2]].map(|key| code(&all, "GET", "/api/radios", key, &[Needs::Admin])), [401, 404, 404]);
        // where there is no such key at all, nobody has it
        let few = with("", "");
        assert_eq!([("POST", "/api/tune"), ("GET", "/api/radios"), ("GET", "/api/connected")].map(|(method, path)| code(&few, method, path, keys[0], &[])), [403, 403, 401]);
    }
}
