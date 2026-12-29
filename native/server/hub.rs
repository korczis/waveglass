//! One stream of a radio for any number of readers.
//!
//! The source runs while somebody reads: the first reader starts it and it ends after the last, so a radio
//! nobody listens to is let go. A reader never holds up the source or another reader. One that is slow loses
//! its oldest items and is told how many; one that takes nothing for whole queues at a time is let go.
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

/// What goes out: made once, shared by every reader.
pub type Item = Arc<[u8]>;

/// How much one hub carries.
#[derive(Clone, Copy, Debug)]
pub struct Bounds {
    /// Readers at once; one more is refused.
    pub readers: usize,
    /// Items that wait for one reader.
    pub queue: usize,
    /// Items a reader may lose without taking one before it is let go.
    pub patience: u64,
}

/// What a reader finds.
#[derive(Debug, PartialEq)]
pub enum Next {
    /// The next item, after `missed` that were lost before it, `skipped` bytes together.
    Item {
        /// What the source put.
        item: Item,
        /// Items lost since the last one this reader took.
        missed: u64,
        /// Their bytes.
        skipped: u64,
    },
    /// Nothing came in time.
    Quiet,
    /// The source ended, or the reader was too slow.
    Over,
}

#[derive(Default)]
struct Queue {
    items: VecDeque<Item>,
    missed: u64,
    skipped: u64,
    over: bool,
}
#[derive(Default)]
struct Seat {
    queue: Mutex<Queue>,
    came: Condvar,
    /// It takes only what is received anyway, and is no reason to leave the radio as it is.
    passing: bool,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner) // no holder leaves a queue half changed
}

impl Seat {
    /// Whether the reader stays.
    fn put(&self, item: &Item, bounds: &Bounds) -> bool {
        let mut q = lock(&self.queue);
        if q.items.len() >= bounds.queue {
            let lost = q.items.pop_front();
            q.missed += 1;
            q.skipped += lost.map_or(0, |i| i.len() as u64);
        }
        q.items.push_back(item.clone());
        q.over |= q.missed > bounds.patience;
        self.came.notify_one();
        !q.over
    }
    fn end(&self) {
        lock(&self.queue).over = true;
        self.came.notify_one();
    }
}

struct Room {
    seats: Vec<Arc<Seat>>,
    /// The source at work, told from the ones before it.
    running: Option<Arc<AtomicBool>>,
}
type Source = dyn Fn(&Feed) + Send + Sync;
struct Shared {
    room: Mutex<Room>,
    bounds: Bounds,
    source: Box<Source>,
}

/// One kind of stream of one radio.
#[derive(Clone)]
pub struct Hub(Arc<Shared>);

/// The source's side of a hub.
pub struct Feed {
    hub: Arc<Shared>,
    me: Arc<AtomicBool>,
}

impl Hub {
    /// `source` puts items into the feed until `put` or `wanted` says that nobody reads.
    pub fn new(bounds: Bounds, source: impl Fn(&Feed) + Send + Sync + 'static) -> Self {
        Self(Arc::new(Shared { room: Mutex::new(Room { seats: Vec::new(), running: None }), bounds, source: Box::new(source) }))
    }

    /// A reader from now on; None when the hub is full.
    pub fn join(&self) -> Option<Reader> {
        self.seat(false)
    }
    /// The same for one that takes only what is received anyway: it keeps no job waiting.
    pub fn join_passing(&self) -> Option<Reader> {
        self.seat(true)
    }
    fn seat(&self, passing: bool) -> Option<Reader> {
        let mut room = lock(&self.0.room);
        if room.seats.len() >= self.0.bounds.readers {
            return None;
        }
        let seat = Arc::new(Seat { passing, ..Seat::default() });
        room.seats.push(seat.clone());
        if room.running.is_none() {
            let me = Arc::new(AtomicBool::new(true));
            room.running = Some(me.clone());
            let feed = Feed { hub: self.0.clone(), me };
            std::thread::spawn(move || (feed.hub.source)(&feed));
        }
        Some(Reader { hub: self.0.clone(), seat })
    }

    /// How many read now.
    pub fn readers(&self) -> usize {
        lock(&self.0.room).seats.len()
    }
    /// Those of them who use the radio, and do not only take what it receives.
    pub fn holders(&self) -> usize {
        lock(&self.0.room).seats.iter().filter(|s| !s.passing).count()
    }
}

impl Feed {
    /// Whether anybody reads. After a no this source is over: a later reader starts another.
    pub fn wanted(&self) -> bool {
        self.stays(&mut lock(&self.hub.room))
    }
    fn stays(&self, room: &mut Room) -> bool {
        if room.seats.is_empty() && self.me.swap(false, Ordering::SeqCst) {
            room.running = None;
        }
        self.me.load(Ordering::SeqCst)
    }

    /// Gives an item to every reader, and answers as `wanted`.
    pub fn put(&self, item: impl Into<Item>) -> bool {
        let item = item.into();
        let mut room = lock(&self.hub.room);
        if !self.me.load(Ordering::SeqCst) {
            return false; // the readers here now are another source's
        }
        room.seats.retain(|s| s.put(&item, &self.hub.bounds));
        self.stays(&mut room)
    }
}

/// A source that ended, by itself or by a panic, ends its readers: they ask again and start another.
impl Drop for Feed {
    fn drop(&mut self) {
        let mut room = lock(&self.hub.room);
        if self.me.swap(false, Ordering::SeqCst) {
            room.running = None;
            room.seats.drain(..).for_each(|s| s.end());
        }
    }
}

/// A seat in a hub, left when it is dropped. The source ends after the last one.
///
/// ```
/// use std::time::Duration;
/// use waveglass::hub::{Bounds, Hub, Next};
///
/// let hub = Hub::new(Bounds { readers: 1, queue: 4, patience: 8 }, |feed| { feed.put(*b"look"); });
/// let reader = hub.join().expect("the only place"); // the source starts, and one more would be refused
///
/// let soon = Duration::from_secs(5);
/// assert!(matches!(reader.next(soon), Next::Item { item, missed: 0, .. } if &item[..] == b"look"));
/// assert_eq!(reader.next(soon), Next::Over); // it put one item and ended
/// ```
pub struct Reader {
    hub: Arc<Shared>,
    seat: Arc<Seat>,
}

impl Reader {
    /// The next item, waiting for it at most `wait`.
    pub fn next(&self, wait: Duration) -> Next {
        let until = Instant::now() + wait;
        let mut q = lock(&self.seat.queue);
        loop {
            if let Some(item) = q.items.pop_front() {
                return Next::Item { item, missed: std::mem::take(&mut q.missed), skipped: std::mem::take(&mut q.skipped) };
            }
            if q.over {
                return Next::Over;
            }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Next::Quiet;
            }
            q = self.seat.came.wait_timeout(q, left).unwrap_or_else(PoisonError::into_inner).0;
        }
    }
}

impl Drop for Reader {
    fn drop(&mut self) {
        lock(&self.hub.room).seats.retain(|s| !Arc::ptr_eq(s, &self.seat));
    }
}
