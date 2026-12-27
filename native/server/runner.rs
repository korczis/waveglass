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

use crate::hub::{Next, Reader};
use crate::jobs::{guard, At, Event, Frame, Job, Keep, Reason};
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
}
impl Default for Times {
    fn default() -> Self {
        Self { look: Duration::from_millis(250), left: Duration::from_secs(5), late: Duration::from_secs(10), stale: Duration::from_secs(2) }
    }
}

/// What a radio said to a job's tuning.
#[derive(Debug, PartialEq)]
pub enum Tuned {
    /// The band it is on now: its middle and its width in Hz.
    Band(f64, f64),
    Refused(String),
    /// It did not answer, or not now.
    Again(String),
}

/// What a job needs of the server.
pub trait Reach: Send + Sync {
    fn view(&self, id: &str) -> Option<View>;
    /// The record of its driver.
    fn record(&self, radio: &Radio) -> Result<Value, String>;
    /// How many read the radio, in any way.
    fn readers(&self, id: &str) -> usize;
    /// How many of them hear it: its sound, or its samples for a receiver of their own.
    fn listeners(&self, id: &str) -> usize;
    /// Its frames; None when it has as many readers as it takes.
    fn read(&self, id: &str) -> Option<Reader>;
    fn tune(&self, id: &str, tuning: &Value) -> Tuned;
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
/// The time, to a millisecond.
fn unix() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as f64 / 1e3
}

/// What keeps the results of a radio's job.
fn keeper(radio: &Radio) -> Option<Box<dyn Keep>> {
    radio.job.as_ref().and_then(|job| Some((job.kind().ok()?.keeper)(job)))
}

enum Order {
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
    thread: Option<JoinHandle<()>>,
}
impl Shift {
    fn new(radio: &Radio, reach: Arc<dyn Reach>, times: Times) -> Self {
        let (tell, orders) = channel();
        let seen = Arc::new(Mutex::new(Seen { at: At::Off, since: unix(), why: None, kept: keeper(radio) }));
        let reads = Arc::new(AtomicBool::new(false));
        let mut work = Work { radio: radio.clone(), reach, times, at: At::Off, seen: seen.clone(), way: None, reader: None, reads: reads.clone(), quiet: None, band: (0.0, 0.0), left: None, asked: None, heard: Instant::now(), other: false };
        let thread = std::thread::spawn(move || work.run(&orders));
        Self { radio: radio.clone(), tell, seen, reads, thread: Some(thread) }
    }
    fn be(&mut self, radio: &Radio, event: Option<Event>) {
        let mut seen = lock(&self.seen);
        if !same_job(&self.radio, radio) {
            seen.kept = None; // what is there is another job's; its own thread puts the new one's there
        }
        self.radio = radio.clone();
        if let Some(event) = event {
            // said at once; its own thread comes to it within a frame
            let next = seen.at.after(event);
            seen.be(next, None);
        }
        let _ = self.tell.send(Order::Be(Box::new(radio.clone()), event));
    }
}
impl Drop for Shift {
    fn drop(&mut self) {
        let _ = self.tell.send(Order::End);
        let _ = self.thread.take().map(JoinHandle::join);
    }
}

fn same_job(was: &Radio, now: &Radio) -> bool {
    was.job.as_ref().is_some_and(|was| now.job.as_ref().is_some_and(|job| job.same(was)))
}

fn wanted(radio: &Radio) -> bool {
    radio.enabled && radio.job.as_ref().is_some_and(Job::wanted)
}

/// The jobs at work, by their radio.
pub struct Runner {
    reach: Arc<dyn Reach>,
    times: Times,
    shifts: Mutex<BTreeMap<String, Shift>>,
}

impl Runner {
    pub fn new(reach: Arc<dyn Reach>, times: Times) -> Self {
        Self { reach, times, shifts: Mutex::default() }
    }

    /// Makes what runs what is configured. A job that did not change is left as it is; `now` is the radio whose
    /// job was asked for, whoever reads it.
    pub fn apply(&self, radios: &[Radio], now: Option<&str>) {
        let mut shifts = lock(&self.shifts);
        shifts.retain(|id, _| radios.iter().any(|r| r.id == *id && r.job.is_some()));
        for radio in radios {
            let Some(job) = &radio.job else { continue };
            let new = !shifts.contains_key(&radio.id);
            let shift = shifts.entry(radio.id.clone()).or_insert_with(|| Shift::new(radio, self.reach.clone(), self.times));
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

    /// How a radio's job fares: `{ "state", "since", "code", "why", "last" }`, a reason with its code and the last
    /// result when there is one.
    pub fn told(&self, id: &str) -> Option<Value> {
        let shifts = lock(&self.shifts);
        let shift = shifts.get(id)?;
        let seen = lock(&shift.seen);
        let mut told = json!({ "state": seen.at.word(), "since": seen.since });
        let off = (!shift.radio.enabled && shift.radio.job.as_ref().is_some_and(Job::wanted)).then(|| (Reason::SwitchedOff, "its radio is switched off".to_owned()));
        if let Some((reason, why)) = off.or_else(|| seen.why.clone()) {
            (told["code"], told["why"]) = (json!(reason.word()), json!(why));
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

    /// A radio's job with how it fares, as whoever may see the radio reads it.
    pub fn shown(&self, radio: &Radio) -> Option<Value> {
        let mut shown = json!(radio.job.as_ref()?);
        for (name, value) in self.told(&radio.id)?.as_object()? {
            shown[name] = value.clone();
        }
        Some(shown)
    }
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
    /// Since when nobody reads the radio.
    quiet: Option<Instant>,
    band: (f64, f64),
    /// The band it has just gone on from: the radio's buffers still hold frames of it.
    left: Option<(f64, f64)>,
    /// The middle its kind asked for when it last tuned.
    asked: Option<u64>,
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
                    if !same_job(&self.radio, &radio) {
                        lock(&self.seen).kept = keeper(&radio);
                    }
                    self.radio = *radio;
                    if let Some(event) = event {
                        (self.reader, self.quiet) = (None, None);
                        self.go(event, None);
                    }
                    continue; // the newest order counts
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
        self.at = next;
        if !next.reads() {
            self.reader = None;
        }
        if next == At::Off {
            self.way = None; // which process runs is looked at anew when it is wanted again
        }
        lock(&self.seen).be(next, why);
    }

    /// Why it is where it is.
    fn say(&self, reason: Reason, why: String) {
        lock(&self.seen).why = Some((reason, why));
    }

    /// One look at the radio.
    fn turn(&mut self) {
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

    /// The one place where a job tunes its radio.
    fn tune(&mut self, event: Event) {
        self.go(event, None);
        self.left = None;
        let centre = lock(&self.seen).kept.as_mut().and_then(|k| k.centre());
        self.send(centre);
    }

    /// Goes on to where its kind wants the radio next. Whoever listens keeps it still; who only looks at it sees it
    /// move, and holds it by tuning it.
    fn step(&mut self) {
        if self.at != At::Running || self.asked.is_none() {
            return;
        }
        if self.reach.listeners(&self.radio.id) > 0 {
            return self.say(Reason::InUse, "somebody listens: it goes on when they stop".into());
        }
        let centre = {
            let mut seen = lock(&self.seen);
            seen.why = None;
            seen.kept.as_mut().and_then(|k| k.centre())
        };
        if centre != self.asked {
            self.left = Some(self.band);
            self.send(centre);
        }
    }

    /// Tunes the radio to its job, and to this middle where its kind names one.
    fn send(&mut self, centre: Option<u64>) {
        let Some(mut job) = self.radio.job.clone() else { return }; // a radio without a job has no thread
        // looked at again: its driver may say something else now than when the job was saved
        let allowed = self.reach.record(&self.radio).map_err(|why| (Reason::NoDriver, why))
            .and_then(|record| guard(&job, &record).map_err(|why| (Reason::NotAllowed, why)));
        if let Err(why) = allowed {
            return self.go(Event::Refuse, Some(why));
        }
        if let Some(hz) = centre {
            job.tuning.insert("freq".into(), json!(hz));
        }
        match self.reach.tune(&self.radio.id, &Value::Object(job.tuning)) {
            Tuned::Band(freq, rate) => {
                (self.band, self.asked, self.heard, self.other) = ((freq, rate), centre, Instant::now(), false);
                if self.reader.is_none() {
                    self.reader = self.reach.read(&self.radio.id);
                }
            }
            Tuned::Refused(why) => self.go(Event::Refuse, Some((Reason::TuningRefused, why))),
            Tuned::Again(why) => self.go(Event::Again, Some((Reason::NoAnswer, why))),
        }
    }

    /// The next frame of its radio, or how long there was none.
    fn look(&mut self) {
        match self.reader.as_ref().map(|r| r.next(self.times.look)) {
            Some(Next::Item { item, .. }) => match Frame::read(&item) {
                Ok(Frame { error: Some(why), .. }) => self.go(Event::Break, Some((Reason::Device, why))),
                Err(why) => self.go(Event::Break, Some((Reason::Unreadable, why))),
                Ok(frame) if (frame.freq, frame.rate) == self.band => {
                    self.heard = Instant::now();
                    self.left = None;
                    if let Some(kept) = &mut lock(&self.seen).kept {
                        kept.take(frame);
                    }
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
