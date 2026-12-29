//! What a radio is for, when it is for something: its job (ADR 0028).
//!
//! A job is data in the radio's record: `{ "kind": "watch", "tuning": { "freq": 433920000 } }`. The kinds are a
//! registry ([`KINDS`]), each a record and its code in a file of its own (jobs/listen.rs, jobs/watch.rs, jobs/decode.rs,
//! jobs/scan.rs), so a new one is a new file and a line there, and no branch anywhere else. What each takes is data:
//! server/jobs.json, which the page draws its form from. The server runs the job with no page open (runner.rs).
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
pub mod listen;
pub mod scan;
pub mod watch;

use std::sync::LazyLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use waveglass_profile::choice;

use crate::drivers::powering;

/// The kinds of job there are.
pub static KINDS: &[&Kind] = &[&watch::KIND, &decode::KIND, &scan::KIND, &listen::KIND];

/// What a job of each kind takes, as the page and an agent read it.
pub static SPEC: LazyLock<Value> = LazyLock::new(|| serde_json::from_str(include_str!("../../server/jobs.json")).expect("server/jobs.json is JSON"));

/// A kind of job: what its values have to be, and what it keeps of what its radio receives. The names it takes are
/// server/jobs.json's.
pub struct Kind {
    /// Its name in the record of a radio.
    pub id: &'static str,
    /// Whether it is one station that it holds, and not a band: to choose another channel or another receiver there
    /// is then to take the radio from it.
    pub station: bool,
    /// What else has to hold before it is saved.
    pub check: fn(&Job) -> Result<(), Wrong>,
    /// The tunings it may begin with, each with the field that says where its middle is. The first is the one it
    /// begins with, unless what keeps its results names another middle.
    pub tunes: fn(&Job) -> Vec<(Map<String, Value>, &'static str)>,
    /// What keeps its results while it is this job; another one begins with nothing.
    pub keeper: fn(&Job) -> Box<dyn Keep>,
}

impl Kind {
    fn spec(&self) -> &'static Value {
        SPEC["kinds"].as_array().into_iter().flatten().find(|k| k["id"] == self.id).unwrap_or(&Value::Null)
    }
    /// What its tuning may name. A name that is not here is refused, and with it anything that transmits.
    pub fn tuning(&self) -> Vec<&'static str> {
        self.spec()["tuning"].as_array().into_iter().flatten().filter_map(Value::as_str).collect()
    }
    /// Its own fields, beside `kind`, `tuning` and `on`.
    pub fn fields(&self) -> Vec<&'static str> {
        self.spec()["fields"].as_array().into_iter().flatten().filter_map(|f| f["at"].as_str()?.split('.').next()).collect()
    }
}
/// A job that begins with its tuning as it stands.
fn as_said(job: &Job) -> Vec<(Map<String, Value>, &'static str)> {
    vec![(job.tuning.clone(), "tuning.freq")]
}

/// Why a job is not taken, and the field that is wrong, by its place in the job: `keep.readings`. Empty where it is
/// about no one field.
#[derive(Clone, Debug, PartialEq)]
pub struct Wrong {
    /// The place in the job of what is wrong; empty where it is about none.
    pub field: String,
    /// Why, in a sentence.
    pub why: String,
}
impl Wrong {
    /// Wrong at this place of the job.
    pub fn at(field: impl Into<String>, why: impl Into<String>) -> Self {
        Self { field: field.into(), why: why.into() }
    }
}
impl<T: Into<String>> From<T> for Wrong {
    fn from(why: T) -> Self {
        Self::at("", why)
    }
}
impl std::fmt::Display for Wrong {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(&self.why)
    }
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

/// Those names that are not among `known`: the first few, and never a whole page of somebody's text. The first of them
/// alone, and all of them in a line.
fn strange(given: &Map<String, Value>, known: &[&str]) -> Option<(String, String)> {
    let names: Vec<String> = given.keys().filter(|k| !known.contains(&k.as_str())).take(8).map(|k| k.chars().take(32).collect()).collect();
    names.first().map(|first| (first.clone(), names.join(", ")))
}

impl Job {
    /// Its kind, or why this server knows none of that name.
    pub fn kind(&self) -> Result<&'static Kind, Wrong> {
        // the word that was sent is not said again: it may be anything
        KINDS.iter().find(|k| k.id == self.kind).copied()
            .ok_or_else(|| Wrong::at("kind", format!("there is no such kind of job; there is {}", KINDS.iter().map(|k| k.id).collect::<Vec<_>>().join(", "))))
    }

    /// Whether it should run while its radio is switched on.
    pub fn wanted(&self) -> bool {
        self.on != Some(false)
    }

    /// Whether another one is this job, running or not.
    pub fn same(&self, other: &Self) -> bool {
        (&self.kind, &self.tuning, &self.more) == (&other.kind, &other.tuning, &other.more)
    }

    /// What its radio is tuned to when it begins.
    pub fn tunes(&self) -> Map<String, Value> {
        let first = self.kind().ok().and_then(|k| (k.tunes)(self).into_iter().next());
        first.map_or_else(|| self.tuning.clone(), |(tuning, _)| tuning)
    }

    /// Whether it may stand by itself; what its radio says to it is [`guard`]'s and [`fits`]'s.
    pub fn check(&self) -> Result<(), Wrong> {
        let kind = self.kind()?;
        if let Some((first, names)) = strange(&self.more, &kind.fields()) {
            return Err(Wrong::at(first, format!("a job of the kind {} has no {names}", kind.id)));
        }
        if let Some((first, names)) = strange(&self.tuning, &kind.tuning()) {
            return Err(Wrong::at(format!("tuning.{first}"), format!("the tuning of a job of the kind {} takes no {names}", kind.id)));
        }
        (kind.check)(self)
    }
}

fn whole(v: &Value) -> bool {
    v.as_u64().is_some_and(|n| n > 0)
}
/// Whether its tuning names a band: it has a centre, and every value is of its kind. Whether the radio reaches it is
/// [`fits`]'s.
fn band(job: &Job) -> Result<(), Wrong> {
    if !job.tuning.get("freq").is_some_and(whole) {
        return Err(Wrong::at("tuning.freq", format!("a job of the kind {} needs tuning.freq, the middle of its band in whole Hz", job.kind)));
    }
    values(job)
}
/// Whether every value of its tuning is of its kind.
fn values(job: &Job) -> Result<(), Wrong> {
    let each = |v: &Value, holds: fn(&Value) -> bool| v.as_object().is_some_and(|o| o.values().all(holds));
    for (name, value) in &job.tuning {
        let (holds, wrong) = match name.as_str() {
            "gains" => (each(value, Value::is_number), format!("tuning.{name} takes numbers in dB by the gain's name")),
            "switches" => (each(value, Value::is_boolean), format!("tuning.{name} takes true or false by the switch's name")),
            // what a receiver takes is the receiver's to say
            "parameters" => (value.is_object(), format!("tuning.{name} takes a value by the parameter's name")),
            "profile" => (value.is_string(), format!("tuning.{name} takes the name of a receive profile")),
            _ => (whole(value), format!("tuning.{name} takes a whole number")),
        };
        if !holds {
            return Err(Wrong::at(format!("tuning.{name}"), wrong));
        }
    }
    Ok(())
}

/// The switch or setting that `update` turns on and that puts a voltage on the antenna, by its label: judged as for a radio that
/// runs, by what this record says. A switch that the record does not have is refused. A record may say nothing of a
/// switch that sets a gain, which powers nothing; one that sets something of the device and is silent counts as powering. An older program's status leaves the word out for all. A setting (`params`, which no
/// record has yet) is judged as a radio's own.
pub fn powers(record: &Value, update: &Value) -> Result<Option<String>, String> {
    let mut switches = record["switches"].as_array().cloned().unwrap_or_default();
    for s in switches.iter_mut().filter_map(Value::as_object_mut) {
        let sets = s.get("setting").is_some();
        s.entry("powers_antenna").or_insert(json!(sets));
    }
    let said = json!({ "driver": { "id": record["id"] }, "limits": { "switches": switches, "params": record["params"] } });
    let on = powering(&said, update)?;
    Ok(on.first().map(|p| p.label.to_owned()))
}

/// Whether this job may tune a radio of this driver's record.
pub fn guard(job: &Job, record: &Value) -> Result<(), Wrong> {
    job.check()?;
    let at = |why: String| Wrong::at("tuning.switches", why);
    match powers(record, &Value::Object(job.tuning.clone())).map_err(at)? {
        Some(label) => Err(at(format!("{label}: no job switches this on, it can damage what is connected"))),
        None => Ok(()),
    }
}

/// Whether a radio of this driver's record that starts with `start` takes the tuning of this job, by the very step that
/// begins it, which is the radio's (`begins` in worker.rs): what it would refuse later is refused now, beside its field.
pub fn fits(job: &Job, start: &Map<String, Value>, record: &Value, all: &waveglass_profile::Registry) -> Result<(), Wrong> {
    let kind = job.kind()?;
    for (tuning, middle) in (kind.tunes)(job) {
        let began = crate::worker::begins(record, &Value::Object(start.clone()), &Value::Object(tuning), all);
        let profile = began.map_err(|choice::Wrong { field, why, .. }| match field.as_str() {
            "freq" => Wrong::at(middle, why),
            "" => why.into(),
            _ => Wrong::at(format!("tuning.{field}"), why),
        })?;
        if kind.station && !all.profile(&profile).is_ok_and(|p| p.gives.iter().any(|g| g == "audio")) {
            return Err(Wrong::at("tuning.profile", "this receiver gives no sound: a job that listens needs one that does"));
        }
    }
    Ok(())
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
    /// The channel it is listened to at, 0 for none; None from a program that does not say.
    pub listen: Option<f64>,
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
