//! Receive profiles (ADR 0026): what may be composed of the executable blocks, a registry of what is
//! installed, and the plan a request comes to. The server, the radio and the page ask this one place.
use std::collections::{BTreeMap, BTreeSet};

pub mod carrier;
pub mod choice;

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

/// The form of a package's record, and the blocks and functions it may count on.
pub const SCHEMA: u32 = 1;
pub const HOST: u32 = 1;
const MAX_PROFILES: usize = 512;
const MAX_NODES: usize = 16;
/// Ids only the shipped profiles may take.
const OURS: &str = "waveglass.";
/// Where every composition begins: the radio's own samples.
const SOURCE: &str = "source";
/// How much of its rate a radio's own filter leaves usable, percent either side of the centre.
const USABLE: i64 = 45;

/// Why something is refused: what a program branches on, and what a person reads.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Refusal {
    pub code: &'static str,
    /// The profile, block or file it is about.
    pub entity: String,
    /// The field inside it, dotted; empty for the whole.
    pub field: String,
    pub value: Value,
    pub message: String,
    pub remedy: String,
}
impl Refusal {
    pub fn new(code: &'static str, entity: &str, field: &str, value: Value, message: String, remedy: &str) -> Self {
        Self { code, entity: entity.into(), field: field.into(), value, message, remedy: remedy.into() }
    }
}
type Refused<T> = Result<T, Vec<Refusal>>;

/// A stream at a port. Without a rate it is a reading, not a stream of samples.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Port {
    pub domain: String,
    pub format: String,
    pub channels: Vec<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exactly: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub multiple_of: Option<u32>,
}
impl Port {
    /// Why what leaves `from` cannot enter here (proofs/Waveglass/Profile.lean); a rate is never relabelled.
    pub fn refuses(&self, from: &Port) -> Option<String> {
        if (&self.domain, &self.format) != (&from.domain, &from.format) {
            return Some(format!("takes {} as {}, not {} as {}", self.domain, self.format, from.domain, from.format));
        }
        if let Some(n) = from.channels.iter().find(|n| !self.channels.contains(n)) {
            return Some(format!("does not take {n} channel(s)"));
        }
        let fits = match (self.exactly, self.multiple_of) {
            (Some(rate), _) => from.exactly == Some(rate),
            (None, Some(m)) => from.exactly.or(from.multiple_of).is_some_and(|r| r % m == 0),
            (None, None) => true,
        };
        (!fits).then(|| format!("takes {}, and nothing between converts the rate", self.rate()))
    }
    fn rate(&self) -> String {
        self.exactly.map_or_else(|| format!("a multiple of {} samples a second", self.multiple_of.unwrap_or(1)), |r| format!("{r} samples a second"))
    }
}

/// A number on a step within a range, one of a few numbers, or a switch.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Parameter {
    pub label: String,
    #[serde(default)]
    pub help: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub step: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub values: Option<Vec<i64>>,
    /// How many of these whole numbers make one of the kernel's own; none where they are the same.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub per: Option<u32>,
    pub default: Value,
}
/// A whole number, also when it is written 5000.0 or, in a form, "5000".
fn whole(v: &Value) -> Option<i64> {
    let f = v.as_f64().or_else(|| v.as_str()?.trim().parse().ok())?;
    (f.is_finite() && f.abs() < 9e15).then(|| f.round() as i64)
}
/// `value` on the step nearest to it (proofs/Waveglass/Width.lean).
pub fn on_step(value: i64, step: i64) -> i64 {
    (value + step / 2) / step * step
}
impl Profile {
    /// The name older clients know it by, or its id.
    pub fn mode(&self) -> &str {
        self.aliases.first().unwrap_or(&self.id)
    }
}
impl Parameter {
    pub fn range(&self) -> Option<(i64, i64, i64)> {
        Some((self.min?, self.max?, self.step?))
    }
    /// `value` as it takes effect, or what it may be.
    pub fn take(&self, value: &Value) -> Result<Value, String> {
        let unit = self.unit.as_ref().map(|u| format!(" {u}")).unwrap_or_default();
        if let Some(all) = &self.values {
            let listed = || all.iter().map(i64::to_string).collect::<Vec<_>>().join(", ");
            return whole(value).filter(|n| all.contains(n)).map(Value::from).ok_or_else(|| format!("must be one of {}{unit}", listed()));
        }
        if let Some((min, max, step)) = self.range() {
            let n = whole(value).filter(|n| (min..=max).contains(n)).ok_or_else(|| format!("must be {min}..{max}{unit}"))?;
            return Ok(on_step(n, step).into());
        }
        value.as_bool().map(Value::from).ok_or_else(|| "must be true or false".into())
    }
    /// The parameter with what a profile says of it: a part of its range, another default.
    fn narrowed(&self, by: &Map<String, Value>) -> Result<Self, (String, String)> {
        let mut p = self.clone();
        for (key, v) in by {
            let bad = |why: String| (key.clone(), why);
            let number = || whole(v).ok_or_else(|| bad("must be a whole number".into()));
            match (key.as_str(), self.range(), &self.values) {
                ("label" | "help", ..) => {
                    let text = v.as_str().ok_or_else(|| bad("must be text".into()))?.to_owned();
                    if key == "label" { p.label = text } else { p.help = text }
                }
                ("default", ..) => p.default = v.clone(),
                ("min", Some((min, max, _)), _) => p.min = Some(number()?).filter(|n| (min..=max).contains(n)).map(Some).ok_or_else(|| bad(format!("must lie within the block's {min}..{max}")))?,
                ("max", Some((min, max, _)), _) => p.max = Some(number()?).filter(|n| (min..=max).contains(n)).map(Some).ok_or_else(|| bad(format!("must lie within the block's {min}..{max}")))?,
                ("step", Some((_, _, step)), _) => p.step = Some(number()?).filter(|n| *n > 0 && n % step == 0).map(Some).ok_or_else(|| bad(format!("must be a multiple of the block's step, {step}")))?,
                ("values", _, Some(all)) => {
                    let some: Option<Vec<i64>> = v.as_array().and_then(|a| a.iter().map(whole).collect());
                    p.values = Some(some.filter(|s| !s.is_empty() && s.iter().all(|n| all.contains(n))).ok_or_else(|| bad(format!("must be some of the block's {all:?}")))?);
                }
                _ => return Err(bad("is nothing a profile may say of this parameter".into())),
            }
        }
        p.sound().map_err(|why| ("default".into(), why))?;
        Ok(p)
    }
    /// Its ends lie on its step and its default needs no rounding.
    fn sound(&self) -> Result<(), String> {
        if let Some((min, max, step)) = self.range() {
            if step <= 0 || min < 0 || min > max || min % step != 0 || max % step != 0 {
                return Err(format!("{min}..{max} in steps of {step} is no range: its ends are whole steps"));
            }
        }
        let taken = self.take(&self.default)?;
        if self.default.is_boolean() || whole(&self.default) == taken.as_i64() { Ok(()) } else { Err(format!("{} is not on the step", self.default)) }
    }
}

/// How far from its carrier a receiver must have the band for itself.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Guard {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub half_of: Option<String>,
    pub beyond: i64,
}
/// Which half of an AM signal is received; without one the channel lies on both sides of the dial.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Side { Upper, Lower }
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Block {
    pub id: String,
    pub version: String,
    pub label: String,
    pub about: String,
    pub opaque: bool,
    pub targets: Vec<String>,
    pub input: Port,
    pub outputs: BTreeMap<String, Port>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub guard: Option<Guard>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side: Option<Side>,
    /// Where the points of a receiver of symbols lie when nothing disturbs them: I and Q in thousandths
    /// of the signal's mean level.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub table: Option<Vec<[i32; 2]>>,
    pub parameters: BTreeMap<String, Parameter>,
}
/// What a composition is built of: the samples it begins with and the blocks there are.
#[derive(Clone, Debug, Deserialize)]
pub struct Contracts {
    pub source: Port,
    pub blocks: Vec<Block>,
}
/// The contracts of what is compiled in: those written here, and those native/examples/blocks.rs reads
/// from algoglyph's list.
pub fn contracts() -> Contracts {
    let mut c: Contracts = serde_json::from_str(include_str!("blocks.json")).expect("blocks.json holds to its form");
    c.blocks.extend(serde_json::from_str::<Vec<Block>>(include_str!("live.json")).expect("live.json holds to its form"));
    c
}
/// The blocks compiled in.
pub fn blocks() -> Vec<Block> {
    contracts().blocks
}

/// The records of the shipped profiles by their file, as `node scripts/profiles.mjs` wrote them.
pub fn shipped() -> Map<String, Value> {
    let all: Value = serde_json::from_str(include_str!("../../server/profiles.json")).expect("profiles.json is JSON");
    all["profiles"].as_object().cloned().unwrap_or_default()
}

/// One block of a composition and the output it reads: `source`, or `<node>.<output>`.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Node {
    pub block: String,
    #[serde(default = "source")]
    pub from: String,
}
fn source() -> String {
    SOURCE.into()
}
/// What a view is made of beside its controls, which come from the parameters.
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Presentation {
    /// The dial moves by this many Hz.
    pub step: i64,
    /// Seconds a scan stays on a signal that never stops.
    pub stay: u32,
    /// How wide such a signal is on the air, Hz: what a scan and a picture take for one. The receiver's own
    /// filter is another thing, its parameter `width`.
    pub occupied: u32,
    /// This near the centre a radio's own spike disturbs it, Hz.
    pub dc_guard: u32,
    #[serde(default)]
    pub quick: Option<u32>,
}
/// A package's record.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Manifest {
    #[serde(rename = "schema")]
    _schema: u32,
    #[serde(rename = "host")]
    _host: u32,
    id: String,
    version: String,
    label: String,
    short: String,
    about: String,
    group: Vec<String>,
    #[serde(default)]
    aliases: Vec<String>,
    compose: BTreeMap<String, Node>,
    #[serde(default)]
    parameters: BTreeMap<String, Map<String, Value>>,
    #[serde(default)]
    rules: BTreeMap<String, String>,
    presentation: Presentation,
}
/// A profile that holds: every block is there, every link fits.
#[derive(Clone, Debug, Serialize)]
pub struct Profile {
    pub id: String,
    pub version: String,
    /// Where it came from: `shipped`, or the authority that installed it.
    pub origin: String,
    pub label: String,
    pub short: String,
    pub about: String,
    pub group: Vec<String>,
    pub aliases: Vec<String>,
    pub compose: BTreeMap<String, Node>,
    /// The nodes in the order they run.
    pub order: Vec<String>,
    pub parameters: BTreeMap<String, Parameter>,
    /// The domains that leave it: `audio`, `station`, `spectrum`...
    pub gives: Vec<String>,
    /// The side of the dial its receiver listens on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub side: Option<Side>,
    /// Where its points lie when nothing disturbs them ([`Block::table`]).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub table: Option<Vec<[i32; 2]>>,
    /// Expressions in the place of decisions, by the decision's name; native/rhai/rules.rs holds them to
    /// their form and asks them.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub rules: BTreeMap<String, String>,
    pub presentation: Presentation,
}

/// One package as it was read: its record, or a refusal of the interpreter's.
pub struct Package {
    pub origin: String,
    pub file: String,
    pub record: Result<Value, Refusal>,
}

fn named(id: &str) -> bool {
    let part = |p: &str| !p.is_empty() && p.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') && !p.starts_with('-') && !p.ends_with('-');
    let parts: Vec<&str> = id.split('.').collect();
    id.len() <= 128 && parts.len() >= 3 && parts[1] == "profile" && parts.into_iter().all(part)
}
fn versioned(v: &str) -> bool {
    let parts: Vec<&str> = v.split('.').collect();
    parts.len() == 3 && parts.iter().all(|p| p.parse::<u32>().is_ok_and(|n| n.to_string() == **p))
}

/// What is installed, whole and checked; a change makes another one.
#[derive(Clone, Debug)]
pub struct Registry {
    authority: String,
    revision: String,
    source: Port,
    blocks: BTreeMap<String, Block>,
    profiles: BTreeMap<String, Profile>,
    aliases: BTreeMap<String, String>,
}

/// 64-bit FNV-1a: a name for the content, not a guard against somebody.
fn fingerprint(text: &str) -> String {
    format!("{:016x}", text.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)))
}

impl Registry {
    /// Everything of `packages`, or everything that is wrong with them: never a part.
    pub fn new(authority: &str, packages: Vec<Package>) -> Refused<Self> {
        Self::on(contracts(), authority, packages)
    }
    /// The same on other contracts.
    pub fn on(known: Contracts, authority: &str, packages: Vec<Package>) -> Refused<Self> {
        let mut r = Self {
            authority: authority.into(), revision: String::new(), source: known.source,
            blocks: known.blocks.into_iter().map(|b| (b.id.clone(), b)).collect(), profiles: BTreeMap::new(), aliases: BTreeMap::new(),
        };
        let mut wrong = Vec::new();
        if packages.len() > MAX_PROFILES {
            wrong.push(Refusal::new("too_many", authority, "", packages.len().into(), format!("{} packages, more than {MAX_PROFILES}", packages.len()), "Remove some."));
            return Err(wrong);
        }
        let mut names: BTreeMap<String, String> = BTreeMap::new();
        for p in packages {
            let (file, read) = (p.file.clone(), p.record.map_err(|e| vec![e]).and_then(|v| r.read(&p.origin, &p.file, v)));
            let profile = match read { Ok(profile) => profile, Err(e) => { wrong.extend(e); continue } };
            for name in std::iter::once(&profile.id).chain(&profile.aliases) {
                if let Some(first) = names.insert(name.clone(), file.clone()) {
                    wrong.push(Refusal::new("name_taken", &file, "id", name.clone().into(), format!("{name} is already the name of the profile in {first}"), "Give one of them another name: none stands above the other."));
                }
            }
            r.aliases.extend(profile.aliases.iter().map(|a| (a.clone(), profile.id.clone())));
            r.profiles.insert(profile.id.clone(), profile);
        }
        if !wrong.is_empty() {
            return Err(wrong);
        }
        r.revision = fingerprint(&json!([HOST, r.blocks.values().collect::<Vec<_>>(), r.profiles.values().collect::<Vec<_>>()]).to_string());
        Ok(r)
    }
    /// One package held to its form, its blocks and its links.
    fn read(&self, origin: &str, file: &str, record: Value) -> Refused<Profile> {
        let one = |code, field: &str, value: Value, message: String, remedy: &str| vec![Refusal::new(code, file, field, value, message, remedy)];
        for (key, here) in [("schema", SCHEMA), ("host", HOST)] {
            if record[key] != here {
                return Err(one("unsupported_version", key, record[key].clone(), format!("{key} is {here} here, not {}", record[key]), "Use a package made for this version, or update Waveglass."));
            }
        }
        let m: Manifest = serde_json::from_value(record).map_err(|e| one("malformed", "", Value::Null, e.to_string(), "Compare it with a shipped profile."))?;
        let mut wrong = Vec::new();
        let mut no = |code, field: &str, value: Value, message: String, remedy: &str| wrong.push(Refusal::new(code, file, field, value, message, remedy));
        if !named(&m.id) {
            no("bad_id", "id", m.id.clone().into(), format!("{:?} is no profile's id", m.id), "Write it as <namespace>.profile.<name>, in small letters, digits and dashes.");
        }
        if origin != "shipped" && (m.id.starts_with(OURS) || !m.aliases.is_empty()) {
            no("reserved", "id", m.id.clone().into(), format!("ids that start with {OURS} and aliases belong to the shipped profiles"), "Use a namespace of your own, such as local.");
        }
        if !versioned(&m.version) {
            no("bad_version", "version", m.version.clone().into(), format!("{:?} is no version", m.version), "Write three numbers, such as 1.0.0.");
        }
        for (field, text, most) in [("label", &m.label, 80), ("short", &m.short, 12), ("about", &m.about, 600)] {
            if text.trim().is_empty() || text.chars().count() > most {
                no("bad_text", field, text.clone().into(), format!("{field} has 1 to {most} characters"), "Shorten it, or say something.");
            }
        }
        if m.presentation.step <= 0 || m.presentation.stay == 0 {
            no("bad_presentation", "presentation", Value::Null, "step and stay are above 0".into(), "Take them from a shipped profile.");
        }
        let (order, gives) = match self.linked(file, &m.compose) { Ok(x) => x, Err(e) => { wrong.extend(e); return Err(wrong) } };
        let mut parameters: BTreeMap<String, Parameter> = BTreeMap::new();
        for node in &order {
            for (name, p) in &self.blocks[&m.compose[node].block].parameters {
                if parameters.insert(name.clone(), p.clone()).is_some() {
                    wrong.push(Refusal::new("parameter_twice", file, &format!("compose.{node}"), name.clone().into(), format!("two blocks have a parameter {name}"), "Compose blocks whose parameters differ in name."));
                }
            }
        }
        for (name, by) in &m.parameters {
            let at = format!("parameters.{name}");
            match parameters.get(name).map(|p| p.narrowed(by)) {
                Some(Ok(p)) => { parameters.insert(name.clone(), p); }
                Some(Err((key, why))) => wrong.push(Refusal::new("bad_parameter", file, &format!("{at}.{key}"), by.get(&key).cloned().unwrap_or_default(), format!("{key} of {name} {why}"), "Stay inside what the block takes.")),
                None => wrong.push(Refusal::new("unknown_parameter", file, &at, name.clone().into(), format!("no block of it has a parameter {name}"), "Name a parameter of a block it composes.")),
            }
        }
        if !wrong.is_empty() {
            return Err(wrong);
        }
        let side = order.iter().find_map(|n| self.blocks[&m.compose[n].block].side);
        let table = order.iter().find_map(|n| self.blocks[&m.compose[n].block].table.clone());
        Ok(Profile { side, table, id: m.id, version: m.version, origin: origin.into(), label: m.label, short: m.short, about: m.about, group: m.group, aliases: m.aliases,
            compose: m.compose, order, parameters, gives, rules: m.rules, presentation: m.presentation })
    }
    /// The nodes in the order they run and what leaves them, or every link that does not hold.
    fn linked(&self, file: &str, nodes: &BTreeMap<String, Node>) -> Refused<(Vec<String>, Vec<String>)> {
        let mut wrong = Vec::new();
        let mut no = |code, node: &str, value: &str, message: String, remedy: &str| wrong.push(Refusal::new(code, file, &format!("compose.{node}"), value.into(), message, remedy));
        if nodes.is_empty() || nodes.len() > MAX_NODES || nodes.contains_key(SOURCE) {
            no("bad_composition", "", "", format!("a profile composes 1 to {MAX_NODES} blocks, none of them named {SOURCE}"), "Name at least one block.");
        }
        for (name, n) in nodes {
            let Some(block) = self.blocks.get(&n.block) else {
                let have = self.blocks.keys().cloned().collect::<Vec<_>>().join(", ");
                no("unknown_block", name, &n.block, format!("no block {} is compiled in", n.block), &format!("There is {have}. A new block needs a new build."));
                continue;
            };
            let from = if n.from == SOURCE { Some(&self.source) } else {
                n.from.split_once('.').and_then(|(node, out)| self.blocks.get(&nodes.get(node)?.block)?.outputs.get(out))
            };
            match from {
                None => no("unknown_output", name, &n.from, format!("nothing gives {}", n.from), "Read source, or <node>.<output>."),
                Some(from) => if let Some(why) = block.input.refuses(from) {
                    no("incompatible", name, &n.from, format!("{} {why}", n.block), "Read an output of the kind the block takes.");
                },
            }
        }
        if !wrong.is_empty() {
            return Err(wrong);
        }
        // a node runs once what it reads has run; what never gets its turn stands on itself
        let (mut order, mut left): (Vec<String>, BTreeSet<&String>) = (Vec::new(), nodes.keys().collect());
        while !left.is_empty() {
            let ready: Vec<&String> = left.iter().copied().filter(|n| nodes[*n].from.split_once('.').is_none_or(|(of, _)| order.iter().any(|o| o == of))).collect();
            if ready.is_empty() {
                let ring = left.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", ");
                return Err(vec![Refusal::new("cycle", file, "compose", ring.clone().into(), format!("{ring} wait for each other"), "Begin with a block that reads source.")]);
            }
            for n in ready { left.remove(n); order.push(n.clone()); }
        }
        let gives: BTreeSet<String> = nodes.values().flat_map(|n| self.blocks[&n.block].outputs.values().map(|p| p.domain.clone())).collect();
        Ok((order, gives.into_iter().collect()))
    }

    /// The shipped profiles and `own`, each by its file.
    pub fn with(authority: &str, own: impl IntoIterator<Item = (String, Result<Value, Refusal>)>) -> Refused<Self> {
        let ours = shipped().into_iter().map(|(file, r)| Package { origin: "shipped".into(), file, record: Ok(r) });
        Self::new(authority, ours.chain(own.into_iter().map(|(file, record)| Package { origin: authority.into(), file, record })).collect())
    }
    /// The shipped profiles alone.
    pub fn shipped() -> Self {
        Self::with("shipped", []).expect("the shipped profiles hold: scripts/profiles.mjs checked them")
    }
    pub fn authority(&self) -> &str { &self.authority }
    pub fn revision(&self) -> &str { &self.revision }
    pub fn profiles(&self) -> impl Iterator<Item = &Profile> { self.profiles.values() }
    /// As a listener is offered them: the quick ones first, then by id.
    pub fn offered(&self) -> Vec<&Profile> {
        let mut all: Vec<&Profile> = self.profiles.values().collect();
        all.sort_by_key(|p| p.presentation.quick.unwrap_or(u32::MAX));
        all
    }
    /// A parameter as the first block that has it states it, whatever profile runs.
    pub fn parameter(&self, name: &str) -> Option<&Parameter> {
        self.blocks.values().find_map(|b| b.parameters.get(name))
    }
    /// By its id or an older name of it; never another one instead.
    pub fn profile(&self, name: &str) -> Result<&Profile, Refusal> {
        self.profiles.get(self.aliases.get(name).map_or(name, String::as_str)).ok_or_else(|| Refusal::new("unknown_profile", name, "profile", name.into(),
            format!("no profile {name:?} is installed here"), "Choose an installed one, or install its package."))
    }
    /// The whole of it, the same for the same content.
    pub fn shown(&self) -> Value {
        json!({ "authority": self.authority, "revision": self.revision, "schema": SCHEMA, "host": HOST, "source": self.source,
            "blocks": self.blocks.values().collect::<Vec<_>>(), "profiles": self.offered(), "aliases": self.aliases })
    }

    /// What `ask` comes to on a source, or every reason it cannot run.
    pub fn resolve(&self, ask: &Request) -> Refused<Plan> {
        let p = self.profile(&ask.profile).map_err(|e| vec![e])?;
        let mut wrong = Vec::new();
        for name in ask.parameters.keys().chain(ask.saved.keys()).filter(|k| !p.parameters.contains_key(*k)).collect::<BTreeSet<_>>() {
            let have = p.parameters.keys().cloned().collect::<Vec<_>>().join(", ");
            wrong.push(Refusal::new("unknown_parameter", &p.id, name, name.clone().into(), format!("{} has no parameter {name}", p.id), &format!("It has {}.", if have.is_empty() { "none" } else { &have })));
        }
        let mut parameters = BTreeMap::new();
        for (name, spec) in &p.parameters {
            // an explicit wish, else what was saved, else the profile's own (proofs/Waveglass/Profile.lean)
            let (value, origin) = ask.parameters.get(name).map(|v| (v, "request")).or_else(|| ask.saved.get(name).map(|v| (v, "saved"))).unwrap_or((&spec.default, "profile"));
            match spec.take(value) {
                Ok(effective) => { parameters.insert(name.clone(), Effective { requested: value.clone(), value: effective, unit: spec.unit.clone(), per: spec.per, origin }); }
                Err(why) => wrong.push(Refusal::new("bad_value", &p.id, name, value.clone(), format!("{name} {why}"), "Choose a value it takes.")),
            }
        }
        for node in &p.order {
            let b = &self.blocks[&p.compose[node].block];
            if !b.targets.contains(&ask.target) {
                wrong.push(Refusal::new("unavailable", &b.id, "target", ask.target.clone().into(), format!("{} does not run on {}", b.id, ask.target), &format!("It runs on {}.", b.targets.join(", "))));
            }
        }
        let (rate, multiple) = (i64::from(ask.rate), i64::from(self.source.multiple_of.unwrap_or(1)));
        if rate == 0 || rate % multiple != 0 {
            wrong.push(Refusal::new("bad_rate", &p.id, "rate", ask.rate.into(), format!("rate {rate} is not a multiple of {multiple}"), "Choose a rate the radio and the receiver share."));
        }
        if !wrong.is_empty() {
            return Err(wrong);
        }
        let guard = p.order.iter().filter_map(|n| self.blocks[&p.compose[n].block].guard.as_ref())
            .map(|g| g.half_of.as_ref().and_then(|k| parameters[k].value.as_i64()).unwrap_or(0) / 2 + g.beyond).max();
        if let Some(reach) = guard.map(|g| reach(rate, g)).filter(|r| ask.offset.abs() > *r) {
            return Err(vec![Refusal::new("out_of_band", &p.id, "offset", ask.offset.into(),
                format!("a channel {} Hz from the centre does not fit: at {rate} samples a second it reaches {} Hz", ask.offset, reach.max(0)), "Tune the radio nearer, take a higher rate or a narrower channel.")]);
        }
        Ok(Plan { authority: self.authority.clone(), registry: self.revision.clone(), profile: p.id.clone(), version: p.version.clone(), target: ask.target.clone(),
            rate: ask.rate, offset: ask.offset, guard: guard.unwrap_or(0), gives: p.gives.clone(), parameters, rules: p.rules.clone(),
            nodes: p.order.iter().map(|n| Step { node: n.clone(), block: p.compose[n].block.clone(), version: self.blocks[&p.compose[n].block].version.clone(), from: p.compose[n].from.clone() }).collect() })
    }
}
/// How far from the centre a carrier may lie that needs `guard` Hz either side for itself.
pub fn reach(rate: i64, guard: i64) -> i64 {
    (rate / 2 - guard).min(rate * USABLE / 100)
}

/// What somebody asks for, and of which source.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub profile: String,
    #[serde(default)]
    pub parameters: Map<String, Value>,
    #[serde(default)]
    pub saved: Map<String, Value>,
    /// Samples a second.
    pub rate: u32,
    /// The channel's distance from the centre, Hz.
    #[serde(default)]
    pub offset: i64,
    pub target: String,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Effective {
    pub requested: Value,
    pub value: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    /// [`Parameter::per`].
    #[serde(skip_serializing_if = "Option::is_none")]
    pub per: Option<u32>,
    /// `request`, `saved` or `profile`.
    pub origin: &'static str,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Step {
    pub node: String,
    pub block: String,
    pub version: String,
    pub from: String,
}
/// What will run, with nothing left to decide.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Plan {
    pub authority: String,
    pub registry: String,
    pub profile: String,
    pub version: String,
    pub target: String,
    pub rate: u32,
    pub offset: i64,
    pub guard: i64,
    pub gives: Vec<String>,
    pub parameters: BTreeMap<String, Effective>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub rules: BTreeMap<String, String>,
    pub nodes: Vec<Step>,
}
impl Plan {
    pub fn number(&self, name: &str) -> Option<i64> { self.parameters.get(name)?.value.as_i64() }
    pub fn on(&self, name: &str) -> bool { self.parameters.get(name).is_some_and(|p| p.value == true) }
    /// The value as the kernel takes it: divided by `per`, and a switch as 0 or 1 (proofs/Waveglass/Symbols.lean).
    pub fn told(&self, name: &str) -> Option<f64> {
        let p = self.parameters.get(name)?;
        let number = || Some(p.value.as_i64()? as f64 / f64::from(p.per.unwrap_or(1)));
        p.value.as_bool().map(|on| f64::from(u8::from(on))).or_else(number)
    }
}
