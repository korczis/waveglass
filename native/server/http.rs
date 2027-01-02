//! A small HTTP/1.1 server: a thread and a connection for each request.
//!
//! A gate holds requests open for half a minute. A server that hands a new connection to a worker it
//! believes idle leaves it unread behind a held one when two come together (tiny_http 0.12 does); here
//! nobody waits for another's thread. What a stranger can take is bounded: connections, the size of a head
//! and of a body, and the time to send them.
use std::io::{self, Read, Write};
use std::net::{IpAddr, Shutdown, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::json;
use sha2::{Digest, Sha256};

const HEAD_MAX: usize = 16 * 1024;
const HEADERS_MAX: usize = 64;
/// Connections at once; one more is closed unanswered.
pub(crate) const CONNECTIONS_MAX: usize = 256;
/// The time to send a whole request, and to take the answer.
const SEND: Duration = Duration::from_secs(10);
/// The time a reader gets to close first: closed under unread bytes, a connection loses its last answer.
const LINGER: Duration = Duration::from_secs(1);

/// The headers of an answer in JSON that any page may read: nothing here depends on cookies.
pub(crate) const ANY_PAGE: &[(&str, &str)] = &[
    ("Content-Type", "application/json"), ("Cache-Control", "no-store"), ("X-Robots-Tag", "noindex"),
    ("Access-Control-Allow-Origin", "*"), ("Access-Control-Allow-Headers", "Content-Type"), ("Access-Control-Max-Age", "86400"),
];

/// A status and its JSON; None is an answer without a body.
pub type Said = (u16, Option<String>);
/// A refusal with its reason, as JSON.
pub(crate) fn refused(status: u16, why: &str) -> Said {
    (status, Some(json!({ "error": why }).to_string()))
}

/// The environment's proxy for who asks at `url` with a secret: only over https, which it carries unread. An http
/// address, on this machine or another, is asked directly.
pub(crate) fn proxy(url: &str) -> Option<ureq::Proxy> {
    url.get(..8).filter(|scheme| scheme.eq_ignore_ascii_case("https://")).and_then(|_| ureq::Proxy::try_from_env())
}

/// The SHA-256 of a secret, in hex: what a public host is told of it.
pub fn digest(secret: &str) -> String {
    Sha256::digest(secret).iter().map(|b| format!("{b:02x}")).collect()
}

/// Works on so many requests at once, and tells one more to come later.
pub(crate) struct Held(AtomicUsize, usize);
impl Held {
    /// Room for `most` requests.
    pub(crate) fn new(most: usize) -> Self {
        Self(AtomicUsize::new(0), most)
    }
    /// What `work` says, or 429 without calling it when there is no room.
    pub(crate) fn run(&self, work: impl FnOnce() -> Said) -> Said {
        /// Gives the place back however the work ends, a panic included.
        struct Place<'a>(&'a AtomicUsize);
        impl Drop for Place<'_> {
            fn drop(&mut self) {
                self.0.fetch_sub(1, Ordering::SeqCst);
            }
        }
        let before = self.0.fetch_add(1, Ordering::SeqCst);
        let _place = Place(&self.0);
        if before < self.1 { work() } else { refused(429, "too many requests at once") }
    }
}

/// The stream until a moment, whatever the number of reads.
struct Until(TcpStream, Instant);
impl Read for Until {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let left = self.1.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(io::ErrorKind::TimedOut.into());
        }
        self.0.set_read_timeout(Some(left))?;
        self.0.read(buf)
    }
}

/// What a stream writes with until its reader leaves; every write is on its way when it returns.
pub type Flow = Box<dyn FnOnce(&mut dyn Write) -> io::Result<()> + Send>;
/// What speaks on a connection that left HTTP; it is given what came behind the head.
pub type Talk = Box<dyn FnOnce(TcpStream, Vec<u8>) -> io::Result<()> + Send>;
enum Body {
    None,
    Whole(Vec<u8>),
    Flow(Flow),
    Talk(Talk),
}

/// An answer: a status, headers of its own, and a body or a stream.
pub struct Answer {
    pub(crate) status: u16,
    headers: Vec<(&'static str, String)>,
    body: Body,
}
impl Answer {
    /// An answer with a body of the media type `kind`. Its length is known, so it is sent whole.
    pub fn new(status: u16, kind: &str, body: impl Into<Vec<u8>>) -> Self {
        Self { status, headers: Vec::new(), body: Body::Whole(body.into()) }.with("Content-Type", kind)
    }
    /// A status and nothing else, such as 204.
    pub fn empty(status: u16) -> Self {
        Self { status, headers: Vec::new(), body: Body::None }
    }
    /// A stream: it ends with the connection.
    pub fn flow(kind: &str, flow: impl FnOnce(&mut dyn Write) -> io::Result<()> + Send + 'static) -> Self {
        Self { status: 200, headers: Vec::new(), body: Body::Flow(Box::new(flow)) }.with("Content-Type", kind)
    }
    /// The connection goes on in another protocol, by `name` (101).
    pub fn talk(name: &str, talk: impl FnOnce(TcpStream, Vec<u8>) -> io::Result<()> + Send + 'static) -> Self {
        Self { status: 101, headers: Vec::new(), body: Body::Talk(Box::new(talk)) }.with("Upgrade", name)
    }
    /// An answer that goes on after its head, a stream or another protocol, makes `what` and drops it when it is over.
    /// Any other is as it was, and makes none.
    pub(crate) fn keeping<T: Send + 'static>(mut self, what: impl FnOnce() -> T) -> Self {
        self.body = match self.body {
            Body::Flow(flow) => { let kept = what(); Body::Flow(Box::new(move |out| { let _kept = kept; flow(out) })) }
            Body::Talk(talk) => { let kept = what(); Body::Talk(Box::new(move |stream, rest| { let _kept = kept; talk(stream, rest) })) }
            whole => whole,
        };
        self
    }
    /// The same with other bytes in a whole body.
    pub(crate) fn mended(mut self, mend: impl FnOnce(Vec<u8>) -> Vec<u8>) -> Self {
        if let Body::Whole(raw) = self.body {
            self.body = Body::Whole(mend(raw));
        }
        self
    }
    /// A header; what would end its line is left out.
    pub fn with(mut self, name: &'static str, value: &str) -> Self {
        self.headers.push((name, value.chars().filter(|c| !c.is_control()).collect()));
        self
    }
}
impl From<(u16, Option<String>)> for Answer {
    fn from((status, body): (u16, Option<String>)) -> Self {
        Self { status, headers: Vec::new(), body: body.map_or(Body::None, |b| Body::Whole(b.into_bytes())) }
    }
}

/// One connection among those open; dropped, by a panic too, its place is free.
struct Open(Arc<AtomicUsize>);
impl Drop for Open {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// A request whose head was read.
pub struct Asked {
    /// As it was sent, in capitals by custom.
    pub method: String,
    /// The request's target with its query, not decoded.
    pub path: String,
    headers: Vec<(String, String)>,
    /// What came behind the head.
    rest: Vec<u8>,
    stream: Until,
}

/// Why a body was not read.
#[derive(Debug, PartialEq)]
pub enum Unread {
    /// It is longer than was allowed; what came of it is thrown away.
    TooLarge,
    /// It ended early, came too slowly, or its length makes no sense.
    Broken,
}

impl Asked {
    pub(crate) fn read(stream: TcpStream) -> Option<Self> {
        let mut stream = Until(stream, Instant::now() + SEND);
        let (mut raw, mut part) = (Vec::new(), [0; 4096]);
        loop {
            let n = stream.read(&mut part).ok().filter(|n| *n > 0)?;
            raw.extend_from_slice(&part[..n]);
            let mut headers = [httparse::EMPTY_HEADER; HEADERS_MAX];
            let mut head = httparse::Request::new(&mut headers);
            if let httparse::Status::Complete(end) = head.parse(&raw).ok()? {
                let headers = head.headers.iter().map(|h| (h.name.to_ascii_lowercase(), String::from_utf8_lossy(h.value).into_owned())).collect();
                let (method, path) = (head.method?.to_owned(), head.path?.to_owned());
                return Some(Self { method, path, headers, rest: raw.split_off(end), stream });
            }
            if raw.len() > HEAD_MAX {
                return None;
            }
        }
    }

    /// A header by its name in lower case, or "".
    pub fn header(&self, name: &str) -> &str {
        self.headers.iter().find(|(n, _)| n == name).map_or("", |(_, v)| v)
    }
    /// The key it shows as a bearer, or "". The name of a scheme is the same in small letters and large (RFC 9110, 11.1); a key is not.
    pub fn bearer(&self) -> &str {
        self.header("authorization").split_once(' ').filter(|(scheme, _)| scheme.eq_ignore_ascii_case("bearer")).map_or("", |(_, key)| key)
    }

    /// The last one of that name: what a proxy added stands behind what its client sent.
    pub fn last_header(&self, name: &str) -> &str {
        self.headers.iter().rfind(|(n, _)| n == name).map_or("", |(_, v)| v)
    }

    /// The other end of the connection: a proxy, where one stands before this server.
    pub fn there(&self) -> io::Result<SocketAddr> {
        self.stream.0.peer_addr()
    }

    /// This server's own address, as the asker reached it.
    pub fn here(&self) -> io::Result<SocketAddr> {
        self.stream.0.local_addr()
    }

    /// Where the asker is, and the connection to it: who shuts that one down ends the answer.
    pub(crate) fn line(&self) -> io::Result<(IpAddr, TcpStream)> {
        Ok((self.stream.0.peer_addr()?.ip(), self.stream.0.try_clone()?))
    }

    fn more(&mut self) -> Result<(), Unread> {
        let mut part = [0; 4096];
        let n = self.stream.read(&mut part).ok().filter(|n| *n > 0).ok_or(Unread::Broken)?;
        self.rest.extend_from_slice(&part[..n]);
        Ok(())
    }
    fn take(&mut self, n: usize) -> Result<Vec<u8>, Unread> {
        while self.rest.len() < n {
            self.more()?;
        }
        let tail = self.rest.split_off(n);
        Ok(std::mem::replace(&mut self.rest, tail))
    }

    /// The body, of `most` bytes at most.
    pub fn body(&mut self, most: usize) -> Result<Vec<u8>, Unread> {
        if self.header("transfer-encoding").is_empty() {
            let length = match self.header("content-length") {
                "" => 0,
                n => n.parse::<usize>().map_err(|_| Unread::Broken)?,
            };
            return if length > most { Err(Unread::TooLarge) } else { self.take(length) };
        }
        let mut body = Vec::new();
        loop {
            let (head, size) = loop {
                match httparse::parse_chunk_size(&self.rest).map_err(|_| Unread::Broken)? {
                    httparse::Status::Complete(found) => break found,
                    httparse::Status::Partial if self.rest.len() > HEAD_MAX => return Err(Unread::Broken),
                    httparse::Status::Partial => self.more()?,
                }
            };
            if size > (most - body.len()) as u64 {
                return Err(Unread::TooLarge);
            }
            self.take(head)?;
            if size == 0 {
                return Ok(body);
            }
            body.extend(self.take(size as usize)?);
            self.take(2)?;
        }
    }

    fn answer(mut self, headers: &[(&str, &str)], answer: Answer) {
        let status = answer.status;
        let mut head = format!("HTTP/1.1 {status} \r\nConnection: {}\r\n", if status == 101 { "Upgrade" } else { "close" });
        for (name, value) in headers.iter().copied().chain(answer.headers.iter().map(|(n, v)| (*n, v.as_str()))) {
            head += &format!("{name}: {value}\r\n");
        }
        let (body, flow, talk) = match answer.body {
            Body::None => (Vec::new(), None, None),
            Body::Whole(b) => (b, None, None),
            Body::Flow(f) => (Vec::new(), Some(f), None),
            Body::Talk(t) => (Vec::new(), None, Some(t)),
        };
        if status != 204 && flow.is_none() && talk.is_none() {
            head += &format!("Content-Length: {}\r\n", body.len());
        }
        let mut raw = (head + "\r\n").into_bytes();
        raw.extend(body);
        let stream = &mut self.stream;
        let _ = stream.0.set_write_timeout(Some(SEND));
        // small items go out as they come, and are not held back for a fuller packet
        let _ = stream.0.set_nodelay(true);
        if let Some(talk) = talk {
            let rest = std::mem::take(&mut self.rest);
            let _ = stream.0.write_all(&raw).and_then(|()| stream.0.try_clone()).and_then(|s| talk(s, rest));
            return;
        }
        // the reader may have left: then every step says so and none matters
        let sent = stream.0.write_all(&raw).and_then(|()| flow.map_or(Ok(()), |f| f(&mut stream.0)));
        if sent.is_ok() && stream.0.shutdown(Shutdown::Write).is_ok() {
            stream.1 = Instant::now() + LINGER;
            let _ = io::copy(stream, &mut io::sink());
        }
    }
}

/// A bound port and who answers on it.
///
/// ```
/// use std::io::{Read, Write};
/// use std::net::TcpStream;
/// use std::sync::Arc;
/// use waveglass::http::{Answer, Server};
///
/// let server = Arc::new(Server::bind("127.0.0.1:0").unwrap()); // a port of the system's choice
/// let serves = server.clone();
/// let thread = std::thread::spawn(move || {
///     serves.serve(&[], |asked| Answer::new(200, "text/plain", asked.path.clone()));
/// });
///
/// let mut to = TcpStream::connect(server.addr()).unwrap();
/// to.write_all(b"GET /healthz HTTP/1.1\r\n\r\n").unwrap();
/// let mut said = String::new();
/// to.read_to_string(&mut said).unwrap();
/// assert!(said.starts_with("HTTP/1.1 200") && said.ends_with("/healthz"));
///
/// server.stop();
/// thread.join().unwrap();
/// ```
pub struct Server {
    listener: TcpListener,
    over: AtomicBool,
}

impl Server {
    /// Takes `addr`, `<address>:<port>`. Connections wait from now on, and are answered once [`Server::serve`] runs.
    pub fn bind(addr: &str) -> io::Result<Self> {
        Ok(Self { listener: TcpListener::bind(addr)?, over: AtomicBool::new(false) })
    }
    /// Where it listens, with the port the system chose when 0 was asked for.
    pub fn addr(&self) -> SocketAddr {
        self.listener.local_addr().expect("a bound listener has an address")
    }

    /// Answers with what `answer` says of each request until `stop`; `headers` go with every answer.
    pub fn serve<F, A>(&self, headers: &'static [(&'static str, &'static str)], answer: F)
    where
        F: Fn(&mut Asked) -> A + Send + Sync + 'static,
        A: Into<Answer>,
    {
        let (answer, open) = (Arc::new(answer), Arc::new(AtomicUsize::new(0)));
        for stream in self.listener.incoming() {
            if self.over.load(Ordering::SeqCst) {
                return;
            }
            let Ok(stream) = stream else {
                // untested-begin: it needs a process without a free descriptor, which no other test would survive
                std::thread::sleep(Duration::from_millis(50)); // one will be free
                continue;
                // untested-end
            };
            let place = Open(open.clone());
            if open.fetch_add(1, Ordering::SeqCst) >= CONNECTIONS_MAX {
                continue;
            }
            let answer = answer.clone();
            std::thread::spawn(move || {
                let _place = place;
                if let Some(mut asked) = Asked::read(stream) {
                    let said = answer(&mut asked).into();
                    asked.answer(headers, said);
                }
            });
        }
    }

    /// Makes [`Server::serve`] return. Requests that are being answered go on in their threads.
    pub fn stop(&self) {
        self.over.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(self.addr()); // the listener wakes and sees it
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn work_that_panics_gives_its_place_back() {
        let held = Held::new(1);
        for _ in 0..3 {
            assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| held.run(|| panic!("on purpose")))).is_err());
        }
        assert_eq!(held.run(|| held.run(|| (200, None))).0, 429, "one place, and it is taken");
        assert_eq!(held.run(|| (200, None)).0, 200);
    }
    #[test]
    fn a_reader_that_is_late_reads_nothing_even_when_bytes_are_there() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut sender = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        sender.write_all(b"late").unwrap();
        let stream = listener.accept().unwrap().0;
        let mut late = Until(stream.try_clone().unwrap(), Instant::now());
        assert_eq!(late.read(&mut [0; 4]).unwrap_err().kind(), io::ErrorKind::TimedOut);
        assert_eq!(Until(stream, Instant::now() + SEND).read(&mut [0; 4]).unwrap(), 4);
    }
}
