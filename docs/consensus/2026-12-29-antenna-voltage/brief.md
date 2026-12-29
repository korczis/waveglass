# Review: who may put voltage on a radio's antenna

You are one of three independent reviewers from different makers. Everything you need is below; do not run tools or look at files. Be concrete, and do not praise.

waveglass is an open-source software-defined radio in the browser. Its program (Rust) runs beside a radio and answers over HTTP. A switch of some radios (bias tee, an HF or RF amplifier that feeds the antenna port) puts DC voltage on the antenna connector and can damage what is connected.

Three ways lead to a radio:
1. `waveglass bridge`: one radio, HTTP. A token for tuning is optional.
2. A server of many radios: a tuning token, and a separate admin key.
3. A relay over the internet: a key that is made to be passed on in a link.

## A. Already on main, issue #124 ("a server without a token lets the whole network turn the voltage on")
- `bridge` turns such a switch on for nobody over HTTP unless the program was started with `--antenna-power`. With that option whoever may tune may turn it on; with the option and no token, that is anyone who reaches the program. This is documented.
- Turning it off is open to whoever may tune. A switch that is on already may be sent along with another tuning; it is then taken out of what is asked, so nobody turns it on again behind the one who turned it off.
- The server of many radios asks for the admin key. The relay refuses it whatever the key.
- An earlier plan, to trust callers from the same machine, was dropped: a tunnel or a proxy beside the program calls from the same machine too.

## B. Proposed, issue #127
A radio may later describe settings of its own beside switches (gains, modes, voltages). Proposed: such a setting counts as powering the antenna unless its description says `powers: false`; a setting the radio does not describe is refused; the value it stands at may be sent along, another value may not; an imported radio starts with no settings; the page leaves such settings out of links and of a repeated tuning.

## Questions
1. Can #124 be closed as solved? Name every way left, if any, by which somebody without the right can still get voltage on the antenna: races between the status that is read and the tuning that is sent, a switch under another name or spelling or type, a job, a restart, a stored configuration, a cross-site request from a page in the owner's browser, DNS rebinding.
2. Is `--antenna-power` without a token acceptable when documented, or should the program refuse to start so (or demand a token, or a loopback address)?
3. Is the default in B right, and is `powers: false` from the driver's own record trustworthy enough?
4. Is it right that anyone who may tune can turn the voltage off (a powered preamplifier goes dark, a transverter loses its supply)?
5. Your verdict: close #124: yes / no / yes with a condition. Merge B: yes / no / yes with a condition. Then at most five findings, the gravest first, each with the concrete sequence of requests that shows it, and say which you are sure of and which you only suspect from an excerpt.

At most 700 words.

## Code on main

### native/server/web.rs, lines 50 to 85
```rust
    /// Who it is, as a beacon says it. `tune_needs_token` is this program's own rule.
    pub fn about(&self) -> Value {
        let mut about = self.radio.about();
        about["tune_needs_token"] = json!(!self.token.is_empty());
        about
    }
    fn answer(&self, asked: &mut Asked) -> Result<Answer, No> {
        if asked.method == "POST" && !asked.path.starts_with("/api/plan") && !self.token.is_empty() && !same(asked.header("authorization"), &format!("Bearer {}", self.token)) {
            return Err((401, "tuning needs the bearer token".into()));
        }
        match (asked.method.as_str(), asked.path.split('?').next().unwrap_or_default()) {
            (_, "/api/status") => Ok(say(200, &self.status())),
            (_, "/api/protocols") => self.protocols.shown().map(|all| say(200, &all)).map_err(|why| (500, why)),
            // between a server of many radios and its radio; the status says it here
            (_, "/api/switches") => Err((404, "not found".into())),
            ("POST", "/api/tune") => match worker::wish(asked, worker::BODY) {
                // who asks cannot be told: a tunnel or a proxy beside this program calls from this machine too
                Ok(update) if may_switch(&update) && !self.antenna_power => {
                    let why = |label: &str| format!("{label}: off until this radio's program is started with --antenna-power, it can damage what is connected");
                    let mut said = self.radio.switches(); // not the status: that one starts other programs
                    said["params"] = self.radio.tuning();
                    let update = kept_off(&said, &update, why).map_err(|no| (no.status, no.error))?;
                    Ok(worker::tune(&self.radio, update))
                }
                Ok(update) => Ok(worker::tune(&self.radio, update)),
                Err(no) => Ok(worker::refused(no)),
            },
            _ => Ok(worker::answer(&self.radio, &self.record, &self.host, asked)),
        }
    }
    fn status(&self) -> Value {
        let mut status = self.radio.status();
        let simulated = status["simulated"] == true;
        status.as_object_mut().into_iter().for_each(|s| s.extend(self.host.about(&self.record, simulated)));
        status["tune_needs_token"] = json!(!self.token.is_empty());
        status
```

### native/server/remote.rs, lines 318 to 326
```rust

    /// A tuning as it may go on to the radio; most hold no switch, and then the radio need not be asked what it has.
    fn allowed(&self, update: &Value) -> Result<Value, Refused> {
        if !may_switch(update) {
            return Ok(update.clone());
        }
        unpowered(&self.bridge.status()?, update)
    }

```

### native/server/remote.rs, lines 440 to 465
```rust
}

/// A tuning without the voltage on the antenna, for a radio that says `said` of itself: a key to a radio over the
/// internet is made to be passed on in a link, so that switch is turned on at the radio itself. Who may tune turns it
/// off, and where it is on already (a page sends all it shows) it stays out of what is asked, so nobody turns it on
/// again behind who turned it off.
pub fn unpowered(said: &Value, update: &Value) -> Result<Value, Refused> {
    kept_off(said, update, |label| format!("{label}: only at the radio itself, it can damage what is connected"))
}
/// The same, refused in the words of `why`, which is told the switch.
pub fn kept_off(said: &Value, update: &Value, why: impl Fn(&str) -> String) -> Result<Value, Refused> {
    let mut out = update.clone();
    for s in powering(said, update).map_err(|unknown| Refused::new(403, unknown))? {
        let (id, label) = (s["id"].as_str().unwrap_or_default(), s["label"].as_str().unwrap_or("this switch"));
        if said["params"]["switches"][id] != true {
            return Err(Refused::new(403, why(label)));
        }
        for at in ["", "/switches"] {
            if let Some(part) = out.pointer_mut(at).and_then(Value::as_object_mut) {
                part.remove(id);
            }
        }
    }
    Ok(out)
}

```

### native/server/drivers.rs, lines 25 to 75
```rust
/// looked at before it goes on. `lna` and `vga` can be switches: a driver of one's own names them.
const NO_SWITCH: [&str; 8] = ["expect", "freq", "rate", "fft", "listen", "gains", "take", "give"];

/// Whether a tuning may name a switch. Most name none, and then the radio need not be asked what it has.
pub fn may_switch(update: &Value) -> bool {
    update.as_object().is_none_or(|u| u.keys().any(|k| !chooses(k) && !NO_SWITCH.contains(&k.as_str())))
}

/// The switches that this tuning turns on and that put a voltage on the antenna, by `said`, the status of the
/// radio that runs: its driver's file may have changed since it started. A switch counts by its own name or among
/// `switches`, and anything but a plain "off" is on. One that the radio does not have is refused.
pub fn powering<'a>(said: &'a Value, update: &Value) -> Result<Vec<&'a Value>, String> {
    let all = said["limits"]["switches"].as_array().ok_or("this radio does not say what its switches do, so none is changed from here")?;
    let on = |v: &Value| *v != json!(false);
    if let Some((id, _)) = update["switches"].as_object().into_iter().flatten().find(|(id, v)| on(v) && !all.iter().any(|s| s["id"] == **id)) {
        return Err(format!("this radio has no switch {id}"));
    }
    // a radio's program older than the word does not say it: its shipped record does, and with none nobody can tell
    let shipped = SHIPPED.iter().find(|(id, _)| said["driver"]["id"] == *id).and_then(|(_, text)| serde_json::from_str::<Value>(text).ok()).unwrap_or_default();
    let known = |s: &Value| shipped["switches"].as_array().into_iter().flatten().find(|k| k["id"] == s["id"]).is_none_or(|k| k["powers_antenna"] == true);
    let asked = |s: &Value| s["id"].as_str().is_some_and(|id| update.get(id).is_some_and(on) || update["switches"].get(id).is_some_and(on));
    Ok(all.iter().filter(|s| asked(s) && s["powers_antenna"].as_bool().unwrap_or_else(|| known(s))).collect())
}

/// The texts of a folder's files that end in one of `kinds`, by their names: of two alike the first kind stands.
fn texts(dir: &Path, kinds: &[&str]) -> Vec<(String, String, String)> {
    let files: Vec<PathBuf> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|f| f.path()).collect();
    let mut all: Vec<(String, String, String)> = Vec::new();
    for kind in kinds {
        for path in files.iter().filter(|p| p.extension().is_some_and(|x| x == *kind)) {
            let Some(id) = path.file_stem().and_then(|s| s.to_str()) else { continue };
            if !all.iter().any(|(known, ..)| known == id) {
                all.extend(std::fs::read_to_string(path).ok().map(|text| (id.to_owned(), format!("{id}.{kind}"), text)));
            }
        }
    }
    all.sort();
    all
}
fn by_id(texts: &[(String, String, String)]) -> Map<String, Value> {
    texts.iter().map(|(id, _, text)| (id.clone(), text.clone().into())).collect()
}

impl Drivers {
    /// `shipped` is the repository's `drivers/`; `own` may not exist.
    pub fn new(shipped: PathBuf, own: PathBuf) -> Self {
        Self { shipped, own }
    }

    fn known(&self, id: &str) -> Option<Value> {
        serde_json::from_slice(&std::fs::read(self.shipped.join(format!("{id}.json"))).ok()?).ok()
```

### native/server: where a request is let in
```rust
29:pub fn may_switch(update: &Value) -> bool {
30-    update.as_object().is_none_or(|u| u.keys().any(|k| !chooses(k) && !NO_SWITCH.contains(&k.as_str())))
31-}
32-
33-/// The switches that this tuning turns on and that put a voltage on the antenna, by `said`, the status of the
34-/// radio that runs: its driver's file may have changed since it started. A switch counts by its own name or among
35-/// `switches`, and anything but a plain "off" is on. One that the radio does not have is refused.
36-pub fn powering<'a>(said: &'a Value, update: &Value) -> Result<Vec<&'a Value>, String> {
37-    let all = said["limits"]["switches"].as_array().ok_or("this radio does not say what its switches do, so none is changed from here")?;
38-    let on = |v: &Value| *v != json!(false);
39-    if let Some((id, _)) = update["switches"].as_object().into_iter().flatten().find(|(id, v)| on(v) && !all.iter().any(|s| s["id"] == **id)) {
40-        return Err(format!("this radio has no switch {id}"));
41-    }
42-    // a radio's program older than the word does not say it: its shipped record does, and with none nobody can tell
43-    let shipped = SHIPPED.iter().find(|(id, _)| said["driver"]["id"] == *id).and_then(|(_, text)| serde_json::from_str::<Value>(text).ok()).unwrap_or_default();
--
283:pub fn origins(words: &str) -> Result<Vec<String>, String> {
284-    let is = |o: &str| o.strip_prefix("https://").or_else(|| o.strip_prefix("http://")).is_some_and(|h| !h.is_empty() && !h.contains(['/', '*']) && !h.contains(char::is_whitespace));
285-    words.split(',').map(str::trim).filter(|o| !o.is_empty())
286-        .map(|o| if is(o) { Ok(o.to_owned()) } else { Err(format!("--origins: {o} is no origin, such as https://korczis.github.io")) }).collect()
287-}
288-
289-/// Answers at every address until each server is stopped.
290-pub fn run(web: Arc<Web>, servers: &[Server]) {
291-    std::thread::scope(|all| for server in servers {
292-        let web = web.clone();
293-        all.spawn(move || server.serve(&[], move |asked| web.answer(asked)));
294-    });
295-}
--
232:pub fn wish(asked: &mut Asked, most: usize) -> Result<Value, No> {
233-    let sent = asked.body(most).map_err(|_| format!("the body did not come, or is over {most} bytes"));
234-    sent.and_then(|b| if b.is_empty() { Ok(json!({})) } else { serde_json::from_slice(&b).map_err(|e| e.to_string()) }).map_err(|why| No::Wrong(Wrong::from(why)))
235-}
236-/// Why a tuning is refused that came too soon: the page waits for these words and asks again.
237-fn often() -> String {
238-    format!("too many tunes: at most {TUNES_PER_SECOND} per second")
239-}
240-/// A refusal of this program's as the answer to who asked: its status and its words.
241-pub fn refused(no: No) -> Answer {
242-    match no {
243-        No::Wrong(no) if no.refusals.is_empty() => error(400, &no.why),
244-        No::Wrong(no) => json(400, &json!({ "error": no.why, "refusals": no.refusals })),
245-        No::Often => error(429, &often()),
246-        No::Stale(now) => json(409, &json!({ "error": "somebody tuned the radio since: read its state again", "configuration": now })),
```

## The change proposed in B
```diff
diff --git a/native/server/drivers.rs b/native/server/drivers.rs
index aec75d7b..558161f1 100644
--- a/native/server/drivers.rs
+++ b/native/server/drivers.rs
@@ -30,20 +30,39 @@ pub fn may_switch(update: &Value) -> bool {
     update.as_object().is_none_or(|u| u.keys().any(|k| !chooses(k) && !NO_SWITCH.contains(&k.as_str())))
 }
 
-/// The switches that this tuning turns on and that put a voltage on the antenna, by `said`, the status of the
-/// radio that runs: its driver's file may have changed since it started. A switch counts by its own name or among
-/// `switches`, and anything but a plain "off" is on. One that the radio does not have is refused.
-pub fn powering<'a>(said: &'a Value, update: &Value) -> Result<Vec<&'a Value>, String> {
+/// What a tuning turns on that puts a voltage on the antenna.
+#[derive(Debug)]
+pub struct Powering<'a> {
+    /// Where a tuning says it: `switches`, or `settings` for what a radio describes itself.
+    pub part: &'static str,
+    /// Its name there.
+    pub id: &'a str,
+    /// What a listener reads beside it.
+    pub label: &'a str,
+}
+
+/// The switches and settings that this tuning turns on and that put a voltage on the antenna, by `said`, the status of
+/// the radio that runs: its driver's file may have changed since it started. Each counts by its own name or among
+/// `switches` or `settings`, and anything but a plain "off" is on. One that the radio does not have is refused. A
+/// setting that a radio describes itself (`limits.params`) powers the antenna unless it plainly says `powers: false`.
+pub fn powering<'a>(said: &'a Value, update: &Value) -> Result<Vec<Powering<'a>>, String> {
     let all = said["limits"]["switches"].as_array().ok_or("this radio does not say what its switches do, so none is changed from here")?;
     let on = |v: &Value| *v != json!(false);
     if let Some((id, _)) = update["switches"].as_object().into_iter().flatten().find(|(id, v)| on(v) && !all.iter().any(|s| s["id"] == **id)) {
         return Err(format!("this radio has no switch {id}"));
     }
+    let described = said["limits"]["params"].as_array().map_or(&[][..], Vec::as_slice);
+    if let Some((id, _)) = update["settings"].as_object().into_iter().flatten().find(|(id, v)| on(v) && !described.iter().any(|d| d["key"] == **id)) {
+        return Err(format!("this radio has no setting {id}"));
+    }
     // a radio's program older than the word does not say it: its shipped record does, and with none nobody can tell
     let shipped = SHIPPED.iter().find(|(id, _)| said["driver"]["id"] == *id).and_then(|(_, text)| serde_json::from_str::<Value>(text).ok()).unwrap_or_default();
     let known = |s: &Value| shipped["switches"].as_array().into_iter().flatten().find(|k| k["id"] == s["id"]).is_none_or(|k| k["powers_antenna"] == true);
-    let asked = |s: &Value| s["id"].as_str().is_some_and(|id| update.get(id).is_some_and(on) || update["switches"].get(id).is_some_and(on));
-    Ok(all.iter().filter(|s| asked(s) && s["powers_antenna"].as_bool().unwrap_or_else(|| known(s))).collect())
+    let asked = |part: &str, id: &str| update.get(id).is_some_and(on) || update[part].get(id).is_some_and(on);
+    let switches = all.iter().filter(|s| s["powers_antenna"].as_bool().unwrap_or_else(|| known(s))).map(|s| ("switches", &s["id"], &s["label"], "this switch"));
+    let settings = described.iter().filter(|d| d["powers"] != json!(false)).map(|d| ("settings", &d["key"], &d["name"], "this setting"));
+    Ok(switches.chain(settings).filter_map(|(part, id, label, unnamed)| Some(Powering { part, id: id.as_str()?, label: label.as_str().unwrap_or(unnamed) }))
+        .filter(|p| asked(p.part, p.id)).collect())
 }
 
 /// The texts of a folder's files that end in one of `kinds`, by their names: of two alike the first kind stands.
diff --git a/native/server/front.rs b/native/server/front.rs
index 7bf504f1..cfadf55b 100644
--- a/native/server/front.rs
+++ b/native/server/front.rs
@@ -629,11 +629,11 @@ impl Front {
         };
         Ok(Answer::new(status, JSON, said))
     }
-    /// The switch, by its label, that a tuning turns on and that puts a voltage on the antenna of the radio that runs.
+    /// The switch or setting, by its label, that a tuning turns on and that puts a voltage on the antenna of the radio that runs.
     fn powered(&self, way: &Way, radio: &Radio, update: &Value) -> Result<Option<String>, No> {
         let (_, raw) = self.ask_at(way, radio, "/api/switches", None, SWITCHES)
             .map_err(|_| (503, format!("the radio {} did not say what its switches do, so nothing was changed", radio.name)))?;
-        let on = powering(&serde_json::from_slice(&raw).unwrap_or_default(), update).map_err(|why| (403, why))?.first().map(|s| s["label"].as_str().unwrap_or("this switch").to_owned());
+        let on = powering(&serde_json::from_slice(&raw).unwrap_or_default(), update).map_err(|why| (403, why))?.first().map(|p| p.label.to_owned());
         Ok(on)
     }
     /// Whether a radio's job may be kept: what its driver says of its switches is read now, and again when it runs.
@@ -661,6 +661,7 @@ impl Front {
             radio.start.clear(); // which of it is such a switch, nobody can say
             return;
         };
+        radio.start.remove("settings"); // what a radio describes itself stands in no record
         for s in record["switches"].as_array().into_iter().flatten().filter(|s| s["powers_antenna"] == true) {
             let id = s["id"].as_str().unwrap_or_default();
             radio.start.remove(id);
diff --git a/native/server/jobs.rs b/native/server/jobs.rs
index 7fdaf851..e9c2d995 100644
--- a/native/server/jobs.rs
+++ b/native/server/jobs.rs
@@ -219,7 +219,7 @@ pub fn powers(record: &Value, update: &Value) -> Result<Option<String>, String>
     }
     let said = json!({ "driver": { "id": record["id"] }, "limits": { "switches": switches } });
     let on = powering(&said, update)?;
-    Ok(on.first().map(|s| s["label"].as_str().unwrap_or("this switch").to_owned()))
+    Ok(on.first().map(|p| p.label.to_owned()))
 }
 
 /// Whether this job may tune a radio of this driver's record.
diff --git a/native/server/remote.rs b/native/server/remote.rs
index d10ffbe9..dfc99610 100644
--- a/native/server/remote.rs
+++ b/native/server/remote.rs
@@ -44,7 +44,7 @@ use webrtc::peer_connection::{
     RTCPeerConnectionState, RTCSessionDescription,
 };
 
-use crate::drivers::{may_switch, powering};
+use crate::drivers::{may_switch, powering, Powering};
 use crate::gateway::{self, Bridge, Kind, Refused};
 use crate::guests::Guests;
 use crate::log::Went;
@@ -449,14 +449,16 @@ pub fn unpowered(said: &Value, update: &Value) -> Result<Value, Refused> {
 /// The same, refused in the words of `why`, which is told the switch.
 pub fn kept_off(said: &Value, update: &Value, why: impl Fn(&str) -> String) -> Result<Value, Refused> {
     let mut out = update.clone();
-    for s in powering(said, update).map_err(|unknown| Refused::new(403, unknown))? {
-        let (id, label) = (s["id"].as_str().unwrap_or_default(), s["label"].as_str().unwrap_or("this switch"));
-        if said["params"]["switches"][id] != true {
+    for Powering { part, id, label } in powering(said, update).map_err(|unknown| Refused::new(403, unknown))? {
+        let is = &said["params"][part][id];
+        // a setting may hold more than on and off: what it stands at may be sent along, and nothing else
+        let stands = |sent: &Value| !is.is_null() && (*is == true || sent == is);
+        if ![update.get(id), update[part].get(id)].into_iter().flatten().all(stands) {
             return Err(Refused::new(403, why(label)));
         }
-        for at in ["", "/switches"] {
-            if let Some(part) = out.pointer_mut(at).and_then(Value::as_object_mut) {
-                part.remove(id);
+        for at in [String::new(), format!("/{part}")] {
+            if let Some(its) = out.pointer_mut(&at).and_then(Value::as_object_mut) {
+                its.remove(id);
             }
         }
     }
diff --git a/src/front-end.js b/src/front-end.js
index 672dfa87..292ca367 100644
--- a/src/front-end.js
+++ b/src/front-end.js
@@ -2,7 +2,7 @@
 // a range, a toggle for a switch, a list for a choice, a button for an action. Another device brings
 // others, so nothing here names one. What is changed is asked for at once, `onSet(update, descriptor)`;
 // those said to be advanced are folded away, and one that needs another says so while it cannot be used. The values travel in the address too,
-// but for a switch that puts a voltage on the antenna: a link is made by somebody else, so it leaves that one as it is.
+// but for what puts a voltage on the antenna: a link is made by somebody else, so it leaves that as it is.
 // `unmet` says what becomes of one whose need is not met: 'told', it stands there and says so, or 'hidden'.
 (function () {
   const TOGGLE = `<span class="relative w-9 h-5 shrink-0 bg-neutral-quaternary rounded-full peer peer-focus-visible:ring-4 peer-focus-visible:ring-brand-medium peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-default-medium after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand group-disabled:opacity-50"></span>`;
@@ -147,6 +147,11 @@
     const heldBack = (q) => params.filter((d) => d.powers && q.get(d.key) === '1').map((d) => word(d.name));
     /** The switches that put a voltage on the antenna and are on in this tuning, by their keys. */
     const powered = (p) => params.filter((d) => d.powers && P.held(d, p)).map((d) => d.key);
+    /** A tuning that is sent again after a question, without what puts a voltage on the antenna: its "on" may be an old one. */
+    function harmless({ switches, settings, ...rest }) {
+      const without = (all) => Object.fromEntries(Object.entries(all).filter(([id]) => !params.some((d) => d.powers && d.key === id)));
+      return { ...without(rest), ...(switches && { switches: without(switches) }), ...(settings && { settings: without(settings) }) };
+    }
     /** What the address asks of this device; what it says of another one is left out. */
     const says = (d, v) => d.kind !== 'range' || (v.trim() !== '' && Number.isFinite(Number(v))); // `lna=loud` asks for nothing, not for the least
     const fromUrl = (q) => P.update(valued().filter((d) => q.has(d.key) && !d.powers && says(d, q.get(d.key))).map((d) => [d, d.kind === 'switch' ? q.get(d.key) === '1' : P.fit(d, q.get(d.key))]));
@@ -158,7 +163,7 @@
     /** Every setting of a tuning by its key, a switch as 0 or 1. */
     const values = (p) => Object.fromEntries(valued().map((d) => [d.key, P.held(d, p)]).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'boolean' ? Number(v) : v]));
     const text = (p) => window.WaveglassFrontEnd.text(Object.fromEntries(valued().filter((d) => d.group === 'gain').map((d) => [d.key, d.kind === 'switch' ? !!P.held(d, p) : P.held(d, p)])));
-    return { paint, show, fill, unpower, refuse, working, read, heldBack, powered, fromUrl, toUrl, values, text };
+    return { paint, show, fill, unpower, refuse, working, read, heldBack, powered, harmless, fromUrl, toUrl, values, text };
   };
   /** A frame's gains in words: the stages with their dB, and the switches that are on. */
   window.WaveglassFrontEnd.text = (gain) => {
diff --git a/src/gear/params.js b/src/gear/params.js
index 1c5a4df0..af52196c 100644
--- a/src/gear/params.js
+++ b/src/gear/params.js
@@ -9,7 +9,8 @@
 //          'many'     options               any of them, or none
 //          'action'                       a button; it keeps no value
 //          'text'     hint, secret, needed   words: an address, a name; `needed`: not without one
-//     powers     true: a switch that puts a voltage on the antenna. It is said beside it, and it starts off
+//     powers     true: a switch that puts a voltage on the antenna. It is said beside it, and it starts off. A setting
+//                that a device describes itself counts as one unless it says `powers: false`, and no other kind may
 //     confirm    a sentence the reader says yes to first: for an action that cannot be taken back
 //     help       a sentence under it
 //     needs      { key, is: [values] }: it works only while an earlier switch or choice holds one of these
@@ -36,6 +37,7 @@
     if (!text(d.name)) return `${d.key}: no name`;
     if (!KINDS.includes(d.kind)) return `${d.key}: kind ${d.kind}`;
     if (!flag(d.advanced) || !flag(d.guest)) return `${d.key}: advanced and guest are true or false`;
+    if (d.powers && d.kind !== 'switch') return `${d.key}: only a switch may put a voltage on the antenna; say powers: false where it does not`;
     if (d.confirm !== undefined && (typeof d.confirm !== 'string' || !d.confirm || d.kind !== 'action')) return `${d.key}: only an action asks first, in words`;
     if (d.needs !== undefined && !(d.needs && typeof d.needs.key === 'string' && Array.isArray(d.needs.is) && d.needs.is.length)) return `${d.key}: needs a key and the values it may have`;
     if (d.kind === 'range') {
@@ -101,7 +103,7 @@
       ...(limits.gains || []).map((x) => ({ key: x.id, name: x.label, kind: 'range', min: x.min, max: x.max, step: x.step, default: x.default, unit: 'dB', group: 'gain', via: 'gains', guest: true })),
       // a switch may put a voltage on the antenna or drive an amplifier: not a guest's, unless it says so
       ...(limits.switches || []).map((x) => ({ key: x.id, name: x.label, kind: 'switch', default: x.default && !x.powers_antenna, ...(x.powers_antenna && { powers: true }), group: 'gain', via: 'switches', guest: x.guest === true })),
-      ...(limits.params || []).map((x) => ({ ...x, via: 'settings' })),
+      ...(limits.params || []).map((x) => ({ ...x, via: 'settings', powers: !x || x.powers !== false })),
     ];
     const params = []; const refused = [];
     for (const d of all) {
```

### native/server/web.rs: what stands before every answer (origins, hosts)
```rust
        _ => return Err((404, "not found".into())),
    })
}

impl Web {
    /// The answer to one request. It blocks while a bridge is asked; a stream runs after it, as the answer is sent.
    pub fn answer(&self, asked: &mut Asked) -> Answer {
        let origin = asked.header("origin").to_owned();
        let named = self.origins.contains(&origin);
        let mut answer = self.route(asked, &origin, named).unwrap_or_else(no).with("Cache-Control", "no-store");
        if !self.origins.is_empty() {
            answer = answer.with("Vary", "Origin");
        }
        if named { answer.with("Access-Control-Allow-Origin", &origin) } else { answer }
    }

    fn route(&self, asked: &mut Asked, origin: &str, named: bool) -> Result<Answer, No> {
        let whole = asked.path.clone();
        let path = whole.split('?').next().unwrap_or_default();
        let id = query(&whole, "bridge");
        match (asked.method.as_str(), path) {
            ("OPTIONS", _) if !named => return Err((403, "this site may not use this radio: --origins names those that may".into())),
            ("OPTIONS", _) => return Ok(Answer::empty(204).with("Access-Control-Allow-Methods", "GET, POST")
                .with("Access-Control-Allow-Headers", "Authorization, Content-Type").with("Access-Control-Max-Age", "600")),
            // a browser sends a plain POST for any site without asking first, and names the site; a program names none
            ("POST", "/api/tune") if !origin.is_empty() && !named && !own_page(origin, asked.header("host")) =>
                return Err((403, "this site may not tune this radio: --origins names those that may".into())),
            // a plan is only looked at, so a site that may not tune may still ask
            ("POST", "/api/tune" | "/api/plan") | ("GET", _) => {}
            _ => return Err((404, "not found".into())),
        }
        match (path, &self.page) {
            ("/" | "/index.html", Some(at)) => return page(at, &query(&whole, "lang")),
            ("/rhai.wasm" | "/profile.wasm", Some(at)) => return crate::front::file(&at.with_file_name(&path[1..]), "application/wasm"),
            ("/assets/maplibre-gl.js" | "/assets/maplibre-gl.css", Some(at)) =>
                return crate::front::map_asset(at, path),
            ("/healthz", _) => return Ok(say(200, &json!({ "ok": true }))),
            ("/api/bridges", _) => return Ok(self.bridges(&id)),
            _ => {}
        }
        // the radio's program may read protocols of one's own beside the shipped ones: it says which, here or elsewhere
        if let Some(told) = document(&self.root, &whole).filter(|_| path != "/api/protocols") {
            return told;
        }
        match &self.radios {
            Radios::Own(own) if !id.is_empty() && own.about()["id"] != id => Err((503, format!("no radio bridge {id} is known here"))),
            Radios::Own(own) => own.answer(asked),
            Radios::Far(gateway) => {
                let sent = if asked.method == "POST" { body(asked, TUNE_MAX)? } else { Vec::new() };
                far(gateway, asked, path, &id, &sent)
            }
pub fn own_page(origin: &str, host: &str) -> bool {
    let Some((scheme, at)) = origin.split_once("://") else { return false };
    if !["http", "https"].contains(&scheme) || at.is_empty() || !at.eq_ignore_ascii_case(host) {
        return false;
    }
    let name = match at.strip_prefix('[') {
        Some(six) => six.split_once(']').map_or("..", |(n, _)| n), // ".." is no name at all
        None => at.rsplit_once(':').map_or(at, |(n, _)| n),
    }.to_ascii_lowercase();
    scheme == "https" || !name.contains(['.', ':']) || name.ends_with(".local") || name.ends_with(".ts.net") || name.parse::<IpAddr>().is_ok()
```
