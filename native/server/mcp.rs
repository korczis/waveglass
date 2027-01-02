//! The MCP server (over stdio, and over HTTP at /mcp of a server of many radios): lets an agent see and tune the radio through the HTTP API.
//!
//! Every tool reads or changes the one shared radio through the endpoints the page uses, so an
//! agent and a person see the same thing. What the tools are (server/mcp.json), the bands, the DSP
//! chain's plates and the site's entities are the files the page is built from, held in the program.
//! Receive only. Protocol: JSON-RPC 2.0; over stdio one message a line, over HTTP one a request.
use std::io::{BufRead, BufReader, Read, Write};
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

use algoglyph_kernels::dsp::measure::fft;
use serde_json::{json, Map, Value};
use spectrum_core::sound::{holes, joined, Gap, HEAD, Parser, Whole, MEDIA};

use waveglass_survey::{Survey, QUESTIONS};
use crate::entrance::untuned;
use crate::http::proxy;
use crate::watch::Watch;

/// The version of MCP `initialize` answers with, whatever the agent asked for.
pub const PROTOCOL: &str = "2025-06-18";
/// What an agent over HTTP may say it speaks: the tools are the same in each.
pub(crate) const VERSIONS: [&str; 3] = [PROTOCOL, "2025-03-26", "2024-11-05"];
const HOME: &str = "http://127.0.0.1:8073";
const AUDIO_RATE: usize = 48_000;
/// Two channels of 16 bits.
const FRAME_BYTES: usize = 4;
/// Pieces of a sound asked for again at most, and for how long: what is missing after them is told as a gap.
const PIECES: usize = 32;
const PIECES_TIME: Duration = Duration::from_secs(15);
/// How long one may listen (server/mcp.json says the same): audio, and the devices of a band.
const AUDIO_S: (f64, f64) = (0.5, 10.0);
const DEVICES_S: (f64, f64) = (1.0, 60.0);
const WATCH_S: (f64, f64) = (1.0, 30.0);

fn file(text: &str) -> Value {
    serde_json::from_str(text).expect("a file of server/ is JSON")
}
pub(crate) static BANDS: LazyLock<Value> = LazyLock::new(|| file(include_str!("../../server/bands.json")));
static SPEC: LazyLock<Value> = LazyLock::new(|| file(include_str!("../../server/mcp.json")));
static MODULATIONS: LazyLock<Value> = LazyLock::new(|| file(include_str!("../../server/modulations.json")));
static PLATES: LazyLock<Value> = LazyLock::new(|| file(include_str!("../../server/algoglyph-plates.json")));
static ENTITIES: LazyLock<Value> = LazyLock::new(|| file(include_str!("../../server/entities.json")));
static PRESETS: LazyLock<Value> = LazyLock::new(|| {
    list(&BANDS["bands"]).map(|b| only(b, &["label", "mhz", "mode", "step"])).collect()
});

/// An answer, or why there is none in words for the agent.
pub type Told = Result<Value, String>;

fn list(v: &Value) -> impl Iterator<Item = &Value> + Clone {
    v.as_array().into_iter().flatten()
}
fn names(of: &mut dyn Iterator<Item = &Value>, key: &str) -> String {
    of.filter_map(|v| v[key].as_str()).collect::<Vec<_>>().join(", ")
}
/// These fields of an object.
fn only(v: &Value, keys: &[&str]) -> Value {
    keys.iter().map(|k| (k.to_string(), v[*k].clone())).collect()
}
fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or(0.0)
}
fn round(v: f64, places: i32) -> f64 {
    let p = 10f64.powi(places);
    (v * p).round() / p
}

fn agent(proxy: Option<ureq::Proxy>) -> ureq::Agent {
    ureq::Agent::config_builder().http_status_as_error(false).proxy(proxy).build().into()
}

/// The radio's HTTP API.
pub struct Api {
    base: String,
    token: String,
    /// The key to listen with, "" for none.
    listen: String,
    bridge: String,
    agent: ureq::Agent,
    /// What this radio has shown so far, for the questions of native/survey.
    seen: Mutex<Survey>,
    began: Instant,
}

impl Api {
    /// The API at `base`, or at port 8073 of this machine when that is empty. `token` goes with what changes the
    /// radio, and `bridge` with every request, unless they are empty. Nothing is asked yet; what the radio shows is
    /// remembered for as long as this value lives. With a token an http address is asked past any proxy of the
    /// environment, which would be given it; an https one, and any without a token, is asked through it as before.
    pub fn new(base: &str, token: &str, bridge: &str) -> Self {
        let base = if base.is_empty() { HOME } else { base };
        Self { base: base.trim_end_matches('/').into(), token: token.into(), listen: String::new(), bridge: bridge.into(),
            agent: agent(if token.is_empty() { ureq::Proxy::try_from_env() } else { proxy(base) }),
            seen: Mutex::new(Survey::new(&BANDS)), began: Instant::now() }
    }

    /// The same with the key of a server where listening needs one: it goes with every request but a tune,
    /// which needs the token. No proxy of the environment stands between then: it would be given the key. With an empty
    /// one nothing changes.
    pub fn listening(mut self, key: &str) -> Self {
        self.listen = key.into();
        if key.is_empty() { self } else { self.direct() }
    }

    /// The same past any proxy of the environment.
    pub(crate) fn direct(mut self) -> Self {
        self.agent = agent(None);
        self
    }

    fn at(&self, path: &str) -> String {
        format!("{}{path}", self.base)
    }

    /// The JSON of an answer; a refusal's own words when it is one.
    fn answer(res: Result<ureq::http::Response<ureq::Body>, ureq::Error>) -> Told {
        let mut res = res.map_err(|e| format!("the radio does not answer: {e}"))?;
        let status = res.status();
        let text = res.body_mut().read_to_string().map_err(|e| format!("the radio's answer broke off: {e}"))?;
        let value: Option<Value> = serde_json::from_str(&text).ok();
        match value {
            Some(v) if status.is_success() => Ok(v),
            Some(Value::Object(o)) if o.contains_key("error") => Err(o["error"].as_str().unwrap_or("refused").into()),
            _ => Err(format!("the radio answered {status}, and no JSON this tool can read")),
        }
    }

    /// What GET of `path` answers, within 15 s. A refusal is the error, in the radio's own words.
    pub fn get(&self, path: &str) -> Told {
        let req = self.shows(self.agent.get(self.at(path)).config().timeout_global(Some(Duration::from_secs(15))).build(), &self.listen);
        Self::answer(if self.bridge.is_empty() { req } else { req.query("bridge", &self.bridge) }.call())
    }

    /// The same for POST, with the token.
    pub fn post(&self, path: &str, body: &Value) -> Told {
        let req = self.agent.post(self.at(path)).config().timeout_global(Some(Duration::from_secs(15))).build()
            .header("Content-Type", "application/json");
        let tune = path == "/api/tune";
        let req = self.shows(req, if self.token.is_empty() && !tune { &self.listen } else { &self.token });
        let told = Self::answer(if self.bridge.is_empty() { req } else { req.query("bridge", &self.bridge) }.send(body.to_string()));
        if tune { told.map_err(untuned) } else { told }
    }

    /// A request with this key, or as it is without one.
    fn shows<B>(&self, req: ureq::RequestBuilder<B>, key: &str) -> ureq::RequestBuilder<B> {
        if key.is_empty() { req } else { req.header("Authorization", format!("Bearer {key}")) }
    }

    /// The media type a stream says it has, and the stream.
    fn open(&self, path: &str, seconds: f64) -> Result<(String, impl Read), String> {
        let req = self.agent.get(self.at(path)).config()
            .timeout_global(Some(Duration::from_secs_f64(seconds + 15.0))).build();
        let req = self.shows(req, &self.listen);
        let res = if self.bridge.is_empty() { req } else { req.query("bridge", &self.bridge) }.call()
            .map_err(|e| format!("the radio does not answer: {e}"))?;
        if !res.status().is_success() {
            return Err(Self::answer(Ok(res)).err().unwrap_or_default());
        }
        let media = res.headers().get("content-type").and_then(|m| m.to_str().ok()).unwrap_or_default().to_owned();
        Ok((media, res.into_body().into_reader()))
    }

    /// Every frame of `seconds` of watching. The radio hears a band for devices only while someone
    /// watches it, and a burst that falls between two single frames is lost. It keeps no job waiting: one that waits
    /// for the radio starts meanwhile, and then the frames are of its band.
    pub fn watch(&self, seconds: f64, mut each: impl FnMut(&Value)) -> Result<(), String> {
        let lines = BufReader::new(self.open(&unheld("/api/stream", &self.get("/api/status").unwrap_or_default()), seconds)?.1).lines();
        let end = Instant::now() + Duration::from_secs_f64(seconds);
        let mut any = false;
        for line in lines.map_while(Result::ok) {
            if let Some(f) = line.strip_prefix("data: ").and_then(|f| serde_json::from_str::<Value>(f).ok()) {
                if let Some(why) = f["error"].as_str() {
                    return Err(why.into());
                }
                any = true;
                each(&f);
            }
            if Instant::now() > end {
                break;
            }
        }
        if any { Ok(()) } else { Err("the radio sent no spectrum".into()) }
    }

    /// Answers a question of native/survey: from what the radio's scan remembers where it has one, else from what this
    /// radio showed us and what it shows meanwhile. To watch a radio that scans would only stop it.
    pub fn ask(&self, question: &str, args: &Map<String, Value>) -> Told {
        let plain = |v: &Value| v.as_str().map_or_else(|| v.to_string(), str::to_owned);
        let pairs: Vec<String> = args.iter().map(|(name, v)| format!("{name}={}", plain(v))).collect();
        // anything but numbers and words is refused below, by name
        if pairs.iter().all(|p| p.bytes().all(|b| b.is_ascii_alphanumeric() || b"_=.-".contains(&b))) {
            if let Ok(told) = self.get(&format!("/api/{question}?{}", pairs.join("&"))) {
                return Ok(told);
            }
        }
        let mut seen = self.seen.lock().unwrap_or_else(PoisonError::into_inner);
        seen.answer(question, args, || self.began.elapsed().as_secs_f64(), |seconds, each| self.watch(seconds, |f| each(f.clone())))
    }

    /// `seconds` of what the receiver hears, or as much of it as came, and what is missing in it: a piece lost on the way
    /// is asked for again, and what the radio no longer has is silence of its length.
    pub fn audio(&self, seconds: f64) -> Result<Whole, String> {
        let need = (seconds * AUDIO_RATE as f64) as u64;
        let (media, mut from) = self.open("/api/audio?numbered=1", seconds)?;
        let (mut parser, mut blocks, mut part, mut came) = (Parser::new(&media, AUDIO_RATE as u32), Vec::new(), [0; 1 << 14], 0);
        // a stream that breaks off is described as far as it came
        while came < need {
            let Some(more) = from.read(&mut part).ok().filter(|n| *n > 0).and_then(|n| parser.push(&part[..n], 0)) else { break };
            came += more.iter().map(|b| (b.len().saturating_sub(HEAD) / FRAME_BYTES) as u64).sum::<u64>();
            // a head alone only says that the radio is there
            blocks.extend(more.into_iter().filter(|b| b.len() > HEAD));
        }
        let began = Instant::now();
        for piece in holes(&blocks, PIECES) {
            let mut again = Vec::new();
            let there = self.open(&piece.path(), 0.0).and_then(|(_, answer)| answer.take(1 << 20).read_to_end(&mut again).map_err(|e| e.to_string()));
            // a radio that does not answer one question is not asked the next: each would be waited for
            let Some(more) = there.ok().and_then(|_| Parser::new(MEDIA, 0).push(&again, 0)) else { break };
            blocks.extend(more);
            if began.elapsed() > PIECES_TIME { break }
        }
        let mut whole = joined(blocks, AUDIO_RATE as u32, need);
        let there = (whole.samples.len() / FRAME_BYTES) as u64;
        // a stream that broke off lacks its end
        if whole.known && there < need {
            whole.gaps.push(Gap { at: there, count: need - there, about: true, left: false });
        }
        Ok(whole)
    }
}
/// 16-bit samples as numbers from -1 to 1, left and right.
pub fn stereo(samples: &[u8]) -> Vec<[f32; 2]> {
    let sample = |low, high| f32::from(i16::from_le_bytes([low, high])) / 32_768.0;
    samples.as_chunks::<FRAME_BYTES>().0.iter().map(|[a, b, c, d]| [sample(*a, *b), sample(*c, *d)]).collect()
}
/// What is missing in a sound, as an agent reads it: null where nobody knows, since the radio's program is older than
/// the numbers. A length that is null is known to nobody.
pub fn missing(whole: &Whole) -> Value {
    if !whole.known {
        return Value::Null;
    }
    let seconds = |n: u64| round(n as f64 / AUDIO_RATE as f64, 3);
    json!(whole.gaps.iter().map(|g| json!({ "at_s": seconds(g.at), "seconds": (g.count > 0).then(|| seconds(g.count)), "about": g.about })).collect::<Vec<_>>())
}

/// Stereo audio in words an agent reads: level, dominant frequency, where the energy is, each channel.
pub fn describe(audio: &[[f32; 2]]) -> Told {
    let skip = AUDIO_RATE / 10; // the filters settling
    let heard = audio.get(skip..).filter(|h| h.len() >= skip).ok_or("no audio arrived")?;
    let rms = |of: &dyn Fn(&[f32; 2]) -> f32| {
        (heard.iter().map(|f| f64::from(of(f)).powi(2)).sum::<f64>() / heard.len() as f64).sqrt()
    };
    let mid = |f: &[f32; 2]| (f[0] + f[1]) / 2.0;
    let size = 1 << heard.len().ilog2();
    let turn = std::f64::consts::TAU / (size - 1) as f64;
    let mut re: Vec<f64> = heard[..size].iter().enumerate()
        .map(|(i, f)| f64::from(mid(f)) * (0.5 - 0.5 * (turn * i as f64).cos())).collect();
    let mut im = vec![0.0; size];
    fft(&mut re, &mut im);
    let power: Vec<(f64, f64)> = (0..=size / 2).map(|k| ((k * AUDIO_RATE) as f64 / size as f64, re[k].powi(2) + im[k].powi(2)))
        .filter(|(hz, _)| *hz >= 30.0).collect();
    let total: f64 = power.iter().map(|(_, p)| p).sum();
    let share = |lo: f64, hi: f64| {
        let part: f64 = power.iter().filter(|(hz, _)| (lo..hi).contains(hz)).map(|(_, p)| p).sum();
        round(100.0 * part / if total > 0.0 { total } else { 1.0 }, 1)
    };
    let top = power.iter().copied().fold((0.0, 0.0), |best, p| if p.1 > best.1 { p } else { best });
    Ok(json!({ "seconds": round(heard.len() as f64 / AUDIO_RATE as f64, 2), "rms": round(rms(&mid), 4),
        "peak": round(heard.iter().map(|f| f64::from(mid(f).abs())).fold(0.0, f64::max), 4), "dominant_hz": round(top.0, 1),
        "energy_percent": { "30-300 Hz": share(30.0, 300.0), "300-3000 Hz": share(300.0, 3000.0),
            "3-8 kHz": share(3000.0, 8000.0), "8-15 kHz": share(8000.0, 15_000.0) },
        "stereo": { "left_rms": round(rms(&|f| f[0]), 4), "right_rms": round(rms(&|f| f[1]), 4),
            "difference_rms": round(rms(&|f| f[0] - f[1]), 4) } }))
}

/// Where an agent reads a radio with this status: only looking, it keeps no job off the radio, unless an agent took
/// the radio over, who then keeps it by reading it.
fn unheld(path: &str, status: &Value) -> String {
    if status["job"]["held"]["by"] == "agent" { path.to_owned() } else { format!("{path}?holds=0") }
}

/// The newest frame of the current tuning: just after a retune the newest one can still be of the
/// old band, so this waits, up to `wait`, for one whose centre, rate and station match.
pub fn fresh_frame(mut get: impl FnMut(&str) -> Told, wait: Duration) -> Told {
    let status = get("/api/status")?;
    let asked = &status["params"];
    let end = Instant::now() + wait;
    loop {
        let f = get(&unheld("/api/spectrum", &status))?;
        if let Some(e) = f["error"].as_str() {
            return Err(e.into());
        }
        if ["freq", "rate", "listen"].iter().all(|k| num(&f[*k]) == num(&asked[*k])) || Instant::now() > end {
            return Ok(f);
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// The kinds, one kind's entities, or one entity, as the page's WebMCP tool answers too.
fn entity(args: &Value) -> Told {
    let data = &*ENTITIES;
    let Some(asked) = args["kind"].as_str().filter(|k| !k.is_empty()) else { return Ok(only(data, &["site", "kinds"])) };
    let kind = list(&data["kinds"]).find(|k| k["kind"] == asked || k["plural"] == asked)
        .ok_or_else(|| format!("unknown kind: {asked} (one of {})", names(&mut list(&data["kinds"]), "plural")))?;
    let mut every = list(&data["entities"]).filter(|e| e["kind"] == kind["kind"]);
    let Some(id) = args["id"].as_str().filter(|i| !i.is_empty()) else {
        let mut told = kind.clone();
        told["entities"] = every.map(|e| only(e, &["id", "title", "summary", "page"])).collect();
        return Ok(told);
    };
    every.clone().find(|e| e["id"] == id).cloned()
        .ok_or_else(|| format!("no {} {id} (one of {})", kind["kind"].as_str().unwrap_or_default(), names(&mut every, "id")))
}

/// A frequency or a width as the API takes it: whole hertz.
fn hertz(args: &Value, key: &str, scale: f64) -> Result<Option<Value>, String> {
    match args.get(key) {
        None => Ok(None),
        Some(v) => v.as_f64().map(|x| Some(json!((x * scale).round_ties_even() as i64))).ok_or_else(|| format!("{key} must be a number")),
    }
}

/// Whether a tool knows every argument it is given.
fn known(tool: &str, given: &Map<String, Value>) -> Result<(), String> {
    let spec = list(&SPEC["tools"]).find(|t| t["name"] == tool).expect("server/mcp.json has the tool");
    let mut unknown: Vec<&str> = given.keys().map(String::as_str).filter(|k| spec["inputSchema"]["properties"].get(k).is_none()).collect();
    unknown.sort_unstable();
    if unknown.is_empty() { Ok(()) } else { Err(format!("unknown argument(s): {}", unknown.join(", "))) }
}

/// The body of POST /api/tune for the tool's arguments; one the tool does not know is refused.
pub fn tuning(args: &Value) -> Told {
    let empty = Map::new();
    let given = args.as_object().unwrap_or(&empty);
    known("tune", given)?;
    let mut body = Map::new();
    for (key, v) in given {
        let (name, scale) = match key.as_str() {
            "freq_mhz" => ("freq", 1e6),
            "span_mhz" => ("rate", 1e6),
            "listen_mhz" => ("listen", 1e6),
            "width_khz" => ("width", 1e3),
            "take_over" => {
                body.insert("take".into(), if *v == json!(true) { json!("agent") } else { v.clone() });
                continue;
            }
            "give_back" => {
                body.insert("give".into(), v.clone());
                continue;
            }
            _ => {
                body.insert(key.clone(), v.clone());
                continue;
            }
        };
        body.extend(hertz(args, key, scale)?.map(|hz| (name.into(), hz)));
    }
    Ok(body.into())
}

/// The spectrum in `points` levels, each the highest of its share of the bins.
fn levels(db: &Value, points: usize) -> Vec<f64> {
    let db: Vec<f64> = list(db).map(num).collect();
    (0..points).filter_map(|i| {
        let from = i * db.len() / points;
        let to = ((i + 1) * db.len() / points).max(from + 1);
        db.get(from..to).map(|part| round(part.iter().copied().fold(f64::NEG_INFINITY, f64::max), 1))
    }).collect()
}

/// How far a peak stands above the noise where it is; above the frame's one floor when the radio is older than that.
pub(crate) fn above(peak: &Value, frame: &Value) -> f64 {
    peak["above"].as_f64().unwrap_or_else(|| num(&peak["db"]) - num(&frame["floor"]))
}

fn spectrum(f: &Value, name: &str, args: &Value) -> Value {
    let peaks: Value = list(&f["peaks"]).map(|p| json!({ "mhz": round(num(&p["hz"]) / 1e6, 4), "dbfs": p["db"],
        "above_floor_db": round(above(p, f), 1), "station": p["name"], "interference": p["interference"] })).collect();
    let centre = num(&f["freq"]) / 1e6;
    if name == "peaks" {
        return json!({ "centre_mhz": centre, "floor_dbfs": f["floor"], "peaks": peaks, "interference": f["interference"], "simulated": f["simulated"] });
    }
    let points = args["points"].as_f64().unwrap_or(128.0).clamp(16.0, 1024.0) as usize;
    json!({ "centre_mhz": centre, "span_mhz": num(&f["rate"]) / 1e6, "rbw_hz": f["rbw"], "averages": f["averages"],
        "floor_dbfs": f["floor"], "simulated": f["simulated"], "peaks": peaks, "interference": f["interference"], "db": levels(&f["db"], points) })
}

/// `more`'s fields after those of `told`; nothing when there are none.
fn with(mut told: Value, more: &Value) -> Option<Value> {
    let more = more.as_object().filter(|m| !m.is_empty())?;
    told.as_object_mut()?.extend(more.clone());
    Some(told)
}

/// Why the devices in view are not read, as src/carrier.js says it on the page; None where nothing lacks.
fn lacking(need: &Value) -> Option<String> {
    let mhz = |v: &Value| num(v) / 1e6;
    let (hz, centre, rates) = (need["hz"].as_i64()? as f64 / 1e6, &need["centre"], &need["rates"]);
    Some(if centre.is_array() {
        format!("A device that sends on {hz} MHz is in view and cannot be read from this centre: tune between {} and {} MHz.", mhz(&centre[0]), mhz(&centre[1]))
    } else {
        format!("A device that sends on {hz} MHz is in view and cannot be read at this sample rate: choose one from {} to {} MS/s.", mhz(&rates[0]), mhz(&rates[1]))
    })
}

/// The answer of the tool `name`. It blocks for as long as the tool listens or watches.
fn call(api: &Api, name: &str, args: &Value) -> Told {
    let frame = || fresh_frame(|path| api.get(path), Duration::from_secs(5));
    match name {
        "status" => api.get("/api/status"),
        "bridges" => api.get("/api/bridges"),
        "jobs" => {
            known(name, args.as_object().unwrap_or(&Map::new()))?;
            let bridges = api.get("/api/bridges")?;
            let work: Vec<Value> = bridges["bridges"].as_array().into_iter().flatten().filter(|b| !b["job"].is_null())
                .map(|b| json!({ "bridge": b["id"], "name": b["name"], "job": b["job"] })).collect();
            Ok(json!({ "now": num(&bridges["now"]), "radios": work, "kinds": crate::jobs::SPEC["kinds"], "tuning": crate::jobs::SPEC["tuning"] }))
        }
        "readings" => {
            known(name, args.as_object().unwrap_or(&Map::new()))?;
            api.get(&format!("/api/readings?limit={}", args["limit"].as_u64().unwrap_or(100).clamp(1, 1000)))
        }
        "presets" => Ok(PRESETS.clone()),
        "module" => crate::modules::told(args["mhz"].as_f64().unwrap_or(f64::NAN)),
        "dsp_chain" => Ok(PLATES.clone()),
        "modulations" => Ok(MODULATIONS.clone()),
        "entity" => entity(args),
        "tune" => api.post("/api/tune", &tuning(args)?),
        "spectrum" | "peaks" => Ok(spectrum(&frame()?, name, args)),
        "watch" => {
            let (mut seen, mut lines) = (Watch::default(), Value::Null);
            frame()?; // the first frames after a retune can still be of the old band
            api.watch(args["seconds"].as_f64().unwrap_or(5.0).clamp(WATCH_S.0, WATCH_S.1), |f| {
                lines = f["interference"].clone();
                seen.take(f);
            })?;
            let mut told = seen.told();
            told["interference"] = lines;
            let speaks = api.get("/api/bridges")?;
            told["streams"] = json!({ "frames": "/api/stream", "audio": "/api/audio" });
            if list(&speaks["speaks"]).any(|s| s == "websocket") {
                told["streams"]["websocket"] = json!("/api/ws");
            }
            Ok(told)
        }
        "devices" => {
            let mut f = frame()?;
            if let Some(why) = lacking(&f["devices_need"]) {
                return Err(why);
            }
            if f["devices"].is_object() {
                api.watch(args["seconds"].as_f64().unwrap_or(10.0).clamp(DEVICES_S.0, DEVICES_S.1), |next| f = next.clone())?;
            }
            with(json!({ "centre_mhz": num(&f["freq"]) / 1e6, "simulated": f["simulated"] }), &f["devices"])
                .ok_or_else(|| "no device of a known protocol sends in this span: tune freq_mhz 434, span_mhz 2".into())
        }
        "receiver" => {
            let f = frame()?;
            with(json!({ "listen_mhz": num(&f["listen"]) / 1e6, "mode": f["mode"], "simulated": f["simulated"],
                "demodulated_in": "server" }), &f["channel"])
                .ok_or_else(|| "no channel: tune listen_mhz and listen first; the receiver runs while someone listens".into())
        }
        "receiver_profiles" => {
            let all = api.get("/api/profiles")?;
            let one = |p: &Value| only(p, &["id", "short", "label", "about", "aliases", "gives", "origin", "version"]);
            Ok(json!({ "authority": all["authority"], "revision": all["revision"], "profiles": list(&all["profiles"]).map(one).collect::<Vec<_>>() }))
        }
        "receiver_profile" => {
            let (all, asked) = (api.get("/api/profiles")?, args["profile"].as_str().unwrap_or_default());
            let id = all["aliases"][asked].as_str().unwrap_or(asked);
            let found = list(&all["profiles"]).find(|p| p["id"] == id).cloned();
            found.ok_or_else(|| format!("no profile {asked:?} is installed on this radio (one of {})", names(&mut list(&all["profiles"]), "id")))
        }
        "receiver_plan" if args.as_object().is_none_or(Map::is_empty) => api.get("/api/plan"),
        "receiver_plan" | "receiver_apply" => {
            known(name, args.as_object().unwrap_or(&Map::new()))?;
            api.post(if name == "receiver_plan" { "/api/plan" } else { "/api/tune" }, args)
        }
        "listen" => {
            let seconds = args["seconds"].as_f64().unwrap_or(2.0).clamp(AUDIO_S.0, AUDIO_S.1);
            if let Some(hz) = hertz(args, "listen_mhz", 1e6)? {
                api.post("/api/tune", &json!({ "listen": hz }))?;
            }
            // points are read with the tool `receiver`: waiting for their sound would only time out
            let gives = api.get("/api/plan").unwrap_or_default();
            if list(&gives["plan"]["gives"]).any(|g| g == "symbols") {
                return Err("this receiver gives points and no sound: read them with the tool receiver, or tune another mode".into());
            }
            let hz = num(&api.get("/api/params")?["listen"]);
            if hz == 0.0 {
                return Err("no channel: pass listen_mhz inside the tuned band".into());
            }
            if args["listen_mhz"].is_number() {
                frame()?; // until then the sound is of the station before
            }
            let heard = api.audio(seconds)?;
            // everybody may tune the radio, and the sound of another station is not told under this one's name
            let now = num(&api.get("/api/params")?["listen"]);
            if now != hz {
                return Err(format!("the radio was tuned from {} to {} MHz while it was heard: ask again", hz / 1e6, now / 1e6));
            }
            let mut told = describe(&stereo(&heard.samples))?;
            told["gaps"] = missing(&heard);
            told["listen_mhz"] = json!(hz / 1e6);
            Ok(told)
        }
        _ if QUESTIONS.iter().any(|q| q.name == name) => api.ask(name, args.as_object().unwrap_or(&Map::new())),
        _ => Err(format!("unknown tool: {name}")),
    }
}

/// One JSON-RPC message in, the response out; none for a notification.
pub(crate) fn handle(api: &Api, msg: &Value) -> Option<Value> {
    let id = msg.get("id").filter(|id| !id.is_null())?;
    let method = msg["method"].as_str().unwrap_or_default();
    let result = match method {
        "initialize" => json!({ "protocolVersion": PROTOCOL, "capabilities": { "tools": {} },
            "serverInfo": { "name": "waveglass", "version": env!("CARGO_PKG_VERSION") },
            "instructions": "One shared, receive-only software-defined radio. Tune, read the spectrum and peaks, and listen to FM. What is seen is remembered: survey, emissions, changes and explain ask that memory." }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": SPEC["tools"] }),
        "tools/call" => {
            let p = &msg["params"];
            let told = call(api, p["name"].as_str().unwrap_or_default(), &p["arguments"]);
            // A program reads the value itself; the text beside it is for a client that knows only text.
            match told {
                Err(why) => json!({ "content": [{ "type": "text", "text": why }], "isError": true }),
                Ok(v) if v.is_object() => json!({ "content": [{ "type": "text", "text": v.to_string() }], "structuredContent": v, "isError": false }),
                Ok(v) => json!({ "content": [{ "type": "text", "text": v.to_string() }], "isError": false }),
            }
        }
        _ => return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": format!("method not found: {method}") } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

/// Answers every line of `input` until it ends.
pub fn serve(api: &Api, input: impl BufRead, mut output: impl Write) -> std::io::Result<()> {
    for line in input.lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let out = serde_json::from_str(&line).map_or_else(
            |_| Some(json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "parse error" } })),
            |msg| handle(api, &msg));
        if let Some(out) = out {
            writeln!(output, "{out}")?;
            output.flush()?;
        }
    }
    Ok(())
}
