//! Runs the jobs (jobs.rs) of the radios of this server, with no page open.
//!
//! One thread owns one radio's job. While the job is on its band it is one more reader of the radio's frames
//! (hub.rs), so the engine keeps the device; stopped, elsewhere or refused, it reads nothing and the device is
//! let go as ever. A radio has one job or none, so it has one such thread or none.
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};
use waveglass_profile::choice::chooses;

use crate::hub::{Next, Reader};
use crate::jobs::{guard, returns, At, Event, Frame, Job, Keep, Reason};
use crate::registry::Radio;
use crate::supervisor::{Process, View, Way};

/// How long things may take.
#[derive(Clone, Copy, Debug)]
pub struct Times {
    /// Between two looks at a radio it does not read.
    pub look: Duration,
    /// Nobody read the radio for this long: they have left, and are not only loading the page again.
    pub left: Duration,
    /// Without a frame of its band: another band is received, or nothing.
    pub late: Duration,
    /// How long after a step frames of the band just left may still come; later ones say that somebody went back there.
    pub stale: Duration,
    /// Whoever took a radio over is gone when nobody has read or tuned it for this long.
    pub gone: Duration,
    /// And no take-over lasts longer than this after the last tuning: a page left open holds no job for ever.
    pub hold: Duration,
}
impl Default for Times {
    fn default() -> Self {
        Self { look: Duration::from_millis(250), left: Duration::from_secs(5), late: Duration::from_secs(10), stale: Duration::from_secs(2), gone: Duration::from_secs(60), hold: Duration::from_secs(3600) }
    }
}

/// What a radio said to a job's tuning.
#[derive(Debug, PartialEq)]
pub enum Tuned {
    /// The band it is on now, its middle and its width in Hz, and all that it is tuned to.
    Band(f64, f64, Value),
    /// It does not take the tuning, and says why.
    Refused(String),
    /// Somebody tuned it since the frame this tuning was decided on.
    Since,
    /// It did not answer, or not now.
    Again(String),
}

/// What a job needs of the server.
pub trait Reach: Send + Sync {
    /// The radio as it is now; none where there is no such radio.
    fn view(&self, id: &str) -> Option<View>;
    /// The record of its driver.
    fn record(&self, radio: &Radio) -> Result<Value, String>;
    /// How many use the radio, in any way: not those who take only what it receives anyway.
    fn readers(&self, id: &str) -> usize;
    /// How many of them hear it: its sound, or its samples for a receiver of their own.
    fn listeners(&self, id: &str) -> usize;
    /// Its frames; None when it has as many readers as it takes.
    fn read(&self, id: &str) -> Option<Reader>;
    /// Tunes it for its job, from what the radio starts with: nothing that anybody tuned before stays.
    fn tune(&self, radio: &Radio, tuning: &Value) -> Tuned;
    /// Moves it on for a job at work; what else is in force stays.
    fn step(&self, radio: &Radio, step: &Value) -> Tuned;
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// How a job fares: what is said of it.
struct Seen {
    at: At,
    /// When its state began, in seconds since 1970.
    since: f64,
    why: Option<Why>,
    kept: Option<Box<dyn Keep>>,
    /// The centre and rate its job tuned the radio to, while it stands there.
    band: Option<(f64, f64)>,
    /// Whether its kind goes on to another band by itself.
    wanders: bool,
    /// For a job that holds a station: what the radio is tuned to there, Null before it tuned it.
    station: Option<Value>,
    /// Who took the radio over, and until when at most, in seconds since 1970.
    held: Option<(&'static str, f64)>,
}
type Why = (Reason, String);
impl Seen {
    fn be(&mut self, at: At, why: Option<Why>) {
        if at.word() != self.at.word() {
            self.since = unix();
        }
        (self.at, self.why) = (at, why);
    }
}
/// The server's time in seconds since 1970, to a millisecond: the clock of `since` and of `until`.
pub fn unix() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as f64 / 1e3
}

/// What keeps the results of a radio's job.
fn keeper(radio: &Radio) -> Option<Box<dyn Keep>> {
    radio.job.as_ref().and_then(|job| Some((job.kind().ok()?.keeper)(job)))
}

/// Whether a radio's job holds a station; which one is known when the radio took it.
fn station(radio: &Radio) -> Option<Value> {
    radio.job.as_ref()?.kind().ok()?.station.then_some(Value::Null)
}

/// What of a radio its job's results belong to: another device or another job begins with none.
fn same_work(was: &Radio, now: &Radio) -> bool {
    was.driver == now.driver && was.device == now.device
        && was.job.as_ref().is_some_and(|was| now.job.as_ref().is_some_and(|job| job.same(was)))
}

enum Order {
    /// Somebody took the radio over, or gave it back.
    Take,
    Give,
    /// Somebody read it once, without a stream: a spectrum, or a cut of what was received.
    Read,
    /// The radio as it is configured now, and what that means for its job.
    Be(Box<Radio>, Option<Event>),
    End,
}

struct Shift {
    radio: Radio,
    tell: Sender<Order>,
    seen: Arc<Mutex<Seen>>,
    /// Whether its job reads the radio now.
    reads: Arc<AtomicBool>,
    /// Whether somebody took the radio over. Whoever tunes the radio has it locked, so a job in the middle of a
    /// tuning is through before the radio is somebody else's, and never tunes after.
    taken: Arc<Mutex<bool>>,
    thread: Option<JoinHandle<()>>,
}
impl Shift {
    /// `last` is the job this radio had before, if it is not through yet: a radio never has two.
    fn new(radio: &Radio, reach: Arc<dyn Reach>, times: Times, last: Option<JoinHandle<()>>) -> Self {
        let (tell, orders) = channel();
        let seen = Arc::new(Mutex::new(Seen { at: At::Off, since: unix(), why: None, kept: keeper(radio), band: None, wanders: false, station: station(radio), held: None }));
        let (reads, taken) = (Arc::new(AtomicBool::new(false)), Arc::new(Mutex::new(false)));
        let mut work = Work { radio: radio.clone(), reach, times, at: At::Off, seen: seen.clone(), way: None, reader: None, reads: reads.clone(), taken: taken.clone(), used: Instant::now(), quiet: None, band: (0.0, 0.0), channel: None, left: None, asked: None, unsaid: None, listened: None, configuration: None, heard: Instant::now(), other: false };
        let thread = std::thread::spawn(move || {
            let _ = last.map(JoinHandle::join);
            work.run(&orders);
        });
        Self { radio: radio.clone(), tell, seen, reads, taken, thread: Some(thread) }
    }
    fn be(&mut self, radio: &Radio, event: Option<Event>) {
        let mut seen = lock(&self.seen);
        if !same_work(&self.radio, radio) {
            // what is there is another job's; until its thread has tuned, no frame is this one's either
            (seen.kept, seen.band, seen.station) = (keeper(radio), None, station(radio));
        }
        self.radio = radio.clone();
        if let Some(event) = event {
            // said at once; its own thread comes to it within a frame
            let next = seen.at.after(event);
            seen.be(next, None);
        }
        let _ = self.tell.send(Order::Be(Box::new(radio.clone()), event));
    }
    /// Tells it to end and does not wait: it may be in the middle of a tuning, which takes seconds.
    fn end(&mut self) -> Option<JoinHandle<()>> {
        let _ = self.tell.send(Order::End);
        self.thread.take()
    }
}

fn wanted(radio: &Radio) -> bool {
    radio.enabled && radio.job.as_ref().is_some_and(Job::wanted)
}

/// The jobs at work, by their radio.
pub struct Runner {
    reach: Arc<dyn Reach>,
    times: Times,
    shifts: Mutex<BTreeMap<String, Shift>>,
    /// Jobs that were told to end, by their radio.
    leaving: Mutex<BTreeMap<String, JoinHandle<()>>>,
}
impl Drop for Runner {
    fn drop(&mut self) {
        let last: Vec<_> = lock(&self.shifts).values_mut().filter_map(Shift::end).collect();
        let left = std::mem::take(&mut *lock(&self.leaving));
        last.into_iter().chain(left.into_values()).for_each(|t| drop(t.join()));
    }
}

/// Who took a radio over, in a word that stays. There are no others: a name somebody gives themselves proves nothing.
pub const HOLDERS: [&str; 4] = ["page", "agent", "remote", "program"];
const TAKEN: &str = "somebody took the radio over: the job goes on when they give it back, or when they are gone";

/// Whether a tuning takes the radio off `band`, its centre and rate in Hz. Nothing else a tuning names moves it, so
/// whoever listens to another channel of the band, or sets a gain, takes nothing from the job. One that wanders leaves
/// each band within a second, and a channel in it with it: there to listen is to want the radio.
pub fn moves(update: &Value, band: Option<(f64, f64)>, wanders: bool) -> bool {
    let goes = |name: &str, at: Option<f64>| update.get(name).is_some_and(|v| at.is_none() || v.as_f64() != at);
    goes("freq", band.map(|b| b.0)) || goes("rate", band.map(|b| b.1)) || wanders && update.get("listen").is_some_and(|hz| hz.as_f64() != Some(0.0))
}

/// Whether a tuning takes the radio off `station`, all that the radio is tuned to there: it names another channel or
/// another receiver. The same one again, by its name or by its older one, takes nothing.
pub fn leaves(update: &Value, station: &Value) -> bool {
    fn same(said: &Value, now: &Value) -> bool {
        match said {
            Value::Object(its) => its.iter().all(|(name, v)| same(v, &now[name])),
            _ => said == now || said.as_f64().is_some_and(|n| Some(n) == now.as_f64()),
        }
    }
    update.as_object().into_iter().flatten().any(|(name, v)| match name.as_str() {
        "mode" | "profile" => v.is_null() || ![&station["mode"], &station["profile"]].contains(&v),
        "listen" => !same(v, &station["listen"]),
        its => chooses(its) && !same(v, &station[its]),
    })
}

impl Runner {
    /// One that has no job yet, over what it needs of the server.
    pub fn new(reach: Arc<dyn Reach>, times: Times) -> Self {
        Self { reach, times, shifts: Mutex::default(), leaving: Mutex::default() }
    }

    /// Makes what runs what is configured. A job that did not change is left as it is; `now` is the radio whose
    /// job was asked for, whoever reads it.
    pub fn apply(&self, radios: &[Radio], now: Option<&str>) {
        let mut shifts = lock(&self.shifts);
        let mut leaving = lock(&self.leaving);
        leaving.retain(|_, t| !t.is_finished());
        shifts.retain(|id, shift| {
            let stays = radios.iter().any(|r| r.id == *id && r.job.is_some());
            if !stays {
                leaving.extend(shift.end().map(|t| (id.clone(), t)));
            }
            stays
        });
        for radio in radios {
            let Some(job) = &radio.job else { continue };
            let new = !shifts.contains_key(&radio.id);
            let shift = shifts.entry(radio.id.clone()).or_insert_with(|| Shift::new(radio, self.reach.clone(), self.times, leaving.remove(&radio.id)));
            let changed = new || !shift.radio.job.as_ref().is_some_and(|was| was.same(job));
            let event = match (wanted(radio), !new && wanted(&shift.radio)) {
                (true, _) if now == Some(radio.id.as_str()) => Some(Event::Start),
                (true, was) if changed || !was => Some(Event::Save),
                (false, was) if changed || was => Some(Event::Stop),
                _ => None, // its driver may be another one, which the job asks before it tunes
            };
            if event.is_some() || shift.radio != *radio {
                shift.be(radio, event);
            }
        }
    }

    /// Lets `send` tune a radio, unless that would take it from the job at work there: then it says the job's kind.
    /// With `by` it takes the radio over, and so does every tuning after it say that it is still wanted. The job
    /// tunes nothing between the look at it and the end of `send`, which says whether the radio took the tuning.
    /// One that `powers` the antenna is no small change beside a job: the job keeps the device open with nobody there,
    /// and with it the voltage. Who takes the radio over has it off again when the job goes on.
    pub fn tuned<T>(&self, id: &str, update: &Value, powers: bool, by: Option<&'static str>, send: impl FnOnce() -> (bool, T)) -> Result<T, String> {
        // the job may be in the middle of a tuning: only this one waits for that
        let shift = lock(&self.shifts).get(id).map(|s| (s.tell.clone(), s.taken.clone(), s.seen.clone(), s.radio.job.as_ref().map_or_else(String::new, |j| j.kind.clone())));
        let Some((tell, taken, seen, kind)) = shift else { return Ok(send().1) };
        let mut taken = lock(&taken);
        let (at, band, wanders, station) = { let seen = lock(&seen); (seen.at, seen.band, seen.wanders, seen.station.clone()) };
        let works = at == At::Due || at.reads();
        if by.is_none() && works && (powers || moves(update, band, wanders) || station.is_some_and(|its| leaves(update, &its))) {
            return Err(kind);
        }
        let (took, said) = send();
        let mut seen = lock(&seen);
        let holds = at == At::Paused || by.is_some();
        if took && holds && seen.at.after(Event::Take) == At::Paused {
            *taken = true;
            let by = by.or(seen.held.map(|h| h.0)).unwrap_or(HOLDERS[3]);
            seen.held = Some((by, unix() + self.times.hold.as_secs_f64()));
            seen.be(At::Paused, Some((Reason::Taken, TAKEN.into())));
            let _ = tell.send(Order::Take);
        }
        Ok(said)
    }

    /// Somebody read a radio without a stream that stays: they are there, as whoever has one is.
    pub fn read(&self, id: &str) {
        if let Some(shift) = lock(&self.shifts).get(id).filter(|s| [At::Paused, At::Waiting].contains(&lock(&s.seen).at)) {
            let _ = shift.tell.send(Order::Read);
        }
    }

    /// Gives a radio back to its job. False: nobody had taken it.
    pub fn give(&self, id: &str) -> bool {
        lock(&self.shifts).get(id).is_some_and(|s| lock(&s.seen).at == At::Paused && s.tell.send(Order::Give).is_ok())
    }

    /// How a radio's job fares: `{ "state", "since", "code", "why", "last", "held", "receiver" }`, a reason with its
    /// code, the last result when there is one, who took the radio over and until when at most they have it, and for a
    /// job that holds a station its receiver with every setting, also those that the job does not name.
    pub fn told(&self, id: &str) -> Option<Value> {
        let shifts = lock(&self.shifts);
        let shift = shifts.get(id)?;
        let seen = lock(&shift.seen);
        let mut told = json!({ "state": seen.at.word(), "since": seen.since });
        let off = (!shift.radio.enabled && shift.radio.job.as_ref().is_some_and(Job::wanted)).then(|| (Reason::SwitchedOff, "its radio is switched off".to_owned()));
        if let Some((reason, why)) = off.or_else(|| seen.why.clone()) {
            (told["code"], told["why"]) = (json!(reason.word()), json!(why));
        }
        if let Some((by, until)) = seen.held.filter(|_| seen.at == At::Paused) {
            told["held"] = json!({ "by": by, "until": until });
        }
        if let Some(its) = seen.station.as_ref().filter(|its| its.is_object()) {
            told["receiver"] = json!({ "profile": its["profile"], "parameters": its["parameters"] });
        }
        if let Some(last) = seen.kept.as_ref().and_then(|k| k.last(unix())) {
            told["last"] = last;
        }
        Some(told)
    }

    /// The newest `most` of all that a radio's job keeps; None where it keeps no list, or there is no job.
    pub fn readings(&self, id: &str, most: usize) -> Option<Value> {
        let shifts = lock(&self.shifts);
        let seen = lock(&shifts.get(id)?.seen);
        seen.kept.as_ref()?.all(unix(), most)
    }

    /// What a radio's job says to a question of native/survey; None where it remembers no spectrum, or there is no job.
    pub fn ask(&self, id: &str, question: &str, asked: &Map<String, Value>) -> Option<Result<Value, String>> {
        let shifts = lock(&self.shifts);
        let seen = lock(&shifts.get(id)?.seen);
        seen.kept.as_ref()?.ask(question, asked, unix())
    }

    /// How many of a radio's readers are jobs: somebody uses it when there are more readers than these.
    pub fn readers(&self, id: &str) -> usize {
        lock(&self.shifts).get(id).map_or(0, |s| usize::from(s.reads.load(Relaxed)))
    }

    /// A radio's job with how it fares, as whoever may see the radio reads it: what a file or a program said when it
    /// failed may name a path of this computer, and is for the operator.
    pub fn shown(&self, radio: &Radio) -> Option<Value> {
        if radio.job.is_none() {
            return radio.lost.as_ref().map(|_| lost(radio, "this server cannot take its job"));
        }
        let mut shown = json!(radio.job.as_ref()?);
        for (name, value) in self.told(&radio.id)?.as_object()? {
            shown[name] = value.clone();
        }
        for (code, why) in [(Reason::NoDriver, "its driver is not readable"), (Reason::ProcessFailed, "its radio's process failed")] {
            if shown["code"] == code.word() {
                shown["why"] = json!(why);
            }
        }
        Some(shown)
    }
}

/// How a job fares that this server cannot take.
pub fn lost(radio: &Radio, why: &str) -> Value {
    json!({ "state": At::Refused.word(), "since": 0, "code": Reason::NotUnderstood.word(), "why": why, "kind": radio.lost.as_ref().and_then(|l| l.raw["kind"].as_str()).unwrap_or_default().chars().take(32).collect::<String>() })
}

/// One job at work, on its own thread.
struct Work {
    radio: Radio,
    reach: Arc<dyn Reach>,
    times: Times,
    at: At,
    seen: Arc<Mutex<Seen>>,
    /// The process it knows: another one has forgotten its tuning.
    way: Option<Way>,
    reader: Option<Reader>,
    reads: Arc<AtomicBool>,
    /// Whether somebody took the radio over (`Shift::taken`).
    taken: Arc<Mutex<bool>>,
    /// When whoever took it last tuned it.
    used: Instant,
    /// Since when nobody reads the radio.
    quiet: Option<Instant>,
    band: (f64, f64),
    /// The channel it holds, for a job that holds one.
    channel: Option<f64>,
    /// The band it has just gone on from: the radio's buffers still hold frames of it.
    left: Option<(f64, f64)>,
    /// The middle its kind asked for when it last tuned.
    asked: Option<u64>,
    /// The band and the middle of a step whose answer was lost: the radio may have taken it all the same.
    unsaid: Option<((f64, f64), u64)>,
    /// When somebody was last seen to listen.
    listened: Option<Instant>,
    /// The number of the tuning its newest frame was received with.
    configuration: Option<u64>,
    /// When a frame of its band last came, or it tuned.
    heard: Instant,
    /// Whether frames of another band came since it tuned.
    other: bool,
}

impl Work {
    fn run(&mut self, orders: &Receiver<Order>) {
        loop {
            self.reads.store(self.reader.is_some(), Relaxed);
            // a job that is off does nothing at all; one that reads waits for its frames instead
            let order = match self.at {
                At::Off => orders.recv().map_err(|_| RecvTimeoutError::Disconnected),
                _ if self.reader.is_some() => orders.recv_timeout(Duration::ZERO),
                _ => orders.recv_timeout(self.times.look),
            };
            match order {
                Ok(Order::Be(radio, event)) => {
                    self.radio = *radio;
                    if let Some(event) = event {
                        (self.reader, self.quiet) = (None, None);
                        self.go(event, None);
                    }
                    continue; // the newest order counts
                }
                Ok(Order::Take) => {
                    (self.used, self.quiet) = (Instant::now(), None);
                    self.go(Event::Take, Some((Reason::Taken, TAKEN.into())));
                    let mut taken = lock(&self.taken);
                    *taken = self.at == At::Paused; // stopped meanwhile: there is nothing to give back
                    continue;
                }
                Ok(Order::Read) => {
                    self.quiet = None;
                    continue;
                }
                Ok(Order::Give) => {
                    self.go(Event::Give, None);
                    continue;
                }
                Ok(Order::End) | Err(RecvTimeoutError::Disconnected) => return,
                Err(RecvTimeoutError::Timeout) => {}
            }
            self.turn();
        }
    }

    fn go(&mut self, event: Event, why: Option<Why>) {
        let next = self.at.after(event);
        if next == self.at && why.is_none() {
            return;
        }
        if self.at == At::Paused && next != At::Paused {
            *lock(&self.taken) = false;
        }
        self.at = next;
        if !next.reads() {
            self.reader = None;
        }
        if next == At::Off {
            self.way = None; // which process runs is looked at anew when it is wanted again
        }
        let mut seen = lock(&self.seen);
        // a job stopped meanwhile was said to be off, and a take-over from before that says nothing else
        if event != Event::Take || seen.at.after(event) == next {
            seen.be(next, why);
        }
    }

    /// Why it is where it is.
    fn say(&self, reason: Reason, why: String) {
        lock(&self.seen).why = Some((reason, why));
    }

    /// One look at the radio.
    fn turn(&mut self) {
        if self.at == At::Paused {
            return self.taken_over();
        }
        let view = self.reach.view(&self.radio.id);
        let Some(way) = view.as_ref().and_then(|v| v.way.clone()) else {
            self.way = None;
            return match view {
                Some(View { process: Process::Failed, error, .. }) => self.go(Event::Lose, error.map(|why| (Reason::ProcessFailed, why))),
                _ => {
                    self.go(Event::Down, None);
                    self.say(Reason::RadioStarting, "its radio is starting".into());
                }
            };
        };
        if self.way.as_ref().is_some_and(|known| *known != way) {
            self.go(Event::Down, None);
        }
        self.way = Some(way);
        match self.at {
            At::Due | At::Stranded => self.tune(Event::Up),
            At::Waiting => {
                if self.reach.readers(&self.radio.id) > 0 {
                    self.quiet = None;
                    return self.say(Reason::InUse, "somebody uses the radio: it starts when they have left".into());
                }
                if self.quiet.get_or_insert_with(Instant::now).elapsed() >= self.times.left {
                    self.tune(Event::Free);
                }
            }
            at if at.reads() => self.look(),
            _ => {}
        }
    }

    /// Somebody else has the radio: whether they are gone, or had it for as long as anybody may.
    fn taken_over(&mut self) {
        if self.reach.readers(&self.radio.id) > 0 {
            self.quiet = None;
        } else {
            self.quiet.get_or_insert_with(Instant::now);
        }
        if returns(self.used.elapsed(), self.quiet.map(|since| since.elapsed()), self.times.gone, self.times.hold) {
            self.go(Event::Give, None);
        }
    }

    /// The one place where a job tunes its radio.
    fn tune(&mut self, event: Event) {
        self.go(event, None);
        (self.left, self.unsaid, self.listened) = (None, None, None);
        let centre = lock(&self.seen).kept.as_mut().and_then(|k| k.centre());
        self.send(centre);
    }

    /// Goes on to where its kind wants the radio next. Whoever listens keeps it still, and for as long after as a
    /// page needs to load again; who only looks at it sees it move, and holds it by taking it over.
    fn step(&mut self) {
        if self.asked.is_none() {
            return;
        }
        if self.reach.listeners(&self.radio.id) > 0 {
            self.listened = Some(Instant::now());
        }
        let quiet = self.listened.is_none_or(|at| at.elapsed() >= self.times.left);
        if !quiet {
            return self.say(Reason::InUse, "somebody listens: it goes on when they stop".into());
        }
        let centre = {
            let mut seen = lock(&self.seen);
            seen.why = None;
            seen.kept.as_mut().and_then(|k| k.centre())
        };
        if self.at.steps(quiet, centre != self.asked) {
            self.left = Some(self.band);
            self.send(centre);
        }
    }

    /// Tunes the radio to its job, and to this middle where its kind names one.
    fn send(&mut self, centre: Option<u64>) {
        let Some(mut job) = self.radio.job.clone() else { return }; // a radio without a job has no thread
        // looked at again: its driver may say something else now than when the job was saved
        let allowed = self.reach.record(&self.radio).map_err(|why| (Reason::NoDriver, why))
            .and_then(|record| guard(&job, &record).map_err(|no| (Reason::NotAllowed, no.why)));
        match allowed {
            // a file that is being written is read whole a moment later
            Err((Reason::NoDriver, why)) if self.at == At::Running => return self.say(Reason::NoDriver, why),
            Err(why) => return self.go(Event::Refuse, Some(why)),
            Ok(()) => {}
        }
        // a step moves the band and leaves the rest as it is, and it goes only from the tuning it was decided on:
        // somebody may have tuned since, past this server too
        let step = centre.filter(|_| self.at == At::Running).map(|hz| {
            let seen = self.configuration.map(|n| ("expect".to_owned(), json!(n)));
            Value::Object([("freq".to_owned(), json!(hz))].into_iter().chain(seen).collect())
        });
        job.tuning = job.tunes();
        if let Some(hz) = centre {
            job.tuning.insert("freq".into(), json!(hz));
        }
        let taken = self.taken.clone();
        let taken = lock(&taken);
        if *taken {
            return; // the order that says so is on its way
        }
        let said = if let Some(step) = step { self.reach.step(&self.radio, &step) } else { self.reach.tune(&self.radio, &Value::Object(job.tuning)) };
        if let Tuned::Band(freq, rate, now) = &said {
            let mut seen = lock(&self.seen);
            (seen.band, seen.wanders) = (Some((*freq, *rate)), centre.is_some());
            self.channel = seen.station.as_mut().and_then(|station| {
                *station = now.clone();
                now["listen"].as_f64()
            });
        }
        drop(taken);
        match said {
            Tuned::Band(freq, rate, _) => {
                (self.band, self.asked, self.unsaid, self.heard, self.other) = ((freq, rate), centre, None, Instant::now(), false);
                if self.reader.is_none() {
                    self.reader = self.reach.read(&self.radio.id);
                }
            }
            Tuned::Refused(why) => self.go(Event::Refuse, Some((Reason::TuningRefused, why))),
            Tuned::Since => {} // its next frame shows where it is now, and that decides
            Tuned::Again(why) => {
                self.unsaid = centre.filter(|_| self.at == At::Running).map(|hz| ((hz as f64, self.band.1), hz));
                self.go(Event::Again, Some((Reason::NoAnswer, why)));
            }
        }
    }

    /// Whether a frame shows that the radio took the step whose answer was lost; then it stands there.
    fn took(&mut self, frame: &Frame) -> bool {
        let Some((band, hz)) = self.unsaid.filter(|(band, _)| *band == (frame.freq, frame.rate)) else { return false };
        (self.band, self.asked, self.unsaid) = (band, Some(hz), None);
        lock(&self.seen).band = Some(band);
        true
    }

    /// Whether a frame is of the channel it holds; any is where it holds none, or the radio does not say.
    fn hears(&self, frame: &Frame) -> bool {
        self.channel.is_none_or(|hz| frame.listen.is_none_or(|at| at == hz))
    }

    /// The next frame of its radio, or how long there was none.
    fn look(&mut self) {
        match self.reader.as_ref().map(|r| r.next(self.times.look)) {
            Some(Next::Item { item, .. }) => match Frame::read(&item) {
                Ok(Frame { error: Some(why), .. }) => self.go(Event::Break, Some((Reason::Device, why))),
                Err(why) => self.go(Event::Break, Some((Reason::Unreadable, why))),
                Ok(mut frame) if ((frame.freq, frame.rate) == self.band && self.hears(&frame)) || self.took(&frame) => {
                    self.heard = Instant::now();
                    // a step nobody answered is remembered still: this may be a late frame of the band before it
                    (self.left, self.configuration) = (None, frame.configuration);
                    let mut seen = lock(&self.seen);
                    if seen.band == Some(self.band) {
                        seen.kept.iter_mut().for_each(|kept| kept.take(std::mem::take(&mut frame)));
                    }
                    drop(seen);
                    self.go(Event::Own, None);
                    self.step();
                }
                Ok(frame) if self.left == Some((frame.freq, frame.rate)) && self.heard.elapsed() < self.times.stale => {}
                Ok(_) => {
                    self.other = true;
                    self.go(Event::Other, None);
                }
            },
            Some(Next::Quiet) => {}
            // the stream ended, or there was no room for one more: asked again after a look
            Some(Next::Over) => self.reader = None,
            None => self.reader = self.reach.read(&self.radio.id),
        }
        if self.at.reads() && self.at != At::Deaf && self.heard.elapsed() > self.times.late {
            let event = if self.at == At::Tuning && self.other { Event::Late } else { Event::Break };
            self.go(event, (event == Event::Break).then(|| (Reason::Silent, "its radio sends nothing".into())));
        }
    }
}
