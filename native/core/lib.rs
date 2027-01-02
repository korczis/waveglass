//! What a scanner decides, apart from every radio and every screen: a [`plan::Plan`] says where to
//! look next, [`ledger::Ledger`] what has been seen and what has not, [`signals::Signals`] who was there;
//! [`watch::Watch`] fills both from what a radio sees. Frequencies are whole hertz,
//! times whole milliseconds the caller gives.
//! [`block::Block`] says which samples are which, for all that keeps state between them;
//! [`ring::Ring`] keeps the last of them, [`pace::Pace`] tells a source that gives old ones again,
//! [`sound::Numbers`] tells which samples of a sound they are, to whoever holds only some of them,
//! and [`settle::Settle`] which of them came before the radio was at its new frequency.
#![deny(missing_docs)]

pub mod block;
pub mod even_row;
pub mod follow;
pub mod interference;
pub mod ledger;
pub mod pace;
pub mod plan;
pub mod ring;
pub mod settle;
pub mod signals;
pub mod sound;
pub mod sweep;
pub mod watch;
