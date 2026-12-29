//! What a listener chose, changed by a request: the one place where a server's radio, a radio on USB and
//! the page's simulator learn what a request for a receiver comes to.
use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use crate::{Plan, Profile, Refusal, Registry, Request};

/// The parameters older than profiles: taken and answered beside `parameters`, whatever is received.
const OLD: [&str; 4] = ["width", "deemph", "blend", "stereo"];
/// The keys of a request that are a listener's choice; the rest is the radio's.
pub fn chooses(key: &str) -> bool {
    matches!(key, "mode" | "profile" | "parameters") || OLD.contains(&key)
}

/// Why a request is not taken: in words, and for a program where a profile is what refuses.
#[derive(Clone, Debug, PartialEq)]
pub struct Wrong {
    /// What of the request it is about, by its key, and by the name inside where there is one: `gains.lna`. Empty
    /// where it is about no one key.
    pub field: String,
    pub why: String,
    pub refusals: Vec<Refusal>,
}
impl<T: Into<String>> From<T> for Wrong {
    fn from(why: T) -> Self {
        Self { field: String::new(), why: why.into(), refusals: Vec::new() }
    }
}
impl Wrong {
    /// The same about this field.
    pub fn at(self, field: impl Into<String>) -> Self {
        Self { field: field.into(), ..self }
    }
    pub fn of(refusals: Vec<Refusal>) -> Self {
        Self { field: String::new(), why: refusals.iter().map(|r| r.message.as_str()).collect::<Vec<_>>().join("; "), refusals }
    }
}

/// A profile and what was changed of it; a switch or a choice outlives the profile it was made in.
#[derive(Clone, Debug, Default, PartialEq, Deserialize, Serialize)]
pub struct Choice {
    pub profile: String,
    #[serde(default)]
    pub wishes: BTreeMap<String, Value>,
    /// The same as they were asked for, before each was brought to a step: told in the plan, never run by.
    #[serde(default)]
    pub words: BTreeMap<String, Value>,
    /// Those the last request named; the others were kept from an earlier one.
    #[serde(default)]
    pub asked: BTreeSet<String>,
}
/// Where it is received: the samples, the channel's distance from their centre, and who receives.
#[derive(Clone, Copy, Debug)]
pub struct Place<'a> {
    pub rate: u32,
    pub offset: i64,
    pub target: &'a str,
}

impl Registry {
    /// What a radio starts with: the first profile offered, as it is.
    pub fn first(&self) -> Choice {
        Choice { profile: self.offered().first().map(|p| p.id.clone()).unwrap_or_default(), ..Choice::default() }
    }
    /// `now` with what `update` asks for, all of it or nothing.
    pub fn choose(&self, now: &Choice, update: &Map<String, Value>) -> Result<Choice, Wrong> {
        let mut to: Option<&Profile> = None;
        for key in ["mode", "profile"] {
            let Some(name) = update.get(key) else { continue };
            let p = self.profile(name.as_str().unwrap_or_default()).map_err(|e| {
                let names = self.offered().iter().map(|p| if key == "mode" { p.mode() } else { &p.id }).collect::<Vec<_>>().join(", ");
                Wrong { field: key.into(), why: format!("{key} must be one of {names}"), refusals: vec![e] }
            })?;
            if to.is_some_and(|q| q.id != p.id) {
                return Err("mode and profile name two different profiles: send one of them".into());
            }
            to = Some(p);
        }
        let to = match to {
            Some(p) => p,
            None => self.profile(&now.profile).map_err(|e| Wrong::of(vec![e]))?,
        };
        let mut next = Choice { profile: to.id.clone(), wishes: now.wishes.clone(), words: now.words.clone(), asked: BTreeSet::new() };
        if to.id != now.profile {
            // another profile's width means nothing here: only a choice that fits it goes along. A station of
            // symbols keeps its symbol rate while one table after another is tried on it.
            let tables = to.table.is_some() && self.profile(&now.profile).is_ok_and(|p| p.table.is_some());
            next.wishes.retain(|k, v| self.parameter(k).is_some_and(|p| tables || p.range().is_none()) && to.parameters.get(k).is_none_or(|p| p.take(v).is_ok()));
        }
        let none = Map::new();
        let own = match update.get("parameters") {
            None => &none,
            Some(v) => v.as_object().ok_or_else(|| Wrong::from("parameters must be an object".to_owned()).at("parameters"))?,
        };
        let old = OLD.iter().filter_map(|k| Some(((*k).to_owned(), update.get(*k)?, false)));
        for (name, value, strict) in old.chain(own.iter().map(|(k, v)| (k.clone(), v, true))) {
            // one the profile has not is kept for a later one, so whichever block takes it will do
            let elsewhere = || self.blocks.values().filter_map(|b| b.parameters.get(&name)).find(|p| p.take(value).is_ok()).or_else(|| self.parameter(&name));
            let spec = to.parameters.get(&name).or_else(|| if strict { None } else { elsewhere() });
            let no = |code, message: String, remedy: &str| Wrong::of(vec![Refusal::new(code, &to.id, &name, value.clone(), message, remedy)])
                .at(if strict { format!("parameters.{name}") } else { name.clone() });
            let spec = spec.ok_or_else(|| no("unknown_parameter", format!("{} has no parameter {name}", to.label), "Ask for its parameters first."))?;
            let taken = spec.take(value).map_err(|why| no("bad_value", format!("{name} {why}"), "Choose a value it takes."))?;
            next.asked.insert(name.clone());
            next.words.insert(name.clone(), value.clone());
            next.wishes.insert(name, taken);
        }
        Ok(next)
    }
    /// The plan of a choice there, or why it cannot run.
    pub fn plan(&self, of: &Choice, at: Place) -> Result<Plan, Wrong> {
        let its = &self.profile(&of.profile).map_err(|e| Wrong::of(vec![e]))?.parameters;
        let (parameters, saved) = of.wishes.iter().filter(|(k, _)| its.contains_key(*k)).map(|(k, v)| (k.clone(), v.clone())).partition(|(k, _)| of.asked.contains(k));
        let mut plan = self.resolve(&Request { profile: of.profile.clone(), parameters, saved, rate: at.rate, offset: at.offset, target: at.target.into() }).map_err(Wrong::of)?;
        for (name, p) in plan.parameters.iter_mut().filter(|(_, p)| p.origin != "profile") {
            p.requested = of.words.get(name).unwrap_or(&p.requested).clone();
        }
        Ok(plan)
    }
    /// A choice as a radio's API answers it: the profile with its parameters, and the older form.
    pub fn told(&self, of: &Choice, plan: &Plan) -> Map<String, Value> {
        let mode = self.profile(&of.profile).map_or(of.profile.as_str(), Profile::mode);
        let own: Map<_, _> = plan.parameters.iter().map(|(k, p)| (k.clone(), p.value.clone())).collect();
        let mut said = Map::from_iter([("mode".to_owned(), json!(mode)), ("profile".into(), json!(of.profile))]);
        for name in OLD {
            let kept = || Some(of.wishes.get(name).cloned().unwrap_or(self.parameter(name).filter(|p| p.range().is_none())?.default.clone()));
            said.insert(name.into(), own.get(name).cloned().or_else(kept).unwrap_or_default());
        }
        said.insert("parameters".into(), own.into());
        said
    }
}

// only in the page's own module: every wasm this crate is part of would export it otherwise
#[cfg(feature = "page")]
json_abi::exports!(wg_profiles => call);

/// One question of a page, in JSON; `own` are its packages' records by their file, beside the shipped ones:
///   { op: "registry", authority, own }                              everything that can be received
///   { op: "choose", authority, own, now?, update, rate, offset }    the choice after a request, its plan, and how it is told
pub fn call(text: &str) -> Value {
    #[derive(Deserialize)]
    struct Asked {
        op: String,
        #[serde(default)]
        authority: String,
        #[serde(default)]
        own: BTreeMap<String, Value>,
        now: Option<Choice>,
        #[serde(default)]
        update: Map<String, Value>,
        #[serde(default)]
        rate: u32,
        #[serde(default)]
        offset: i64,
    }
    let answer = || -> Result<Value, Wrong> {
        let q: Asked = serde_json::from_str(text).map_err(|e| e.to_string())?;
        let all = Registry::with(&q.authority, q.own.into_iter().map(|(file, r)| (file, Ok(r)))).map_err(Wrong::of)?;
        match q.op.as_str() {
            "registry" => Ok(all.shown()),
            "choose" => {
                let choice = all.choose(&q.now.unwrap_or_else(|| all.first()), &q.update)?;
                let plan = all.plan(&choice, Place { rate: q.rate, offset: q.offset, target: "wasm" })?;
                Ok(json!({ "told": all.told(&choice, &plan), "choice": choice, "plan": plan }))
            }
            op => Err(format!("no operation {op:?}").into()),
        }
    };
    answer().map_or_else(|no| json!({ "error": no.why, "refusals": no.refusals }), |v| json!({ "ok": v }))
}
