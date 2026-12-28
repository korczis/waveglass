//! What the programs say of themselves. Whoever reads a log may leave at any moment, and `println!` and
//! `eprintln!` then end the thread that spoke: a radio would die of its next line. A line said here is lost
//! instead, and the program goes on.
use std::fmt::Arguments;
use std::io::Write;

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
