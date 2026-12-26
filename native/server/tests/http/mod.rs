//! One request over a real socket, for the tests of the programs that serve.
#![allow(dead_code)] // each test program takes what it needs
use std::io::{Read, Write};
use std::net::TcpStream;
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::Value;

pub const MS: fn(u64) -> Duration = Duration::from_millis;

/// (status, headers in lower case, JSON) of one request.
pub fn ask(method: &str, url: &str, body: &str, secret: &str) -> (u16, String, Value) {
    let (host, path) = url.strip_prefix("http://").unwrap().split_once('/').unwrap();
    raw(host, format!("{method} /{path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\nAuthorization: Bearer {secret}\r\nContent-Length: {}\r\n\r\n{body}", body.len()).as_bytes())
}
pub fn raw(host: &str, bytes: &[u8]) -> (u16, String, Value) {
    let mut s = TcpStream::connect(host).unwrap();
    s.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
    s.write_all(bytes).unwrap();
    let mut text = String::new();
    s.read_to_string(&mut text).unwrap();
    let (head, body) = text.split_once("\r\n\r\n").unwrap();
    (head[9..12].parse().unwrap(), head.to_lowercase(), serde_json::from_str(body).unwrap_or(Value::Null))
}
pub fn until(what: &str, ok: impl Fn() -> bool) {
    let end = Instant::now() + Duration::from_secs(8);
    while !ok() {
        assert!(Instant::now() < end, "never: {what}");
        sleep(MS(10));
    }
}
