//! The radios this server is told to run, and the file that remembers them.
//!
//! The file is the machine's: this module alone writes it, whole or not at all, and keeps the version
//! before. One it cannot read is left as it is and refuses every change, so a damaged file never costs the
//! operator the radios in it. A change names the revision it was made from, of one radio or of them all: two
//! operators at one radio are told, and neither overwrites the other unseen; at two radios they never meet.
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::jobs::Job;

/// The schema the file names; one of another is refused whole.
pub const SCHEMA: &str = "waveglass-radios/1";
/// More than a machine has USB ports for; a bound on what one file can start.
pub const RADIOS_MAX: usize = 32;
const NAME_MAX: usize = 64;
const ID_MAX: usize = 32;

/// One radio as it is configured, whether it is plugged in or not.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Radio {
    /// Its name in addresses: small letters, digits and dashes. It never changes.
    pub id: String,
    /// What people read, 1 to 64 characters.
    pub name: String,
    /// The driver record that says what it can do.
    pub driver: String,
    /// What tells its device from others, in SoapySDR's words (serial, ...).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub device: BTreeMap<String, String>,
    /// Whether it should run.
    #[serde(default)]
    pub enabled: bool,
    /// The tuning it starts with; what it leaves out is the driver's default.
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    pub start: Map<String, Value>,
    /// What it is for while nobody asks it for anything else; most radios have none (jobs.rs).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub job: Option<Job>,
    /// What the file says of a job this server cannot take. It costs the radio its job and nothing else.
    #[serde(skip)]
    pub lost: Option<Lost>,
    /// The file's revision in which this radio last changed; the registry's to set.
    #[serde(default)]
    pub revision: u64,
}

/// A job as the file has it, kept there word for word, and why it does not run.
#[derive(Clone, Debug, PartialEq)]
pub struct Lost {
    /// What the file says.
    pub raw: Value,
    /// Why it does not run.
    pub why: String,
}

/// The radios of a file. A job nobody here understands (a kind of a newer server, a protocol that has another name
/// now) is put aside: its radio runs without it, and so do all the others.
fn read(raw: &[u8]) -> Result<Radios, String> {
    let mut all: Value = serde_json::from_slice(raw).map_err(|e| e.to_string())?;
    let mut lost = Vec::new();
    for (i, r) in all["radios"].as_array_mut().into_iter().flatten().enumerate() {
        let Some(job) = r.get("job").filter(|j| !j.is_null()) else { continue };
        let holds = serde_json::from_value::<Job>(job.clone()).map_err(|e| format!("its job is not readable: {e}")).and_then(|j| j.check().map_err(|no| no.why));
        if let Err(why) = holds {
            lost.push((i, Lost { raw: r["job"].take(), why }));
        }
    }
    let mut radios: Radios = serde_json::from_value(all).map_err(|e| e.to_string())?;
    for (i, job) in lost {
        radios.radios[i].lost = Some(job);
    }
    radios.check().map(|()| radios)
}

/// What a change was made from.
#[derive(Clone, Copy, Debug)]
pub enum From<'a> {
    /// All the radios, as an import replaces them.
    All(u64),
    /// One radio, whatever happened to the others.
    One(&'a str, u64),
    /// Nothing that stood before: a radio added.
    Nothing,
}

/// The file, and what an export is.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Radios {
    /// Always [`SCHEMA`].
    pub schema: String,
    /// One more with each change; 0 before the first.
    pub revision: u64,
    /// In the order they were added. The first that is switched on is the server's default.
    pub radios: Vec<Radio>,
}

impl Default for Radios {
    fn default() -> Self {
        Self { schema: SCHEMA.into(), revision: 0, radios: Vec::new() }
    }
}

/// Why a change was not made; nothing of it was kept.
#[derive(Debug, PartialEq)]
pub enum Refused {
    /// Somebody changed the radios since: the revision in force.
    Stale(u64),
    /// The radios would not stand after it: which one, and why.
    Invalid(String),
    /// A job that is not taken: the field that is wrong, by its place in the job, and why.
    Field(String, String),
    /// No radio has this id.
    Unknown(String),
    /// The file cannot be read or written.
    Storage(String),
}

impl std::fmt::Display for Refused {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            Self::Stale(now) => write!(f, "this changed since: revision {now} is in force"),
            Self::Unknown(id) => write!(f, "no radio {id} is configured"),
            Self::Invalid(why) | Self::Field(_, why) | Self::Storage(why) => f.write_str(why),
        }
    }
}

/// Whether it may name a radio or a driver: 1 to 32 small letters, digits and dashes, no dash at either end.
pub(crate) fn is_id(id: &str) -> bool {
    let inside = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    !id.is_empty() && id.len() <= ID_MAX && id.chars().all(inside) && !id.starts_with('-') && !id.ends_with('-')
}

/// SoapySDR reads `key=value,key=value`: a comma or an equals sign in a value would name another device.
fn is_argument(text: &str) -> bool {
    !text.is_empty() && text.len() <= 128 && !text.chars().any(|c| c == ',' || c == '=' || c.is_control())
}

impl Radios {
    /// Whether these radios may stand, by themselves and beside one another.
    pub fn check(&self) -> Result<(), String> {
        if self.schema != SCHEMA {
            return Err(format!("the schema is {:?}, not {SCHEMA}", self.schema));
        }
        if self.radios.len() > RADIOS_MAX {
            return Err(format!("{} radios, more than {RADIOS_MAX}", self.radios.len()));
        }
        for (i, r) in self.radios.iter().enumerate() {
            if !is_id(&r.id) {
                return Err(format!("radio id {:?}: small letters, digits and dashes inside, {ID_MAX} at most", r.id));
            }
            if self.radios[..i].iter().any(|b| b.id == r.id) {
                return Err(format!("two radios are called {}", r.id));
            }
            if r.name.trim().is_empty() || r.name.chars().count() > NAME_MAX || r.name.chars().any(char::is_control) {
                return Err(format!("radio {}: a name of 1 to {NAME_MAX} characters", r.id));
            }
            if !is_id(&r.driver) {
                return Err(format!("radio {}: {:?} is no driver's name", r.id, r.driver));
            }
            if r.device.contains_key("driver") {
                return Err(format!("radio {}: the driver is named once, not in the device too", r.id));
            }
            if let Some((k, _)) = r.device.iter().find(|(k, v)| !is_argument(k) || !is_argument(v)) {
                return Err(format!("radio {}: device {k:?} has an empty part, a comma or an equals sign", r.id));
            }
            if let Some(Err(why)) = r.job.as_ref().map(Job::check) {
                return Err(format!("radio {}: {why}", r.id));
            }
        }
        Ok(())
    }

    /// The radio of this id, or [`Refused::Unknown`].
    pub fn find(&self, id: &str) -> Result<&Radio, Refused> {
        self.radios.iter().find(|r| r.id == id).ok_or_else(|| Refused::Unknown(id.into()))
    }
    /// The same, to be changed inside [`Registry::change`].
    pub fn find_mut(&mut self, id: &str) -> Result<&mut Radio, Refused> {
        self.radios.iter_mut().find(|r| r.id == id).ok_or_else(|| Refused::Unknown(id.into()))
    }
}

/// The radios in force and their file.
pub struct Registry {
    path: PathBuf,
    now: Mutex<Result<Radios, String>>,
}

impl Registry {
    /// No file is no radios yet; a file that does not hold is kept, and said by every change.
    pub fn open(path: impl Into<PathBuf>) -> Self {
        let path = path.into();
        let now = match fs::read(&path) {
            Ok(raw) => read(&raw).map_err(|e| format!("{} is damaged and was left as it is: {e}", path.display())),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(Radios::default()),
            Err(e) => Err(format!("{} cannot be read: {e}", path.display())),
        };
        Self { path, now: Mutex::new(now) }
    }

    fn lock(&self) -> MutexGuard<'_, Result<Radios, String>> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner) // a change is swapped in whole
    }

    /// A copy of the radios in force; [`Refused::Storage`] when the file was damaged at the start.
    pub fn radios(&self) -> Result<Radios, Refused> {
        self.lock().clone().map_err(Refused::Storage)
    }

    /// Makes one change to the radios as they were at `from`, and answers with what is in force after.
    /// It is on the disk before anybody sees it.
    pub fn change(&self, from: From, make: impl FnOnce(&mut Radios) -> Result<(), Refused>) -> Result<Radios, Refused> {
        let mut now = self.lock();
        let was = now.as_ref().map_err(|e| Refused::Storage(e.clone()))?;
        let (named, stands) = match from {
            From::All(at) => (at, was.revision),
            From::One(id, at) => (at, was.find(id)?.revision),
            From::Nothing => (0, 0),
        };
        if named != stands {
            return Err(Refused::Stale(stands));
        }
        let mut next = was.clone();
        make(&mut next)?;
        next.schema = SCHEMA.into();
        next.revision = was.revision + 1;
        for r in &mut next.radios {
            let old = was.find(&r.id).ok();
            r.start.remove("ppm"); // the tuning a radio has now says it, but it is the device's and kept by itself (crystals.rs)
            r.revision = old.map_or(next.revision, |o| o.revision);
            if old.is_some_and(|o| o != r) {
                r.revision = next.revision;
            }
        }
        next.check().map_err(Refused::Invalid)?;
        write(&self.path, &next).map_err(|e| Refused::Storage(format!("{} cannot be written: {e}", self.path.display())))?;
        *now = Ok(next.clone());
        Ok(next)
    }
}

/// `path` with `more` after its name.
fn beside(path: &Path, more: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(more);
    name.into()
}

fn write(path: &Path, radios: &Radios) -> std::io::Result<()> {
    let new = beside(path, ".new");
    let mut all = serde_json::to_value(radios)?;
    for (i, r) in radios.radios.iter().enumerate().filter(|(_, r)| r.job.is_none()) {
        if let Some(lost) = &r.lost {
            all["radios"][i]["job"] = lost.raw.clone(); // a newer server may understand it
        }
    }
    let mut text = serde_json::to_vec_pretty(&all)?;
    text.push(b'\n');
    let mut file = File::create(&new)?;
    file.write_all(&text)?;
    file.sync_all()?;
    if path.exists() {
        fs::copy(path, beside(path, ".before"))?;
    }
    fs::rename(&new, path)?;
    // the name is the folder's: without this a power cut may bring the old one back
    File::open(path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new(".")))?.sync_all()
}
