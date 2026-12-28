//! Work beside the radio: a thread that takes what it is offered from a short queue. The radio
//! never waits for it: what finds the queue full is lost to it, and counted. It ends when nothing
//! has come for a while, and what is offered next starts it again.
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
use std::sync::mpsc::{sync_channel, SyncSender, TrySendError};
use std::sync::Arc;
use std::time::Duration;

/// What a thread does with each item.
pub type Work<T> = Box<dyn FnMut(T) + Send>;

/// The producer's end of the queue, with the thread behind it. Dropping it closes the queue: the thread
/// finishes what still waits there and ends by itself; nothing waits for that.
///
/// ```
/// use std::{sync::mpsc::channel, time::Duration};
/// use waveglass_dsp::aside::Aside;
///
/// let (told, heard) = channel();
/// let mut beside = Aside::new(4, Duration::from_secs(1), move || {
///     let told = told.clone();
///     Box::new(move |n: u32| told.send(n * 2).unwrap())
/// });
/// assert!(beside.offer(21));
/// assert_eq!(heard.recv(), Ok(42));
/// assert_eq!(beside.lost(), 0);
/// ```
pub struct Aside<T> {
    room: usize,
    idle: Duration,
    make: Box<dyn FnMut() -> Work<T> + Send>,
    /// The thread there is, and how many items wait for it.
    to: Option<(SyncSender<T>, Arc<AtomicUsize>)>,
    lost: u64,
}

impl<T: Send + 'static> Aside<T> {
    /// `make` gives the work of one thread: what the work keeps ends with it.
    pub fn new(room: usize, idle: Duration, make: impl FnMut() -> Work<T> + Send + 'static) -> Self {
        Self { room, idle, make: Box::new(make), to: None, lost: 0 }
    }
    fn start(&mut self) -> (SyncSender<T>, Arc<AtomicUsize>) {
        let (to, from) = sync_channel(self.room);
        let (mut work, idle) = ((self.make)(), self.idle);
        let waiting = Arc::new(AtomicUsize::new(0)); // of this thread alone: what waits for one that ended is gone
        let left = waiting.clone();
        std::thread::spawn(move || while let Ok(item) = from.recv_timeout(idle) { left.fetch_sub(1, SeqCst); work(item) });
        (to, waiting)
    }
    /// Whether there was room for `item` (proofs/Waveglass/Aside.lean).
    pub fn offer(&mut self, item: T) -> bool {
        self.offer_within(self.room, item)
    }
    /// The same where fewer than `most` may wait: for items that are long or short by turns.
    pub fn offer_within(&mut self, most: usize, item: T) -> bool {
        let mut to = self.to.take().unwrap_or_else(|| self.start());
        let mut sent = put(&to, most, item);
        // it ended since the last one; what still waited for one that broke is lost too
        if let Err(TrySendError::Disconnected(item)) = sent {
            self.lost += to.1.load(SeqCst) as u64;
            to = self.start();
            sent = put(&to, most, item);
        }
        self.to = Some(to);
        self.lost += u64::from(sent.is_err());
        sent.is_ok()
    }
    /// How many items found the queue full since `new`, over every thread it has started.
    pub fn lost(&self) -> u64 {
        self.lost
    }
}
/// One more item for the thread. It is counted before it is sent, so the thread never takes off what is not there.
fn put<T>((to, waiting): &(SyncSender<T>, Arc<AtomicUsize>), most: usize, item: T) -> Result<(), TrySendError<T>> {
    if Arc::strong_count(waiting) == 1 {
        return Err(TrySendError::Disconnected(item)); // the thread held the other one: it is gone, and nothing takes from the count
    }
    let sent = if waiting.fetch_add(1, SeqCst) < most { to.try_send(item) } else { Err(TrySendError::Full(item)) };
    if sent.is_err() {
        waiting.fetch_sub(1, SeqCst);
    }
    sent
}
