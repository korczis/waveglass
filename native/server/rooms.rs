//! Where two pages meet that cannot reach each other: a room at the gate, for devices that stand at one of
//! them (src/gear/room.js). What they say is sealed with a key the gate never sees; it keeps the last
//! few items of each side in memory, for a minute and a half after the host was last here.
//!
//!   POST /rooms/<32 hex digits>/host | guest
//!     {"after": <the last item heard, or null for from now on>, "say": [<text>, …], "hold": <wait for one>}
//!     -> {"at": <the newest item's number>, "heard": [<text>, …]}
//!
//! The name of a room is a digest of its key, so who knows neither finds none. The host opens it by asking; a
//! guest finds it or is told that nobody is there. A room full of unheard items loses its oldest: what
//! passes is live.
use std::collections::{HashMap, VecDeque};
use std::sync::{Condvar, Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::http::{refused, Said};

/// Rooms at once.
pub const ROOMS: usize = 32;
/// Items kept for a side.
pub const KEPT: usize = 32;
/// Items in one request.
pub const SAID: usize = 8;
/// Bytes of one item.
pub const ITEM: usize = 4096;
/// Requests held at once by all rooms, so they leave the radios theirs.
pub const HELD: usize = 64;
/// Requests held at once by one room: its host and eight guests, with one to spare for a page that was just loaded
/// again. Who has one link takes no other link's place.
pub const HELD_ROOM: usize = 10;

#[derive(Default)]
struct Side {
    items: VecDeque<String>,
    /// The number of its newest item.
    last: u64,
}
impl Side {
    fn say(&mut self, item: String) {
        self.items.push_back(item);
        self.last += 1;
        if self.items.len() > KEPT {
            self.items.pop_front();
        }
    }
    /// What came after item `n`, of what is still kept. A number from an older room of that name starts anew.
    fn after(&self, n: u64) -> Vec<&String> {
        let new = if n > self.last { self.last } else { self.last - n };
        self.items.iter().skip(self.items.len().saturating_sub(new as usize)).collect()
    }
}

struct Room {
    /// What the host said, and the guests.
    sides: [Side; 2],
    /// When the host was last here.
    seen: Instant,
    held: usize,
}

#[derive(Default)]
struct All {
    open: HashMap<String, Room>,
    held: usize,
}

/// All rooms of a gate, in memory only.
pub struct Rooms {
    all: Mutex<All>,
    turn: Condvar,
    hold: Duration,
    stays: Duration,
}

/// The room and the side (0 host, 1 guest) a path names.
pub fn names(path: &str) -> Option<(&str, usize)> {
    let (id, side) = path.strip_prefix("/rooms/")?.split_once('/')?;
    let good = id.len() == 32 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
    let side = match side { "host" => 0, "guest" => 1, _ => return None };
    good.then_some((id, side))
}

impl Rooms {
    /// `hold` is how long a question waits for an item; `stays` how long a room outlives its host.
    pub fn new(hold: Duration, stays: Duration) -> Self {
        Self { all: Mutex::default(), turn: Condvar::new(), hold, stays }
    }

    /// One request of one side of the room `id` (0 host, 1 guest): what it says is kept, and it hears what the other
    /// side said after the item it names.
    pub fn exchange(&self, id: &str, side: usize, body: &str) -> Said {
        let ask: Value = serde_json::from_str(body).unwrap_or_default();
        let Some(say) = ask["say"].as_array().filter(|s| s.len() <= SAID) else {
            return refused(400, "say is a list of a few texts");
        };
        let Some(say) = say.iter().map(|i| i.as_str().filter(|i| i.len() <= ITEM).map(String::from)).collect::<Option<Vec<_>>>() else {
            return refused(400, "an item is a text, and not a long one");
        };
        let mut all = self.all.lock().unwrap_or_else(PoisonError::into_inner);
        let stays = self.stays;
        all.open.retain(|_, r| r.seen.elapsed() < stays);
        if !all.open.contains_key(id) {
            if side == 1 {
                return refused(404, "nobody shares a device here now");
            }
            if all.open.len() >= ROOMS {
                return refused(429, "too many rooms are open at once");
            }
            all.open.insert(id.into(), Room { sides: Default::default(), seen: Instant::now(), held: 0 });
        }
        let end = Instant::now() + if ask["hold"] == true { self.hold } else { Duration::ZERO };
        let spoke = !say.is_empty();
        let mut from = ask["after"].as_u64();
        if let Some(room) = all.open.get_mut(id) {
            for item in say {
                room.sides[side].say(item);
            }
        }
        if spoke {
            self.turn.notify_all();
        }
        loop {
            let held = all.held;
            let Some(room) = all.open.get_mut(id) else { return refused(404, "nobody shares a device here now") };
            if side == 0 {
                room.seen = Instant::now();
            }
            let other = &room.sides[1 - side];
            let after = *from.get_or_insert(other.last);
            let left = end.saturating_duration_since(Instant::now());
            // a number past the newest is from an older room of that name
            if other.last != after || left.is_zero() {
                return (200, Some(json!({ "at": other.last, "heard": other.after(after) }).to_string()));
            }
            if room.held >= HELD_ROOM || held >= HELD {
                return refused(429, "too many requests at once");
            }
            room.held += 1;
            all.held += 1;
            all = self.turn.wait_timeout(all, left).unwrap_or_else(PoisonError::into_inner).0;
            all.held -= 1;
            if let Some(room) = all.open.get_mut(id) {
                room.held = room.held.saturating_sub(1); // it may be a newer room of that name
            }
            all.open.retain(|_, r| r.seen.elapsed() < stays);
        }
    }
}
