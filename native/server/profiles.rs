//! The receive profiles of this server: the shipped ones and one's own packages, `<state>/profiles/*.rhai`
//! (ADR 0026). A package gets in whole, with everything else that is installed still holding, or not at all.
use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::Value;
use waveglass_profile::{shipped, Profile, Refusal, Registry};
use waveglass_rhai::profile::registry;

/// Where a worker finds the packages.
pub const DIR_ENV: &str = "WAVEGLASS_PROFILES";
/// Where a worker finds the name of whose they are.
pub const AUTHORITY_ENV: &str = "WAVEGLASS_AUTHORITY";

/// One's own packages by their file.
pub type Own = BTreeMap<String, String>;

/// The folder of one's own packages, and the name of this server they are known by.
pub struct Profiles {
    dir: PathBuf,
    authority: String,
}
impl Profiles {
    /// `dir` may not exist. The authority is a name made once and kept beside the packages, so that who
    /// reads two servers can tell equal revisions of different ones apart.
    pub fn open(dir: PathBuf) -> io::Result<Self> {
        std::fs::create_dir_all(&dir)?;
        let kept = dir.join("authority");
        let authority = match std::fs::read_to_string(&kept) {
            Ok(name) if !name.trim().is_empty() => name.trim().to_owned(),
            _ => {
                let name = format!("server-{}", &crate::supervisor::secret()?[..12]);
                std::fs::write(&kept, &name)?;
                name
            }
        };
        Ok(Self { dir, authority })
    }
    /// The same packages, read by a worker of theirs.
    pub fn at(dir: &Path, authority: &str) -> Self {
        Self { dir: dir.into(), authority: authority.into() }
    }
    /// The folder.
    pub fn dir(&self) -> &Path { &self.dir }
    /// The name of this server, `server-` and twelve digits unless it was given another.
    pub fn authority(&self) -> &str { &self.authority }

    /// The packages as they lie in the folder now; a file that cannot be read is left out.
    pub fn own(&self) -> Own {
        let files = std::fs::read_dir(&self.dir).into_iter().flatten().flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|x| x == "rhai"));
        files.filter_map(|p| Some((p.file_name()?.to_str()?.to_owned(), std::fs::read_to_string(&p).ok()?))).collect()
    }
    /// What is installed, and what of it was left out because it no longer holds: a server starts with the rest.
    pub fn read(&self) -> (Registry, Vec<Refusal>) {
        let (mut own, mut out) = (self.own(), Vec::new());
        loop {
            match self.made(&own) {
                Ok(r) => return (r, out),
                Err(wrong) => {
                    let before = own.len();
                    wrong.iter().for_each(|w| { own.remove(&w.entity); });
                    // too many of them is no one file's fault: the last goes
                    let gone = own.len() < before || own.pop_last().is_some();
                    assert!(gone, "the shipped profiles hold by themselves");
                    out.extend(wrong);
                }
            }
        }
    }
    /// The shipped profiles with `own` beside them, or all that is wrong with that.
    pub fn made(&self, own: &Own) -> Result<Registry, Vec<Refusal>> {
        registry(&self.authority, &shipped(), own)
    }
    /// The packages with `source` among them, in place of an older one of its id; and the file it is kept in.
    /// One that decides by expressions of its own gets in only when who sends it has `accepted` them.
    pub fn with(&self, source: &str, accepted: bool) -> Result<(Own, String), Vec<Refusal>> {
        let made = self.made(&Own::from([("package".into(), source.into())]))?;
        // the shipped ones have ids of their own, so the one that came from here is this one
        let new = made.profiles().find(|p| p.origin == self.authority);
        let id = new.map(|p| p.id.clone()).unwrap_or_default();
        if let Some(p) = new.filter(|p| !accepted && !p.rules.is_empty()) {
            return Err(vec![carries(p)]);
        }
        let (mut own, file) = (self.own(), format!("{id}.rhai"));
        own.insert(file.clone(), source.into());
        self.made(&own)?;
        Ok((own, file))
    }
    /// The packages without the one of `id`.
    pub fn without(&self, id: &str) -> Result<(Own, String), Vec<Refusal>> {
        let (mut own, file) = (self.own(), format!("{id}.rhai"));
        if own.remove(&file).is_none() {
            return Err(vec![Refusal::new("unknown_profile", id, "id", id.into(), format!("no package {id:?} is installed here"), "A shipped profile cannot be removed.")]);
        }
        Ok((own, file))
    }
    /// One file as `own` has it: written beside and put in its place at once, or gone.
    pub fn keep(&self, own: &Own, file: &str) -> io::Result<()> {
        let at = self.dir.join(file);
        match own.get(file) {
            Some(source) => {
                let new = at.with_extension("new");
                std::fs::write(&new, source)?;
                std::fs::rename(new, at)
            }
            None => std::fs::remove_file(at),
        }
    }
}
/// A profile whose expressions somebody has to see first: they are the refusal's value.
fn carries(p: &Profile) -> Refusal {
    let what = p.rules.keys().cloned().collect::<Vec<_>>().join(", ");
    Refusal::new("carries_rules", &p.id, "rules", serde_json::json!(p.rules), format!("it decides by expressions of its own: {what}"), "Read them, then send it again with accept_rules: true.")
}
/// Refusals as an answer carries them.
pub fn told(refusals: &[Refusal]) -> Value {
    serde_json::json!({ "error": refusals.iter().map(|r| r.message.as_str()).collect::<Vec<_>>().join("; "), "refusals": refusals })
}
