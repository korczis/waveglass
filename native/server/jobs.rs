//! What a radio is for, when it is for something: its job (ADR 0028).
//!
//! A job is data in the radio's record: `{ "kind": "watch", "tuning": { "freq": 433920000 } }`. The kinds are a
//! registry ([`KINDS`]), each a record and its code in a file of its own (jobs/watch.rs, jobs/decode.rs, jobs/scan.rs), so a new one is a new
//! file and a line there, and no branch anywhere else. The server runs the job with no page open (runner.rs).
//!
//! A job never puts a voltage on an antenna and never transmits, whatever it says: it names only what its kind
//! takes, and [`guard`] looks at its switches when it is saved and again before each time it tunes.
//!
//! What happens to a job is [`At::after`], proven in proofs/Waveglass/Jobs.lean.
//!
//! ```
//! use waveglass::jobs::Job;
//! let job: Job = serde_json::from_str(r#"{ "kind": "watch", "tuning": { "freq": 433920000 } }"#).unwrap();
//! assert_eq!(job.check(), Ok(()));
//! assert_eq!(serde_json::to_string(&job).unwrap(), r#"{"kind":"watch","tuning":{"freq":433920000}}"#);
//! ```
pub mod decode;
pub mod scan;
pub mod watch;

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use crate::drivers::powering;

/// The kinds of job there are.
pub static KINDS: &[&Kind] = &[&watch::KIND, &decode::KIND, &scan::KIND];

/// A kind of job: what it takes, and what it keeps of what its radio receives.
pub struct Kind {
    /// Its name in the record of a radio.
    pub id: &'static str,
    /// What it does, as a caller reads it.
    pub about: &'static str,
    /// What its tuning may name. A name that is not here is refused, and with it anything that transmits.
    pub tuning: &'static [&'static str],
    /// Its own fields, beside `kind`, `tuning` and `on`.
    pub fields: &'static [&'static str],
    /// What else has to hold before it is saved.
    pub check: fn(&Job) -> Result<(), String>,
    /// What keeps its results while it is this job; another one begins with nothing.
    pub keeper: fn(&Job) -> Box<dyn Keep>,
}

/// The results of one job, in memory: a restart of the server forgets them.
pub trait Keep: Send {
    /// The newest frame of its band.
    fn take(&mut self, frame: Frame);
    /// `last` in the API: a small one for a card, at `now` in seconds since 1970. None before the first frame.
    fn last(&self, now: f64) -> Option<Value>;
    /// Its answer to a question of native/survey (what was looked at, what was found, what is new, why) at `now`; None
    /// for a kind that remembers no spectrum.
    fn ask(&self, _question: &str, _asked: &Map<String, Value>, _now: f64) -> Option<Result<Value, String>> {
        None
    }
    /// Where it wants the middle of its band next, in Hz: asked before the radio is tuned, and with each frame of the
    /// band while nobody listens. None for a kind that stands where its tuning says.
    fn centre(&mut self) -> Option<u64> {
        None
    }
    /// All it keeps, the newest `most` of it; None for a kind that keeps only the last.
    fn all(&self, _now: f64, _most: usize) -> Option<Value> {
        None
    }
}

/// A radio's job as it is configured.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Job {
    /// The name of its kind.
    pub kind: String,
    /// What the radio is tuned to when the job starts, in the words of POST /api/tune.
    pub tuning: Map<String, Value>,
    /// `false`: it was stopped, and stays so over a restart. Left out, it runs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on: Option<bool>,
    /// Whatever else it says: its kind's own fields, or what `check` refuses by name.
    #[serde(flatten)]
    pub more: Map<String, Value>,
}

/// Those names that are not among `known`: the first few, and never a whole page of somebody's text.
fn strange(given: &Map<String, Value>, known: &[&str]) -> Option<String> {
    let names: Vec<String> = given.keys().filter(|k| !known.contains(&k.as_str())).take(8).map(|k| k.chars().take(32).collect()).collect();
    (!names.is_empty()).then(|| names.join(", "))
}

impl Job {
    /// Its kind, or why this server knows none of that name.
    pub fn kind(&self) -> Result<&'static Kind, String> {
        // the word that was sent is not said again: it may be anything
        KINDS.iter().find(|k| k.id == self.kind).copied()
            .ok_or_else(|| format!("there is no such kind of job; there is {}", KINDS.iter().map(|k| k.id).collect::<Vec<_>>().join(", ")))
    }

    /// Whether it should run while its radio is switched on.
    pub fn wanted(&self) -> bool {
        self.on != Some(false)
    }

    /// Whether another one is this job, running or not.
    pub fn same(&self, other: &Self) -> bool {
        (&self.kind, &self.tuning, &self.more) == (&other.kind, &other.tuning, &other.more)
    }

    /// Whether it may stand by itself; what its radio says to it is [`guard`]'s.
    pub fn check(&self) -> Result<(), String> {
        let kind = self.kind()?;
        if let Some(names) = strange(&self.more, kind.fields) {
            return Err(format!("a job of the kind {} has no {names}", kind.id));
        }
        if let Some(names) = strange(&self.tuning, kind.tuning) {
            return Err(format!("the tuning of a job of the kind {} takes no {names}", kind.id));
        }
        (kind.check)(self)
    }
}

fn whole(v: &Value) -> bool {
    v.as_u64().is_some_and(|n| n > 0)
}
/// Whether its tuning names a band: it has a centre, and every value is of its kind. Whether the radio reaches it,
/// the radio says.
fn band(job: &Job) -> Result<(), String> {
    if !job.tuning.get("freq").is_some_and(whole) {
        return Err(format!("a job of the kind {} needs tuning.freq, the middle of its band in whole Hz", job.kind));
    }
    values(job)
}
/// Whether every value of its tuning is of its kind.
fn values(job: &Job) -> Result<(), String> {
    let each = |v: &Value, holds: fn(&Value) -> bool| v.as_object().is_some_and(|o| o.values().all(holds));
    for (name, value) in &job.tuning {
        let (holds, wrong) = match name.as_str() {
            "gains" => (each(value, Value::is_number), format!("tuning.{name} takes numbers in dB by the gain's name")),
            "switches" => (each(value, Value::is_boolean), format!("tuning.{name} takes true or false by the switch's name")),
            _ => (whole(value), format!("tuning.{name} takes a whole number")),
        };
        if !holds {
            return Err(wrong);
        }
    }
    Ok(())
}

/// The switch that `update` turns on and that puts a voltage on the antenna, by its label: judged as for a radio that
/// runs, by what this record says. A switch that the record does not have is refused. A record names only the switches
/// that power the antenna, so one it says nothing of does not; an older program's status leaves the word out for all.
pub fn powers(record: &Value, update: &Value) -> Result<Option<String>, String> {
    let mut switches = record["switches"].as_array().cloned().unwrap_or_default();
    for s in switches.iter_mut().filter_map(Value::as_object_mut) {
        s.entry("powers_antenna").or_insert(json!(false));
    }
    let said = json!({ "driver": { "id": record["id"] }, "limits": { "switches": switches } });
    let on = powering(&said, update)?;
    Ok(on.first().map(|s| s["label"].as_str().unwrap_or("this switch").to_owned()))
}

/// Whether this job may tune a radio of this driver's record.
pub fn guard(job: &Job, record: &Value) -> Result<(), String> {
    job.check()?;
    match powers(record, &Value::Object(job.tuning.clone()))? {
        Some(label) => Err(format!("{label}: no job switches this on, it can damage what is connected")),
        None => Ok(()),
    }
}

/// Whether a radio that somebody took over goes back to its job: they tuned it `tuned` ago, nobody has read it for
/// `quiet` (None: somebody reads it now), and they may be away for `gone` and have it for `hold`.
pub fn returns(tuned: Duration, quiet: Option<Duration>, gone: Duration, hold: Duration) -> bool {
    tuned >= hold || quiet.is_some_and(|q| q.min(tuned) >= gone)
}

/// What a job reads of a frame.
#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Frame {
    /// When it was received, in seconds since 1970.
    pub t: f64,
    /// The middle of its band, Hz.
    pub freq: f64,
    /// How wide the band is, Hz.
    pub rate: f64,
    /// The number of the tuning it was received with.
    pub configuration: Option<u64>,
    /// The level of the noise, dBFS.
    pub floor: Option<f64>,
    /// What stands above the noise.
    pub peaks: Vec<Peak>,
    /// It only draws: its peaks were left out, which is not the same as having none.
    pub between: bool,
    /// The levels over the band, in dBFS.
    pub db: Vec<f64>,
    /// What the devices of the band said, where some protocol sends in it.
    pub devices: Option<decode::Table>,
    /// Why there is no spectrum.
    pub error: Option<String>,
}
/// A signal in a frame.
#[derive(Debug, Deserialize)]
pub struct Peak {
    /// Where it stands, Hz.
    pub hz: f64,
    /// Its level, dBFS.
    pub db: f64,
    /// How far it stands above the noise around it, dB; a radio of an older version does not say it.
    pub above: Option<f64>,
    /// What its own transmission calls it: anybody can send a name.
    pub name: Option<String>,
}
impl Frame {
    /// The frame in an event of /api/stream.
    pub fn read(event: &[u8]) -> Result<Self, String> {
        let text = event.strip_prefix(b"data: ").unwrap_or(event);
        serde_json::from_slice(text).map_err(|e| format!("the radio sent a frame nobody can read: {e}"))
    }
}

/// Where a job is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum At {
    /// Stopped, or its radio is switched off.
    Off,
    /// It starts as soon as its radio's process runs.
    Due,
    /// The same, and that process failed.
    Stranded,
    /// Saved while the radio ran: it starts when nobody reads the radio.
    Waiting,
    /// It tuned the radio, and no frame of its band came yet.
    Tuning,
    /// Frames of its band come.
    Running,
    /// Somebody took the radio over. The job goes on when they give it back, or when they are gone.
    Paused,
    /// The radio is on another band and nobody took it over. It stays there until it is started again.
    Elsewhere,
    /// Its radio gives nothing. It goes on asking, so a radio that is plugged in again is heard.
    Deaf,
    /// The radio does not take its tuning, or may not.
    Refused,
}

/// Why it waits or failed, in a word that stays: the sentence beside it is for people. There are no others.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    /// The radio is switched off.
    SwitchedOff,
    /// Its radio's process is not there yet, or ended.
    RadioStarting,
    /// The radio's process failed.
    ProcessFailed,
    /// Somebody reads the radio.
    InUse,
    /// The radio did not answer its tuning, and is asked again.
    NoAnswer,
    /// The radio does not take the tuning.
    TuningRefused,
    /// The tuning powers an antenna, or names what its kind does not take.
    NotAllowed,
    /// The record of its driver is not readable.
    NoDriver,
    /// The radio, or its driver, says itself why it receives nothing.
    Device,
    /// It sent a frame nobody can read.
    Unreadable,
    /// It sent nothing for a while.
    Silent,
    /// Somebody took the radio over.
    Taken,
    /// This server cannot take the job its file has: a kind it does not know, or a protocol.
    NotUnderstood,
}
impl Reason {
    /// Every one there is.
    pub const ALL: [Self; 13] = [Self::SwitchedOff, Self::RadioStarting, Self::ProcessFailed, Self::InUse, Self::NoAnswer, Self::TuningRefused, Self::NotAllowed, Self::NoDriver, Self::Device, Self::Unreadable, Self::Silent, Self::Taken, Self::NotUnderstood];
    /// `code` in the API.
    pub fn word(self) -> &'static str {
        match self {
            Self::SwitchedOff => "switched-off",
            Self::RadioStarting => "radio-starting",
            Self::ProcessFailed => "process-failed",
            Self::InUse => "in-use",
            Self::NoAnswer => "no-answer",
            Self::TuningRefused => "tuning-refused",
            Self::NotAllowed => "not-allowed",
            Self::NoDriver => "no-driver",
            Self::Device => "device",
            Self::Unreadable => "unreadable",
            Self::Silent => "silent",
            Self::Taken => "taken",
            Self::NotUnderstood => "not-understood",
        }
    }
}

/// What happens to it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// It was saved, or its radio was switched on.
    Save,
    /// Somebody asked for it now, whoever reads the radio.
    Start,
    /// Somebody stopped it.
    Stop,
    /// The radio's process runs.
    Up,
    /// It is not there yet, or ended.
    Down,
    /// It failed.
    Lose,
    /// Nobody has read the radio for a while.
    Free,
    /// A frame of its band.
    Own,
    /// A frame of another band.
    Other,
    /// It tuned, and only frames of another band came.
    Late,
    /// The radio says that it cannot receive, or nothing at all.
    Break,
    /// The radio does not take the tuning, or may not.
    Refuse,
    /// The radio did not answer: to be asked again.
    Again,
    /// Somebody took the radio over.
    Take,
    /// They gave it back, or are gone.
    Give,
}

impl At {
    /// Where it is after that happened.
    pub fn after(self, e: Event) -> Self {
        use Event as E;
        match (self, e) {
            (_, E::Stop) => Self::Off,
            (_, E::Start) => Self::Due,
            (_, E::Save) => Self::Waiting,
            (Self::Off, _) => Self::Off,
            // whoever took the radio keeps it while its process starts again
            (Self::Paused, E::Down | E::Lose) => Self::Paused,
            // a process that starts has forgotten who tuned it, so its job begins anew
            (_, E::Down) => Self::Due,
            (_, E::Lose) => Self::Stranded,
            (Self::Due | Self::Stranded, E::Up) | (Self::Waiting, E::Free) => Self::Tuning,
            (Self::Tuning | Self::Deaf, E::Own) => Self::Running,
            (Self::Tuning, E::Late) | (Self::Running | Self::Deaf, E::Other) => Self::Elsewhere,
            (Self::Tuning | Self::Running, E::Break) => Self::Deaf,
            (Self::Tuning | Self::Running, E::Refuse) => Self::Refused,
            (Self::Tuning, E::Again) | (Self::Paused, E::Give) => Self::Due,
            // one that failed for good, or that is stopped, holds nothing that could be taken
            (Self::Refused, E::Take) => Self::Refused,
            (_, E::Take) => Self::Paused,
            (same, _) => same,
        }
    }

    /// Whether it goes on to another band, after a frame of its own: `quiet` when nobody listens, `moves` when its
    /// kind wants another middle.
    pub fn steps(self, quiet: bool, moves: bool) -> bool {
        self == Self::Running && quiet && moves
    }

    /// Whether it reads the radio, which keeps the device.
    pub fn reads(self) -> bool {
        matches!(self, Self::Tuning | Self::Running | Self::Deaf)
    }

    /// Its state in the API.
    pub fn word(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::Due | Self::Waiting | Self::Tuning => "starting",
            Self::Running => "running",
            Self::Paused => "paused",
            Self::Elsewhere => "elsewhere",
            Self::Stranded | Self::Deaf | Self::Refused => "failed",
        }
    }
}
