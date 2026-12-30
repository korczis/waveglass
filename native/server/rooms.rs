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
//!
//! Anybody can open rooms and leave requests waiting, so all of it is bounded: for all together, for one room, and
//! for one caller where the gate knows who calls ([`Callers`]). A host and two guests wait in places that are the room's
//! own, whatever other rooms do; who has the link could take the host's
//! only by passing for the host, which the gate cannot tell and the other pages can: it signs nothing they believe.
use std::collections::hash_map::RandomState;
use std::collections::{HashMap, VecDeque};
use std::hash::BuildHasher;
use std::net::IpAddr;
use std::sync::{Condvar, Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::http::{refused, Asked, Said};

/// Rooms at once.
pub const ROOMS: usize = 32;
/// Items kept for a side.
pub const KEPT: usize = 32;
/// Items in one request.
pub const SAID: usize = 8;
/// Bytes of one item.
pub const ITEM: usize = 4096;
/// Requests of guests held at once by all rooms, beyond the places each room has of its own ([`HELD_GUEST`]).
pub const HELD: usize = 32;
/// So many guests of a room that is open wait in places of its own: nobody without its link can take them.
pub const HELD_GUEST: usize = 2;
/// Requests of guests held at once by one room: eight, with one to spare for a page that was just loaded again. Who has
/// one link takes no other link's place.
pub const HELD_ROOM: usize = 9;
/// The same of its host. They are counted apart, so a crowd of guests fills neither the room nor the gate against it.
pub const HELD_HOST: usize = 2;
/// All of it together leaves the radios theirs, and some connections for what does not wait.
const _: () = assert!(ROOMS * (HELD_HOST + HELD_GUEST) + HELD + crate::gate::HELD_MAX < crate::http::CONNECTIONS_MAX);
/// Rooms one caller has open at once. A link that is revoked leaves its room behind for a while, so two would refuse an
/// owner who makes a new link twice in a minute; four of eight callers are what fills the gate.
pub const ROOMS_CALLER: usize = 4;
/// Requests one caller has held at once: a room that is full, all of it behind one address.
pub const HELD_CALLER: usize = HELD_ROOM + HELD_HOST;
/// A room no guest has come to ends sooner after its host left: by this part of the time.
const ALONE: u32 = 3;

/// Whose requests are counted together: an address, of IPv6 its network (/64), for one house has many of those. It is
/// known by a digest under a key made at the start, is kept in memory only, and is told nobody.
pub struct Callers {
    from: From,
    key: RandomState,
}
enum From {
    Nobody,
    Peer,
    Header(String),
}
impl Callers {
    /// Who says where a request comes from: `""` nobody does, and there are no bounds for one caller; `"peer"` the
    /// connection itself, where no proxy stands before the gate; else the header in which the proxy says it. Only one that
    /// the proxy sets itself, whatever its client sent, is good for that.
    pub fn new(from: &str) -> Result<Self, String> {
        let from = match from {
            "" => From::Nobody,
            "peer" => From::Peer,
            h if h.len() <= 64 && h.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') => From::Header(h.to_ascii_lowercase()),
            _ => return Err("WAVEGLASS_GATE_CALLERS is peer, or the name of a header".into()),
        };
        Ok(Self { from, key: RandomState::new() })
    }
    /// The caller of a request, or None where nobody says it.
    pub fn of(&self, asked: &Asked) -> Option<u64> {
        let address = match &self.from {
            From::Nobody => return None,
            From::Peer => asked.there().ok()?.ip(),
            From::Header(name) => asked.last_header(name).rsplit(',').next()?.trim().parse().ok()?,
        };
        Some(self.key.hash_one(match address {
            IpAddr::V4(a) => (4, u64::from(a.to_bits())),
            IpAddr::V6(a) => a.to_ipv4_mapped().map_or_else(|| (6, (a.to_bits() >> 64) as u64), |a| (4, u64::from(a.to_bits()))),
        }))
    }
}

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
    /// Requests that wait, of its host and of its guests.
    held: [usize; 2],
    /// Whether a guest has ever come.
    joined: bool,
    /// Who opened it.
    by: Option<u64>,
}
impl Room {
    fn stands(&self, stays: Duration) -> bool {
        self.held[0] > 0 || self.seen.elapsed() < if self.joined { stays } else { stays / ALONE }
    }
}

#[derive(Default)]
struct All {
    open: HashMap<String, Room>,
    /// Requests of each caller that wait.
    callers: HashMap<u64, usize>,
}

impl All {
    /// Rooms that are over go. True when there were any: who waited in one is to be told.
    fn sweep(&mut self, stays: Duration) -> bool {
        let were = self.open.len();
        self.open.retain(|_, r| r.stands(stays));
        self.open.len() < were
    }
    /// Requests of guests that wait in the places all rooms share.
    fn shared(&self) -> usize {
        self.open.values().map(|r| r.held[1].saturating_sub(HELD_GUEST)).sum()
    }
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
    /// side said after the item it names. `caller` is who asks, where that is known.
    pub fn exchange(&self, id: &str, side: usize, body: &str, caller: Option<u64>) -> Said {
        let ask: Value = serde_json::from_str(body).unwrap_or_default();
        let Some(say) = ask["say"].as_array().filter(|s| s.len() <= SAID) else {
            return refused(400, "say is a list of a few texts");
        };
        let Some(say) = say.iter().map(|i| i.as_str().filter(|i| i.len() <= ITEM).map(String::from)).collect::<Option<Vec<_>>>() else {
            return refused(400, "an item is a text, and not a long one");
        };
        let mut all = self.all.lock().unwrap_or_else(PoisonError::into_inner);
        let stays = self.stays;
        if all.sweep(stays) {
            self.turn.notify_all();
        }
        if !all.open.contains_key(id) {
            if side == 1 {
                return refused(404, "nobody shares a device here now");
            }
            if all.open.len() >= ROOMS {
                return refused(429, "too many rooms are open at once");
            }
            if caller.is_some() && all.open.values().filter(|r| r.by == caller).count() >= ROOMS_CALLER {
                return refused(429, "too many rooms are open from one place");
            }
            all.open.insert(id.into(), Room { sides: Default::default(), seen: Instant::now(), held: [0; 2], joined: false, by: caller });
        }
        let end = Instant::now() + if ask["hold"] == true { self.hold } else { Duration::ZERO };
        let spoke = !say.is_empty();
        let mut from = ask["after"].as_u64();
        if let Some(room) = all.open.get_mut(id) {
            room.joined |= side == 1;
            for item in say {
                room.sides[side].say(item);
            }
        }
        if spoke {
            self.turn.notify_all();
        }
        loop {
            let (shared, mine) = (all.shared(), caller.and_then(|c| all.callers.get(&c)).copied().unwrap_or(0));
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
            if room.held[side] >= [HELD_HOST, HELD_ROOM][side] || (side == 1 && room.held[1] >= HELD_GUEST && shared >= HELD) || mine >= HELD_CALLER {
                return refused(429, "too many requests at once");
            }
            room.held[side] += 1;
            if let Some(c) = caller {
                *all.callers.entry(c).or_default() += 1;
            }
            all = self.turn.wait_timeout(all, left).unwrap_or_else(PoisonError::into_inner).0;
            if let Some(c) = caller {
                all.callers.entry(c).and_modify(|n| *n -= 1);
                all.callers.retain(|_, n| *n > 0);
            }
            if let Some(room) = all.open.get_mut(id) {
                room.held[side] = room.held[side].saturating_sub(1); // it may be a newer room of that name
                if side == 0 {
                    room.seen = Instant::now();
                }
            }
            if all.sweep(stays) {
                self.turn.notify_all();
            }
        }
    }
}
