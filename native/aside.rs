//! Work beside the radio: a thread that takes what it is offered from a short queue. The radio
//! never waits for it: what finds the queue full is lost to it, and counted. It ends when nothing
//! has come for a while, and what is offered next starts it again.
use std::sync::mpsc::{sync_channel, SyncSender, TrySendError};
use std::time::Duration;

/// What a thread does with each item.
pub type Work<T> = Box<dyn FnMut(T) + Send>;

pub struct Aside<T> {
    room: usize,
    idle: Duration,
    make: Box<dyn FnMut() -> Work<T> + Send>,
    to: Option<SyncSender<T>>,
    lost: u64,
}

impl<T: Send + 'static> Aside<T> {
    /// `make` gives the work of one thread: what the work keeps ends with it.
    pub fn new(room: usize, idle: Duration, make: impl FnMut() -> Work<T> + Send + 'static) -> Self {
        Self { room, idle, make: Box::new(make), to: None, lost: 0 }
    }
    fn start(&mut self) -> SyncSender<T> {
        let (to, from) = sync_channel(self.room);
        let (mut work, idle) = ((self.make)(), self.idle);
        std::thread::spawn(move || while let Ok(item) = from.recv_timeout(idle) { work(item) });
        to
    }
    /// Whether there was room for `item` (proofs/Waveglass/Aside.lean).
    pub fn offer(&mut self, item: T) -> bool {
        let to = self.to.take().unwrap_or_else(|| self.start());
        let (to, sent) = match to.try_send(item) {
            // it ended since the last one
            Err(TrySendError::Disconnected(item)) => { let to = self.start(); let sent = to.try_send(item); (to, sent) }
            sent => (to, sent),
        };
        self.to = Some(to);
        self.lost += u64::from(sent.is_err());
        sent.is_ok()
    }
    pub fn lost(&self) -> u64 {
        self.lost
    }
}
