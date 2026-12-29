//! One source, many readers: each has a short queue of its own, and one that is slow loses its oldest
//! items, never anybody else's. A seat can stand in two fans, and hears both.
use std::collections::VecDeque;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

/// What goes out: made once, shared by every reader.
pub type Item = Arc<[u8]>;

/// What a panic elsewhere left behind is still a list or a number.
pub(crate) fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Puts `item` last, and takes the oldest away while more than `room` wait (proofs/Waveglass/Fan.lean).
pub fn push<T>(queue: &mut VecDeque<T>, room: usize, item: T) {
    queue.push_back(item);
    while queue.len() > room.max(1) {
        queue.pop_front();
    }
}

struct Seat {
    queue: Mutex<VecDeque<Item>>,
    came: Condvar,
    room: usize,
}
#[derive(Default)]
struct Seats(Mutex<Vec<Arc<Seat>>>);

/// The source's side. A clone is the same fan.
///
/// ```
/// use std::time::Duration;
/// use waveglass_radio::fan::Fan;
///
/// let fan = Fan::default();
/// let slow = fan.join(2);
/// for n in 1..=3u8 {
///     fan.put(vec![n]);
/// }
/// assert_eq!(slow.next(Duration::ZERO).as_deref(), Some(&[2][..])); // there was room for two: the first is lost
/// ```
#[derive(Clone, Default)]
pub struct Fan(Arc<Seats>);

/// A reader; it leaves its fans when it is dropped.
pub struct Reader {
    seat: Arc<Seat>,
    fans: Vec<Fan>,
}

impl Fan {
    /// A reader from now on, which keeps `room` items at most.
    pub fn join(&self, room: usize) -> Reader {
        let seat = Arc::new(Seat { queue: Mutex::default(), came: Condvar::new(), room });
        Reader { seat, fans: Vec::new() }.and(self)
    }
    /// How many read it now. One that also reads another fan counts in both.
    pub fn readers(&self) -> usize {
        lock(&self.0 .0).len()
    }
    /// Gives `item` to everybody who reads now, and waits for nobody; with no reader it is gone.
    pub fn put(&self, item: impl Into<Item>) {
        let item = item.into();
        for seat in lock(&self.0 .0).iter() {
            push(&mut lock(&seat.queue), seat.room, item.clone());
            seat.came.notify_one();
        }
    }
}

impl Reader {
    /// The same reader in another fan too.
    pub fn and(mut self, fan: &Fan) -> Self {
        lock(&fan.0 .0).push(self.seat.clone());
        self.fans.push(fan.clone());
        self
    }
    /// The oldest item, or None when none came for `wait`.
    pub fn next(&self, wait: Duration) -> Option<Item> {
        let queue = lock(&self.seat.queue);
        let (mut queue, _) = self.seat.came.wait_timeout_while(queue, wait, |q| q.is_empty()).unwrap_or_else(PoisonError::into_inner);
        queue.pop_front()
    }
}
impl Drop for Reader {
    fn drop(&mut self) {
        for fan in &self.fans {
            lock(&fan.0 .0).retain(|s| !Arc::ptr_eq(s, &self.seat));
        }
    }
}
