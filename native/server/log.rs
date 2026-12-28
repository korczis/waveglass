//! What the programs say of themselves. Whoever reads a log may leave at any moment, and `println!` and
//! `eprintln!` then end the thread that spoke: a radio would die of its next line. A line said here is lost
//! instead, and the program goes on.
use std::fmt::{Arguments, Display};
use std::io::Write;
use std::sync::{Mutex, PoisonError};
use std::time::Instant;

/// One whole line to `out`, or nothing where nobody reads it.
pub fn line(mut out: impl Write, said: Arguments) {
    let _ = out.write_all(format!("{said}\n").as_bytes());
}

/// `println!` for a line of the log.
#[macro_export]
macro_rules! say {
    ($($said:tt)*) => { $crate::log::line(std::io::stdout(), format_args!($($said)*)) };
}
/// `eprintln!` for a line of the log.
#[macro_export]
macro_rules! complain {
    ($($said:tt)*) => { $crate::log::line(std::io::stderr(), format_args!($($said)*)) };
}

/// How far a call from a page came, for the log: the page can say only that it waited in vain.
pub struct Went {
    began: Instant,
    /// What happened and when, in ms; nothing once the call's channel has opened.
    steps: Mutex<Option<Vec<String>>>,
}
impl Default for Went {
    fn default() -> Self {
        Self { began: Instant::now(), steps: Mutex::new(Some(Vec::new())) }
    }
}
impl Went {
    /// `part` of the call has come to `state`.
    pub fn note(&self, part: &str, state: impl Display) {
        if let Some(steps) = self.steps.lock().unwrap_or_else(PoisonError::into_inner).as_mut() {
            steps.push(format!("{part} {state} {}", self.began.elapsed().as_millis()));
        }
    }
    /// The call's channel is open: there is nothing to say of it.
    pub fn opened(&self) {
        *self.steps.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
    /// What a call went through whose channel never opened. It names no address, only how many ways of each kind
    /// the page's `offer` and the radio's `answer` named.
    pub fn unopened(&self, offer: &str, answer: &str) -> Option<String> {
        let ways = |sdp: &str| {
            let count = |kind: &str| sdp.lines().filter(|l| l.starts_with("a=candidate:") && l.contains(&format!(" typ {kind}"))).count();
            let named: Vec<_> = ["host", "srflx", "prflx", "relay"].iter().map(|k| (count(k), k)).filter(|(n, _)| *n > 0).map(|(n, k)| format!("{n} {k}")).collect();
            if named.is_empty() { "none".to_owned() } else { named.join(", ") }
        };
        let steps = self.steps.lock().unwrap_or_else(PoisonError::into_inner);
        steps.as_ref().map(|s| format!("a caller was answered and its channel never opened; ways named by the page: {}, by the radio: {}; ms: {}", ways(offer), ways(answer), s.join(", ")))
    }
}
