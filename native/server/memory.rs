//! What each radio has shown, remembered by the server over days and restarts (native/survey). It is
//! filled by the frames somebody watches anyway: it opens no radio and tunes none.
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};
use waveglass_survey::Survey;

/// How often a memory that changed is written: a server that is killed loses at most this much.
pub const SAVE: Duration = Duration::from_secs(60);
/// The same frame comes once in each stream of a radio. An older one than this is no copy: the clock was set.
const COPIES_S: f64 = 5.0;

struct Kept {
    survey: Survey,
    /// When it began, and the newest frame, in seconds since 1970.
    since: f64,
    newest: f64,
    changed: bool,
    saved: Instant,
}
pub struct Memory {
    folder: PathBuf,
    bands: Value,
    every: Duration,
    radios: Mutex<BTreeMap<String, Arc<Mutex<Kept>>>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}
fn unix() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |t| t.as_secs_f64())
}

impl Memory {
    /// Kept in `folder`, a file for each radio, written every `every`. `bands` is server/bands.json.
    pub fn new(folder: PathBuf, bands: Value, every: Duration) -> Self {
        Self { folder, bands, every, radios: Mutex::default() }
    }
    fn file(&self, id: &str) -> PathBuf {
        self.folder.join(format!("{id}.json"))
    }

    /// A file that does not hold is set aside, not lost, and the memory begins anew.
    fn load(&self, id: &str) -> Kept {
        let (path, now) = (self.file(id), unix());
        let fresh = |survey, since| Kept { survey, since, newest: 0.0, changed: false, saved: Instant::now() };
        let Ok(raw) = std::fs::read(&path) else { return fresh(Survey::new(&self.bands), now) };
        let held = serde_json::from_slice::<Value>(&raw).map_err(|e| e.to_string())
            .and_then(|v| Ok((Survey::restore(&self.bands, &v, now)?, v["since"].as_f64().unwrap_or(now))));
        held.map(|(survey, since)| fresh(survey, since)).unwrap_or_else(|why| {
            let aside = path.with_extension(format!("broken-{}", now as u64));
            let _ = std::fs::rename(&path, &aside);
            eprintln!("waveglass: the memory of {id} begins anew, the old one is {}: {why}", aside.display());
            fresh(Survey::new(&self.bands), now)
        })
    }
    fn of(&self, id: &str) -> Arc<Mutex<Kept>> {
        lock(&self.radios).entry(id.to_owned()).or_insert_with(|| Arc::new(Mutex::new(self.load(id)))).clone()
    }

    /// Takes an event of the radio's stream of frames.
    pub fn see(&self, id: &str, event: &[u8]) {
        let frame = event.strip_prefix(b"data: ").and_then(|f| serde_json::from_slice::<Value>(f).ok());
        let Some((f, t)) = frame.and_then(|f| { let t = f["t"].as_f64()?; Some((f, t)) }) else { return };
        let one = self.of(id);
        let mut k = lock(&one);
        if f["between"] == true || (k.newest - COPIES_S..=k.newest).contains(&t) {
            return;
        }
        k.survey.see(&f, unix());
        (k.newest, k.changed) = (t, true);
        if k.saved.elapsed() >= self.every {
            self.save(id, &mut k);
        }
    }

    fn save(&self, id: &str, k: &mut Kept) {
        let mut all = k.survey.save();
        all["since"] = json!(k.since);
        let (path, part) = (self.file(id), self.folder.join(format!("{id}.part")));
        let wrote = std::fs::create_dir_all(&self.folder).and_then(|()| std::fs::write(&part, all.to_string())).and_then(|()| std::fs::rename(&part, &path));
        if let Err(e) = wrote {
            eprintln!("waveglass: the memory of {id} is not kept: {}: {e}", path.display());
        }
        (k.changed, k.saved) = (false, Instant::now());
    }

    /// The answer to a question of native/survey, and since when this radio is remembered.
    pub fn answer(&self, id: &str, question: &str, asked: &Map<String, Value>) -> Result<Value, String> {
        let one = self.of(id);
        let mut k = lock(&one);
        let now = unix();
        let mut told = k.survey.recall(question, asked, now)?;
        told["bridge"] = json!(id);
        told["since_ago_s"] = json!((now - k.since).max(0.0).round());
        Ok(told)
    }

    /// A radio that was removed leaves nothing behind.
    pub fn forget(&self, id: &str) {
        lock(&self.radios).remove(id);
        let _ = std::fs::remove_file(self.file(id));
    }
}
/// A server that ends in order keeps everything.
impl Drop for Memory {
    fn drop(&mut self) {
        for (id, one) in std::mem::take(&mut *lock(&self.radios)) {
            let mut k = lock(&one);
            if k.changed {
                self.save(&id, &mut k);
            }
        }
    }
}
