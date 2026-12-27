//! The guests of a radio: who else than its owner holds a key to it, what that key allows and until when.
//!
//! A guest's key is one of its own, made here by chance, never the radio's main key. The radio's side
//! (remote.rs) finds the guest whose key a caller proves, so a guest's link looks like the owner's and says
//! nothing of what it allows. The list is a file read anew at every question: a name taken out of it
//! is a key that opens nothing from that moment on, for who is connected too.
//!
//!   {"schema": "waveglass-guests/1", "guests": [{"name", "key", "tune", "until"}]}
//!
//! `until` is in seconds since 1970; null has no end. A list that cannot be read lets no guest in.
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

const SCHEMA: &str = "waveglass-guests/1";
/// Guests at most: every caller's proof is tried against each.
pub const MOST: usize = 64;
/// Bytes of chance in a key.
const CHANCE: usize = 24;

/// One entry of the list.
#[derive(Clone, PartialEq)]
pub struct Guest {
    /// What the owner calls them, and revokes them by.
    pub name: String,
    /// The key itself, not a digest: what a caller proves is an HMAC under it.
    pub key: String,
    /// It may tune; else it sees and hears.
    pub tune: bool,
    /// Seconds since 1970; None has no end.
    pub until: Option<u64>,
}
impl std::fmt::Debug for Guest {
    /// Without the key: what is printed ends in a log.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Guest").field("name", &self.name).field("tune", &self.tune).field("until", &self.until).finish_non_exhaustive()
    }
}
impl Guest {
    fn read(of: &Value) -> Option<Self> {
        let until = match &of["until"] {
            Value::Null => None,
            end => Some(end.as_u64()?),
        };
        Some(Self { name: of["name"].as_str()?.into(), key: of["key"].as_str().filter(|k| k.len() >= CHANCE)?.into(), tune: of["tune"].as_bool()?, until })
    }
    /// Its key opens at `now`.
    pub fn good(&self, now: u64) -> bool {
        self.until.is_none_or(|end| now < end)
    }
}

/// Seconds since 1970, as [`Guest::until`] counts them.
pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(u64::MAX, |d| d.as_secs()) // a clock before 1970: every end has passed
}

/// The list in its file; with no file named there are no guests.
#[derive(Clone, Debug, Default)]
pub struct Guests(Option<PathBuf>);

impl Guests {
    /// The list in `file`, which need not be there yet; an empty name is no list.
    pub fn new(file: &str) -> Self {
        Self((!file.is_empty()).then(|| file.into()))
    }

    /// Every guest, those whose time is over too.
    pub fn all(&self) -> Result<Vec<Guest>, String> {
        let Some(at) = &self.0 else { return Ok(Vec::new()) };
        let text = match fs::read_to_string(at) {
            Ok(text) => text,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(format!("the list of guests cannot be read: {e}")),
        };
        let said: Value = serde_json::from_str(&text).unwrap_or_default();
        let read = || -> Option<Vec<Guest>> { said["guests"].as_array().filter(|_| said["schema"] == SCHEMA)?.iter().map(Guest::read).collect() };
        read().ok_or_else(|| format!("the list of guests is not {SCHEMA}: nobody on it is let in"))
    }

    /// The first guest whose key is good now and that `proves` holds for. All are tried, so the time it takes does not
    /// say which one it was.
    pub fn who(&self, proves: impl Fn(&str) -> bool) -> Option<Guest> {
        let all = self.all().unwrap_or_else(|why| {
            crate::say!("remote: {why}");
            Vec::new()
        });
        let at = now();
        let mut found = None;
        for guest in all {
            if proves(&guest.key) & guest.good(at) && found.is_none() {
                found = Some(guest);
            }
        }
        found
    }

    /// The guest as the list has it now, by its key: None once it was taken out or its time is over.
    pub fn still(&self, key: &str) -> Option<Guest> {
        self.all().ok()?.into_iter().find(|g| g.key == key && g.good(now()))
    }

    /// A new guest and its key.
    pub fn add(&self, name: &str, tune: bool, until: Option<u64>) -> Result<Guest, String> {
        if !(1..=32).contains(&name.len()) || !name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') || name.starts_with('-') {
            return Err("a guest's name is 1 to 32 small letters, digits and hyphens".into());
        }
        let mut all = self.all()?;
        if all.iter().any(|g| g.name == name) {
            return Err(format!("{name} is a guest already: revoke that key first"));
        }
        if all.len() >= MOST {
            return Err(format!("{MOST} guests are the most: revoke one first"));
        }
        let mut chance = [0; CHANCE];
        File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut chance)).map_err(|e| e.to_string())?;
        let guest = Guest { name: name.into(), key: chance.iter().map(|b| format!("{b:02x}")).collect(), tune, until };
        all.push(guest.clone());
        self.write(&all).map(|()| guest)
    }

    /// Takes a guest out; an error when there is none of that name.
    pub fn revoke(&self, name: &str) -> Result<(), String> {
        let mut all = self.all()?;
        let before = all.len();
        all.retain(|g| g.name != name);
        if all.len() == before {
            return Err(format!("no guest is called {name}"));
        }
        self.write(&all)
    }

    /// Whole or not at all, and readable by its owner alone: it holds the keys.
    fn write(&self, all: &[Guest]) -> Result<(), String> {
        let at = self.0.as_ref().ok_or("WAVEGLASS_REMOTE_GUESTS names the file the guests are kept in")?;
        let list: Vec<_> = all.iter().map(|g| json!({ "name": g.name, "key": g.key, "tune": g.tune, "until": g.until })).collect();
        let next = at.with_extension("new");
        let put = || {
            match fs::remove_file(&next) { // one left by a program that was stopped may have another's rights
                Err(e) if e.kind() != ErrorKind::NotFound => return Err(e),
                _ => {}
            }
            let mut file = OpenOptions::new().write(true).create_new(true).mode(0o600).open(&next)?;
            writeln!(file, "{:#}", json!({ "schema": SCHEMA, "guests": list }))?;
            file.sync_all()?;
            fs::rename(&next, at)
        };
        put().map_err(|e| format!("the list of guests cannot be written: {e}"))
    }
}

/// `waveglass guest …`: what it prints. `page` and `radio` make the link.
pub fn command(args: &[&str], guests: &Guests, page: &str, radio: &str) -> Result<String, String> {
    match args {
        ["add", name, how @ ..] => {
            let (mut tune, mut until, mut rest) = (true, None, how);
            loop {
                rest = match rest {
                    [] => break,
                    ["--listen", more @ ..] => { tune = false; more }
                    ["--days", days, more @ ..] => {
                        let days = days.parse::<u64>().ok().filter(|d| (1..=3650).contains(d)).ok_or("--days is a number from 1 to 3650")?;
                        until = Some(now() + days * 86400);
                        more
                    }
                    [other, ..] => return Err(format!("{other} is not known: --listen or --days <n>")),
                };
            }
            if radio.is_empty() {
                return Err("WAVEGLASS_REMOTE_ID names the radio the link opens".into());
            }
            let guest = guests.add(name, tune, until)?;
            Ok(format!("{page}?remote={radio}#key={}", guest.key)) // after the #: a browser sends that part to no server
        }
        ["list"] => {
            let at = now();
            let rows: Vec<_> = guests.all()?.iter().map(|g| {
                let left = match g.until {
                    None => "until revoked".into(),
                    Some(_) if !g.good(at) => "over".into(),
                    Some(end) => format!("{} h left", (end - at).div_ceil(3600)),
                };
                format!("{}\t{}\t{left}", g.name, if g.tune { "tunes" } else { "listens" })
            }).collect();
            Ok(if rows.is_empty() { "no guests".into() } else { rows.join("\n") })
        }
        ["revoke", name] => guests.revoke(name).map(|()| format!("{name}'s key opens nothing any more")),
        _ => Err("guest add <name> [--listen] [--days <n>], guest list, or guest revoke <name>".into()),
    }
}
