//! `waveglass radio ...`: the radios of a running server, managed from its command line over the same API as the page.
use serde_json::{json, Map, Value};

pub const USAGE: &str = "waveglass radio list
       waveglass radio add <id> <driver> [name=<name>] [<key>=<value> ...]   switched off; serial=<serial> tells its device
       waveglass radio on|off|remove <id>
       waveglass radio keep <id>    starts with the tuning it has now
       waveglass radio job <id>     what it is for, and how that fares
       waveglass radio job <id> watch freq=<Hz> [rate=<Hz>] [gains.<name>=<dB>] ...
       waveglass radio job <id> <file>.json     as examples/jobs/ has them
       waveglass radio job <id> start|stop|remove";

/// A server and the key to manage it.
pub struct Server {
    pub url: String,
    pub key: String,
}

impl Server {
    fn ask(&self, method: &str, path: &str, body: &Value) -> Result<Value, String> {
        let agent: ureq::Agent = ureq::Agent::config_builder().http_status_as_error(false).max_redirects(0).build().into();
        let sent = ureq::http::Request::builder().method(method).uri(format!("{}{path}", self.url.trim_end_matches('/')))
            .header("Authorization", format!("Bearer {}", self.key)).header("Content-Type", "application/json")
            .body(if body.is_null() { String::new() } else { body.to_string() }).map_err(|e| e.to_string())?;
        // DELETE has a body here, an empty one
        let sent = agent.configure_request(sent).allow_non_standard_methods(true).build();
        let mut answer = agent.run(sent).map_err(|e| format!("{} does not answer: {e}", self.url))?;
        let text = answer.body_mut().read_to_string().map_err(|e| e.to_string())?;
        let said: Value = serde_json::from_str(&text).unwrap_or_default();
        match answer.status().as_u16() {
            200 => Ok(said),
            n => Err(said["error"].as_str().map_or_else(|| format!("{} answers {n}", self.url), str::to_owned)),
        }
    }

    /// One change to one radio, from what it is now.
    fn change(&self, id: &str, body: Value) -> Result<Value, String> {
        let at = self.revision(id)?;
        let mut body = body;
        body["revision"] = at;
        self.ask("PATCH", &format!("/api/radios/{id}"), &body)
    }
    fn revision(&self, id: &str) -> Result<Value, String> {
        let all = self.ask("GET", "/api/radios", &Value::Null)?;
        let one = all["radios"].as_array().and_then(|rs| rs.iter().find(|r| r["id"] == id));
        one.map(|r| r["revision"].clone()).ok_or_else(|| format!("no radio {id} is configured"))
    }

    /// Does what `args` say and answers with what to print.
    pub fn run(&self, args: &[&str]) -> Result<String, String> {
        let now = match args {
            ["list"] => self.ask("GET", "/api/radios", &Value::Null),
            ["add", id, driver, more @ ..] => {
                let mut radio = json!({ "id": id, "name": id, "driver": driver });
                let mut device = Map::new();
                for pair in more {
                    match pair.split_once('=') {
                        Some(("name", v)) => radio["name"] = json!(v),
                        Some((k, v)) => drop(device.insert(k.into(), json!(v))),
                        None => return Err(format!("{pair}: <key>=<value>")),
                    }
                }
                radio["device"] = Value::Object(device);
                self.ask("POST", "/api/radios", &radio)
            }
            ["on", id] => self.change(id, json!({ "enabled": true })),
            ["off", id] => self.change(id, json!({ "enabled": false })),
            ["keep", id] => {
                let tuning = self.ask("GET", &format!("/api/params?bridge={id}"), &Value::Null)?;
                self.change(id, json!({ "start": tuning }))
            }
            ["remove", id] => {
                let at = self.revision(id)?;
                self.ask("DELETE", &format!("/api/radios/{id}?revision={at}"), &Value::Null)
            }
            ["job", id, what @ ..] => {
                let all = match what {
                    [] => self.ask("GET", "/api/radios", &Value::Null),
                    ["start" | "stop"] => self.change(id, json!({ "work": what[0] })),
                    ["remove"] => self.change(id, json!({ "job": null })),
                    [file] if file.ends_with(".json") => {
                        let text = std::fs::read_to_string(file).map_err(|e| format!("{file}: {e}"))?;
                        let job: Value = serde_json::from_str(&text).map_err(|e| format!("{file}: {e}"))?;
                        self.change(id, json!({ "job": job }))
                    }
                    [kind, more @ ..] => self.change(id, json!({ "job": { "kind": kind, "tuning": tuning(more)? } })),
                }?;
                let one = all["radios"].as_array().and_then(|rs| rs.iter().find(|r| r["id"] == *id));
                return one.map(job).ok_or_else(|| format!("no radio {id} is configured"));
            }
            _ => return Err(format!("usage: {USAGE}")),
        }?;
        Ok(table(&now))
    }
}

/// A job's tuning from `freq=433920000 gains.lna=16`: a dot names what is inside.
fn tuning(pairs: &[&str]) -> Result<Value, String> {
    let mut all = json!({});
    for pair in pairs {
        let (key, value) = pair.split_once('=').ok_or_else(|| format!("{pair}: <key>=<value>"))?;
        let value = serde_json::from_str(value).unwrap_or_else(|_| json!(value));
        match key.split_once('.') {
            Some((group, name)) if all[group].is_null() || all[group].is_object() => all[group][name] = value,
            Some((group, _)) => return Err(format!("{group} is given twice")),
            None => all[key] = value,
        }
    }
    Ok(all)
}

/// What a radio is for and how that fares, in a line.
fn job(r: &Value) -> String {
    let (job, fares) = (&r["job"], &r["state"]["job"]);
    if job.is_null() {
        return "no job".into();
    }
    let mhz = |v: &Value| format!("{:.4} MHz", v.as_f64().unwrap_or(0.0) / 1e6);
    let mut line = format!("{} {}: {}", job["kind"].as_str().unwrap_or_default(), mhz(&job["tuning"]["freq"]), fares["state"].as_str().unwrap_or_default());
    if let Some(why) = fares["why"].as_str() {
        line += &format!(" ({why})");
    }
    let last = &fares["last"];
    if let Some(floor) = last["floor_dbfs"].as_f64() {
        line += &format!(", noise {floor} dBFS");
    }
    if let Some(level) = last["strongest"]["dbfs"].as_f64() {
        line += &format!(", strongest {level} dBFS at {}", mhz(&last["strongest"]["hz"]));
    }
    line
}

/// One line for a radio: its id, how it fares, its driver and name, why it is not up, and its job.
fn table(all: &Value) -> String {
    let word = |v: &Value| v.as_str().unwrap_or_default().to_owned();
    let lines: Vec<String> = all["radios"].as_array().into_iter().flatten().map(|r| {
        let (state, why) = (&r["state"], word(&r["state"]["error"]));
        format!("{:<16} {:<9} {:<10} {:<10} {}{}{}", word(&r["id"]), word(&state["process"]), word(&state["device"]), word(&r["driver"]), word(&r["name"]),
            if why.is_empty() { String::new() } else { format!("  ({why})") }, if r["job"].is_null() { String::new() } else { format!("  [{}]", job(r)) })
    }).collect();
    if lines.is_empty() { "no radio is configured".into() } else { lines.join("\n") }
}
