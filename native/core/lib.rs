//! What a scanner decides, apart from every radio and every screen: a [`plan::Plan`] says where to
//! look next, [`ledger::Ledger`] what has been seen and what has not, [`signals::Signals`] who was there;
//! [`watch::Watch`] fills both from what a radio sees. Frequencies are whole hertz,
//! times whole milliseconds the caller gives.
#![deny(missing_docs)]

pub mod follow;
pub mod ledger;
pub mod plan;
pub mod signals;
pub mod sweep;
pub mod watch;
