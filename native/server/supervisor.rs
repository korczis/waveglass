//! Runs each radio as a process of its own.
//!
//! One thread owns one radio for as long as it is configured, so its process is started, watched and ended in
//! one place and in order. A worker is any program that keeps this contract:
//!
//! - it serves waveglass's HTTP API on a loopback port of the system's choice and prints one line when it
//!   does: `{"waveglass":"worker/1","port":49152}`;
//! - it answers only requests whose `X-Waveglass-Worker` is the secret in `WAVEGLASS_WORKER_SECRET`;
//! - `GET /healthz` says `{"ok":true,"streaming":…,"error":…}`: how its device fares;
//! - it ends when its standard input does, so it never outlives the server.
//!
//! `examples/worker.rs` is the smallest one.
use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{Map, Value};

use crate::registry::Radio;

/// The header that carries a worker's secret with every request.
pub const SECRET_HEADER: &str = "X-Waveglass-Worker";
/// The variable a worker is given it in. It is new at each start.
pub const SECRET_ENV: &str = "WAVEGLASS_WORKER_SECRET";
const ANNOUNCED: &str = "worker/1";
/// A worker's last words, kept for the operator.
const SAID_MAX: usize = 2000;

/// How long things may take.
#[derive(Clone, Copy, Debug)]
pub struct Times {
    /// Until a new worker says its port.
    pub start: Duration,
    /// Between two looks at it.
    pub look: Duration,
    /// For one answer of a worker.
    pub answer: Duration,
    /// For a worker to end by itself before it is killed.
    pub end: Duration,
    /// The first and the longest pause before another start.
    pub pause: (Duration, Duration),
}
impl Default for Times {
    fn default() -> Self {
        let s = Duration::from_secs;
        Self { start: s(20), look: s(1), answer: s(5), end: s(5), pause: (s(1), s(60)) }
    }
}
/// Looks without an answer before a worker counts as hung.
const DEAF: u32 = 3;

/// How to reach a worker that is up.
#[derive(Clone, PartialEq)]
pub struct Way {
    /// `http://127.0.0.1:<port>`, without a slash at the end.
    pub base: String,
    /// What [`SECRET_HEADER`] must say.
    pub secret: String,
}

impl std::fmt::Debug for Way {
    /// Without the secret: what is printed ends in a log.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Way").field("base", &self.base).finish_non_exhaustive()
    }
}

/// How a radio's process fares.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Process {
    /// The radio is switched off.
    Off,
    /// It was started and has not yet said its port, taken its tuning and answered.
    Starting,
    /// It answers.
    Up,
    /// It ended or could not be started; another start follows while the radio is on.
    Failed,
}
/// How its device fares, as the worker says.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Device {
    /// No worker is up to say it.
    Unknown,
    /// Let go of, because nobody reads.
    Idle,
    /// Open, and samples come.
    Streaming,
    /// The worker runs and its device does not.
    Failing,
    /// Another radio that is on has it.
    Taken,
}

/// How a radio fares.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct View {
    /// The worker's.
    pub process: Process,
    /// The radio's hardware.
    pub device: Device,
    /// Why it is not up, or what its device says.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// Starts since it was last switched on.
    pub starts: u32,
    /// How to reach it; None unless it is up. It holds a secret, so it is left out of what is served.
    #[serde(skip)]
    pub way: Option<Way>,
}
impl View {
    /// A radio that is switched off, or one this supervisor has not been given yet.
    pub(crate) fn off() -> Self {
        Self { process: Process::Off, device: Device::Unknown, error: None, starts: 0, way: None }
    }
}

/// The program that serves a radio.
type Program = dyn Fn(&Radio) -> Result<Command, String> + Send + Sync;
/// The hardware a radio is for: two drivers may be for one device.
type Hardware = dyn Fn(&Radio) -> String + Send + Sync;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The devices of the radios that run.
#[derive(Default)]
struct Claims(Mutex<Vec<(String, Radio)>>);
impl Claims {
    /// Whether two radios may mean one device. One without a serial may be any of its driver.
    fn meet((on, a): &(String, Radio), (to, b): &(String, Radio)) -> bool {
        let serial = |r: &Radio| r.device.get("serial").cloned();
        on == to && on != "sim" && match (serial(a), serial(b)) {
            (Some(a), Some(b)) => a == b,
            _ => true,
        }
    }
    fn take(self: &Arc<Self>, hardware: String, radio: &Radio) -> Result<Claim, String> {
        let one = (hardware, radio.clone());
        let mut all = lock(&self.0);
        if let Some(other) = all.iter().find(|r| Self::meet(r, &one)) {
            return Err(format!("{} has this device; give each radio its own serial, or switch one off", other.1.name));
        }
        all.push(one);
        Ok(Claim(self.clone(), radio.id.clone()))
    }
}
struct Claim(Arc<Claims>, String);
impl Drop for Claim {
    fn drop(&mut self) {
        lock(&self.0 .0).retain(|(_, r)| r.id != self.1);
    }
}

/// What an owner is told; the last word counts.
enum Order {
    Be(Box<Radio>),
    End,
}

struct Owner {
    radio: Radio,
    /// The tuning of its next start.
    start: Arc<Mutex<Map<String, Value>>>,
    tell: Sender<Order>,
    view: Arc<Mutex<View>>,
    thread: Option<JoinHandle<()>>,
}

/// The radios' processes. Dropping it ends them all and waits until they are gone.
pub struct Supervisor {
    program: Arc<Program>,
    hardware: Arc<Hardware>,
    times: Times,
    claims: Arc<Claims>,
    owners: Mutex<BTreeMap<String, Owner>>,
}

impl Supervisor {
    /// Runs `program` for each radio, where a driver's name is also its hardware's. Nothing starts before
    /// [`Supervisor::apply`].
    pub fn new(times: Times, program: impl Fn(&Radio) -> Command + Send + Sync + 'static) -> Self {
        Self::with(times, |r| r.driver.clone(), move |r| Ok(program(r)))
    }

    /// The same, where a radio's driver may be for another's hardware or may not be readable.
    pub fn with(times: Times, hardware: impl Fn(&Radio) -> String + Send + Sync + 'static, program: impl Fn(&Radio) -> Result<Command, String> + Send + Sync + 'static) -> Self {
        Self { program: Arc::new(program), hardware: Arc::new(hardware), times, claims: Arc::default(), owners: Mutex::default() }
    }

    /// Makes what runs what is configured. A radio whose process would not differ keeps running.
    pub fn apply(&self, radios: &[Radio]) {
        let mut owners = lock(&self.owners);
        let gone: Vec<_> = owners.keys().filter(|id| !radios.iter().any(|r| r.id == **id)).cloned().collect();
        let left: Vec<_> = gone.iter().filter_map(|id| owners.remove(id)).collect();
        left.iter().for_each(|o| drop(o.tell.send(Order::End)));
        for o in left {
            end(o);
        }
        for radio in radios {
            let owner = owners.entry(radio.id.clone()).or_insert_with(|| self.owner(radio));
            // a tuning kept for the next start, and a job, leave the running radio as it is
            *lock(&owner.start) = radio.start.clone();
            let alike = Radio { start: owner.radio.start.clone(), revision: owner.radio.revision, job: owner.radio.job.clone(), lost: owner.radio.lost.clone(), ..radio.clone() };
            if owner.radio != alike {
                owner.radio = radio.clone();
                let _ = owner.tell.send(Order::Be(Box::new(radio.clone())));
            }
        }
    }

    fn owner(&self, radio: &Radio) -> Owner {
        let (tell, orders) = channel();
        let view = Arc::new(Mutex::new(View::off()));
        let start = Arc::new(Mutex::new(radio.start.clone()));
        let life = Life { start: start.clone(), program: self.program.clone(), hardware: self.hardware.clone(), times: self.times, claims: self.claims.clone(), orders, view: view.clone(), agent: agent(self.times.answer) };
        let first = radio.clone();
        let thread = std::thread::spawn(move || life.run(first));
        Owner { radio: radio.clone(), start, tell, view, thread: Some(thread) }
    }

    /// How the radio fares now; None when it is not configured. It asks the worker nothing: the last look says it.
    pub fn view(&self, id: &str) -> Option<View> {
        lock(&self.owners).get(id).map(|o| lock(&o.view).clone())
    }
}

fn end(mut owner: Owner) {
    if let Some(t) = owner.thread.take() {
        let _ = t.join();
    }
}

/// Every process is gone before the supervisor is.
impl Drop for Supervisor {
    fn drop(&mut self) {
        let all = std::mem::take(&mut *lock(&self.owners));
        all.values().for_each(|o| drop(o.tell.send(Order::End)));
        all.into_values().for_each(end);
    }
}

/// For a radio's own process, on this machine and with its secret: past any proxy of the environment.
fn agent(answer: Duration) -> ureq::Agent {
    ureq::Agent::config_builder().proxy(None).timeout_global(Some(answer)).http_status_as_error(false).build().into()
}

/// 256 bits nobody can guess.
pub fn secret() -> std::io::Result<String> {
    let mut raw = [0; 32];
    std::fs::File::open("/dev/urandom")?.read_exact(&mut raw)?;
    Ok(raw.iter().map(|b| format!("{b:02x}")).collect())
}

/// A worker's process; dropped, it is gone.
struct Running {
    child: Child,
    end: Duration,
    said: Arc<Mutex<String>>,
}
impl Drop for Running {
    fn drop(&mut self) {
        drop(self.child.stdin.take()); // asks it to end
        let until = Instant::now() + self.end;
        while matches!(self.child.try_wait(), Ok(None)) {
            if Instant::now() >= until {
                let _ = self.child.kill();
                let _ = self.child.wait();
                return;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

/// Why an owner stopped with a worker.
enum Left {
    /// A new order; it is the radio to be, or None to end.
    Told(Option<Box<Radio>>),
    Broke(String),
}

struct Life {
    start: Arc<Mutex<Map<String, Value>>>,
    program: Arc<Program>,
    hardware: Arc<Hardware>,
    times: Times,
    claims: Arc<Claims>,
    orders: Receiver<Order>,
    view: Arc<Mutex<View>>,
    agent: ureq::Agent,
}

impl Life {
    fn run(self, mut radio: Radio) {
        let mut pause = self.times.pause.0;
        loop {
            if !radio.enabled {
                *lock(&self.view) = View::off();
                pause = self.times.pause.0;
                match self.told(None) {
                    Some(Some(next)) => radio = next,
                    _ => return,
                }
                continue;
            }
            let began = Instant::now();
            let left = match self.claims.take((self.hardware)(&radio), &radio) {
                Ok(claim) => {
                    let left = self.serve(&radio);
                    drop(claim); // after its process is gone
                    left
                }
                Err(why) => {
                    self.set(Process::Failed, Device::Taken, Some(why));
                    match self.told(Some(self.times.look)) {
                        Some(Some(next)) => radio = next,
                        Some(None) => return,
                        None => {}
                    }
                    continue;
                }
            };
            let next = match left {
                Left::Told(next) => Some(next.map(|radio| *radio)),
                Left::Broke(why) => {
                    if began.elapsed() > self.times.pause.1 {
                        pause = self.times.pause.0; // it had run well
                    }
                    self.set(Process::Failed, Device::Unknown, Some(why));
                    let told = self.told(Some(pause));
                    pause = (pause * 2).min(self.times.pause.1);
                    told
                }
            };
            match next {
                Some(None) => return,
                Some(Some(next)) => {
                    radio = next;
                    pause = self.times.pause.0;
                    lock(&self.view).starts = 0;
                }
                None => {}
            }
        }
    }

    /// The newest order within `wait` (for ever without one): the radio to be, None to end; or no order.
    fn told(&self, wait: Option<Duration>) -> Option<Option<Radio>> {
        let order = match wait {
            None => self.orders.recv().map_err(|_| RecvTimeoutError::Disconnected),
            Some(w) => self.orders.recv_timeout(w),
        };
        let mut newest = match order {
            Ok(Order::Be(r)) => Some(*r),
            Ok(Order::End) | Err(RecvTimeoutError::Disconnected) => None,
            Err(RecvTimeoutError::Timeout) => return None,
        };
        while newest.is_some() {
            match self.orders.try_recv() {
                Ok(Order::Be(r)) => newest = Some(*r),
                Ok(Order::End) => newest = None,
                Err(_) => break,
            }
        }
        Some(newest)
    }

    fn set(&self, process: Process, device: Device, error: Option<String>) {
        let mut v = lock(&self.view);
        (v.process, v.device, v.error, v.way) = (process, device, error, None);
    }

    /// One worker from its start to its end.
    fn serve(&self, radio: &Radio) -> Left {
        lock(&self.view).starts += 1;
        self.set(Process::Starting, Device::Unknown, None);
        let (secret, mut run, port) = match self.start(radio) {
            Ok(all) => all,
            Err(why) => return Left::Broke(why),
        };
        let until = Instant::now() + self.times.start;
        let port = loop {
            // short waits, so an order to stop is heard while it starts
            match port.recv_timeout(Duration::from_millis(20)) {
                Ok(Ok(port)) => break port,
                Ok(Err(line)) => return Left::Broke(format!("the worker said {line:?} where its port was due")),
                Err(RecvTimeoutError::Disconnected) => return Left::Broke(ended(&mut run)),
                Err(RecvTimeoutError::Timeout) if Instant::now() >= until => return Left::Broke("the worker did not say its port in time".into()),
                Err(RecvTimeoutError::Timeout) => {}
            }
            if let Some(told) = self.told(Some(Duration::ZERO)) {
                return Left::Told(told.map(Box::new));
            }
        };
        let way = Way { base: format!("http://127.0.0.1:{port}"), secret };
        // before anybody reaches it: a worker that starts again would be back at its driver's defaults
        let first = lock(&self.start).clone();
        let mut lacking = None;
        if !first.is_empty() {
            if let Err(why) = self.ask(&way, "/api/tune", Some(&Value::Object(first.clone()))) {
                // the receive profile it was kept with is gone, or takes those values no more: the rest of
                // its tuning still holds, and it says what it lacks for as long as that start is kept
                let rest: Map<String, Value> = first.iter().filter(|(k, _)| !["profile", "parameters", "mode", "width"].contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
                if !(first.contains_key("profile") || first.contains_key("mode")) || self.ask(&way, "/api/tune", Some(&Value::Object(rest))).is_err() {
                    return Left::Broke(format!("its start-up tuning was refused: {why}"));
                }
                lacking = Some((first, format!("it started without the receiver it was kept with: {why}")));
            }
        }
        let mut deaf = 0;
        loop {
            match self.ask(&way, "/healthz", None) {
                Ok(h) => {
                    deaf = 0;
                    let error = h["error"].as_str().map(str::to_owned);
                    let device = match (&error, h["streaming"] == true) {
                        (_, true) => Device::Streaming,
                        (Some(_), _) => Device::Failing,
                        _ => Device::Idle,
                    };
                    let lacks = lacking.as_ref().filter(|(start, _)| *start == *lock(&self.start)).map(|(_, why)| why.clone());
                    let mut v = lock(&self.view);
                    (v.process, v.device, v.error) = (Process::Up, device, error.or(lacks));
                    v.way.get_or_insert_with(|| way.clone());
                }
                Err(why) => {
                    deaf += 1;
                    if !matches!(run.child.try_wait(), Ok(None)) {
                        return Left::Broke(ended(&mut run));
                    }
                    if deaf == DEAF {
                        return Left::Broke(format!("the worker does not answer: {why}"));
                    }
                }
            }
            if let Some(told) = self.told(Some(self.times.look)) {
                return Left::Told(told.map(Box::new));
            }
        }
    }

    #[allow(clippy::type_complexity)]
    fn start(&self, radio: &Radio) -> Result<(String, Running, Receiver<Result<u16, String>>), String> {
        let secret = secret().map_err(|e| format!("no secret for the worker: {e}"))?;
        let mut command = (self.program)(radio)?;
        let mut child = command.env(SECRET_ENV, &secret).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
            .spawn().map_err(|e| format!("{:?} does not start: {e}", command.get_program()))?;
        let (out, err) = (child.stdout.take().expect("piped"), child.stderr.take().expect("piped"));
        let (tell, port) = channel();
        std::thread::spawn(move || {
            let mut lines = BufReader::new(out);
            let mut line = String::new();
            if lines.by_ref().take(4096).read_line(&mut line).is_ok_and(|n| n > 0) {
                let said: Value = serde_json::from_str(&line).unwrap_or_default();
                let port = said["port"].as_u64().and_then(|p| u16::try_from(p).ok()).filter(|p| *p > 0 && said["waveglass"] == ANNOUNCED);
                let _ = tell.send(port.ok_or_else(|| line.trim().chars().take(200).collect()));
            }
            drop(tell);
            let _ = std::io::copy(&mut lines, &mut std::io::sink()); // a full pipe would stop the worker
        });
        let said = Arc::new(Mutex::new(String::new()));
        let keep = said.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(err).split(b'\n').map_while(Result::ok) {
                let line = String::from_utf8_lossy(&line);
                crate::complain!("{line}"); // the server's log is the worker's too
                let mut kept = lock(&keep);
                *kept += &format!("{}\n", line.trim_end());
                if let Some(cut) = kept.len().checked_sub(SAID_MAX) {
                    let at = (cut..=kept.len()).find(|i| kept.is_char_boundary(*i)).unwrap_or(0);
                    kept.drain(..at);
                }
            }
        });
        Ok((secret, Running { child, end: self.times.end, said }, port))
    }

    fn ask(&self, way: &Way, path: &str, body: Option<&Value>) -> Result<Value, String> {
        let url = format!("{}{path}", way.base);
        let sent = match body {
            None => self.agent.get(&url).header(SECRET_HEADER, &way.secret).call(),
            Some(b) => self.agent.post(&url).header(SECRET_HEADER, &way.secret).header("Content-Type", "application/json").send(b.to_string()),
        };
        let mut answer = sent.map_err(|e| e.to_string())?;
        let said: Value = answer.body_mut().read_to_string().ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        match answer.status().as_u16() {
            200 => Ok(said),
            n => Err(said["error"].as_str().map_or_else(|| format!("status {n}"), str::to_owned)),
        }
    }
}

/// How a worker ended, with its last line.
fn ended(run: &mut Running) -> String {
    let until = Instant::now() + run.end;
    let status = loop {
        match run.child.try_wait() {
            Ok(Some(s)) => break s.to_string(),
            Ok(None) if Instant::now() < until => std::thread::sleep(Duration::from_millis(10)),
            _ => break "its output closed".into(),
        }
    };
    std::thread::sleep(Duration::from_millis(20)); // its last words are on their way
    let said = lock(&run.said).lines().last().unwrap_or_default().to_owned();
    if said.is_empty() { format!("the worker ended: {status}") } else { format!("the worker ended ({status}): {said}") }
}
