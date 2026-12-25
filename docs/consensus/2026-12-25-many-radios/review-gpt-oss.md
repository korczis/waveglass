# Review by gpt-oss 20b (run locally with Ollama), 2026-12-25

Its answer to `brief.md`, as it came. Codex and Gemini were asked too and gave none: Codex was at its
usage limit, and Gemini's command line no longer serves this kind of account.

**1. Driver / Profile / Radio split & Rhai‑vs‑JSON boundary**

*Failure* – The current split forces the driver script to be pure, leaving all “runtime” behaviour (e.g. discovery hints, on‑start side‑effects) in the server code. This creates two pain points:  
&nbsp;&nbsp;• The server must duplicate the logic that the driver script already knows (e.g. how to identify a “good” RTL‑SDR vs a “bad” USB stick).  
&nbsp;&nbsp;• The page cannot react to hooks (e.g. show “Device found but busy” before the worker is ready).

*Fix* – Treat the driver script as a **configuration bundle** that returns a record *and* an optional table of hook closures. The record remains pure JSON‑compatible (so it can be cached, signed, or validated). Hooks (`on_found`, `on_start`, `on_error`) are functions that the server will call with the device context.  
&nbsp;&nbsp;• `on_found` can return a string to display in the “found devices” list.  
&nbsp;&nbsp;• `on_start` can perform one‑off configuration (e.g. set a bias tee) before the worker starts.  
&nbsp;&nbsp;• All hooks are optional; the server falls back to defaults if missing.  
&nbsp;&nbsp;This keeps Rhai responsible for device semantics while preserving a clean JSON boundary for the machine.

---

**2. Process‑per‑radio worker contract**

*Failure* – HTTP on loopback with a port chosen at runtime and announced on stdout is fragile:  
&nbsp;&nbsp;• Port allocation is racey if many workers start simultaneously; two workers could pick the same free port.  
&nbsp;&nbsp;• Audio, SSE and IQ streams must share the same TCP connection or use separate ones, complicating a proxying parent.  
&nbsp;&nbsp;• The contract requires the worker to be reachable by IP, which is unnecessary when the parent and worker run on the same host.

*Fix* – Replace the loopback HTTP with a **Unix domain socket (UDS)** or **stdio JSON RPC**.  
&nbsp;&nbsp;• The parent creates the socket or spawns the worker with a pipe, guaranteeing exclusive access.  
&nbsp;&nbsp;• Control messages (tune, stop, status) stay on the RPC channel.  
&nbsp;&nbsp;• Raw audio/IQ can be sent over a separate UDS (or pipe) that the worker opens after the control socket is ready.  
&nbsp;&nbsp;• UDS gives the kernel’s IPC guarantees, no port conflicts, and works even when the host reboots or the worker is restarted.  
&nbsp;&nbsp;If HTTP is still required (e.g. for external tools), expose a thin HTTP proxy that forwards to the UDS, but keep the native IPC for internal use.

---

**3. Supervisor state machine pitfalls**

*Failure* – The proposed states (off, starting, ready, busy, failed) are fine, but the transitions ignore race conditions:  
&nbsp;&nbsp;• **Disable while starting** – a user clicks “off” during `starting`; the supervisor must abort the launch cleanly.  
&nbsp;&nbsp;• **Unplug** – the device disappears while the worker is running; the worker should receive a signal (e.g. `SIGUSR1`) and exit gracefully.  
&nbsp;&nbsp;• **Two radios on one device** – the current “device may be held by one radio only” rule can be violated if a radio crashes and the lock isn’t released.  
&nbsp;&nbsp;• **Parent crash** – orphaned workers can remain running, leading to stale device handles.  
&nbsp;&nbsp;• **Restart storms** – repeated rapid failures can overload the OS scheduler.

*Fix* –  
&nbsp;&nbsp;1. Persist a **device‑to‑radio map** in the registry (e.g. JSON).  
&nbsp;&nbsp;2. Use atomic file writes and a watchdog process that monitors the registry and the OS (via `udev`) for device changes.  
&nbsp;&nbsp;3. On a crash, the supervisor should send a `SIGTERM` to all workers and wait with a timeout; if still alive, `SIGKILL`.  
&nbsp;&nbsp;4. Implement an exponential backoff **capped at a hard limit** (e.g. 5 min) and a *cool‑down* period before allowing a new start.  
&nbsp;&nbsp;5. Protect against racey starts by holding a per‑device mutex during the `starting` phase; only one radio can request `start` for that device at a time.  
&nbsp;&nbsp;6. For unplug detection, use `udev` events to send a “device‑removed” message to the supervisor, which then marks the radio as failed and cleans up.

---

**4. USB identity & naming**

*Failure* – Cheap dongles often share the same serial number, so a radio configured as “RTL‑SDR #1” may switch to a different physical USB port after a replug and the server will think it’s a different device. This breaks persistence and may cause double‑use.

*Fix* –  
&nbsp;&nbsp;1. **Primary key**: use the *USB device node path* (`/dev/bus/usb/001/002`) plus the *serial* if present.  
&nbsp;&nbsp;2. **Secondary key**: store the *bus+address* pair.  
&nbsp;&nbsp;3. When serial is missing, fall back to bus+address and generate a deterministic hash as a fallback name.  
&nbsp;&nbsp;4. Expose a **“device fingerprint”** on the UI that shows both keys; the admin can rename the radio only after the fingerprint is stable.  
&nbsp;&nbsp;5. When a replug occurs, the supervisor compares the new fingerprint to the stored one; if unchanged, the radio keeps its ID; if changed, the radio is flagged as *ambiguous* and the admin must resolve.

---

**5. Admin key management**

*Failure* – Storing the key in plain text, presenting it via a query string, and using plain HTTP on a LAN opens multiple vectors:  
&nbsp;&nbsp;• CSRF – a malicious page can force a change by sending a crafted request.  
&nbsp;&nbsp;• DNS rebinding – an attacker on the same LAN can redirect the client to a private IP.  
&nbsp;&nbsp;• Plain HTTP – eavesdropping or man‑in‑the‑middle attacks.

*Fix* –  
&nbsp;&nbsp;1. **Secure storage** – keep the key in an OS key‑ring (e.g. `systemd‑secret`, macOS Keychain, Windows Credential Locker) or encrypt it with a passphrase on disk.  
&nbsp;&nbsp;2. **Transport** – serve the site over **HTTPS** only. Use a self‑signed cert for LAN deployments and enforce HSTS.  
&nbsp;&nbsp;3. **CSRF protection** – issue a *same‑site* cookie containing a CSRF token and require it in POST/PATCH/DELETE bodies or headers.  
&nbsp;&nbsp;4. **API key rotation** – expose `/api/admin/rotate-key` protected by the current key; the endpoint invalidates old tokens and generates a new one.  
&nbsp;&nbsp;5. **Client‑side** – the web UI stores the key in `sessionStorage` only after a successful login and never exposes it in URLs.  
&nbsp;&nbsp;6. **Network isolation** – if LAN‑only, add a configuration flag that disables all admin routes for non‑loopback IPs, and log any admin access from external networks.

---

**6. Extensibility tooling**

*Failure* – Without a minimal driver template and a clear validation process, contributors will produce broken drivers that crash the server.

*Fix* –  
&nbsp;&nbsp;1. Provide a **template driver** (`driver_template.rhai`) that contains the required fields (`name`, `profiles`, `match`, `record`) and optional hooks (`on_start`).  
&nbsp;&nbsp;2. Implement a CLI command `waveglass check-driver <driver-id>` that:  
&nbsp;&nbsp;&nbsp;&nbsp;a. Loads the driver script in a sandboxed Rhai context.  
&nbsp;&nbsp;&nbsp;&nbsp;b. Validates the JSON schema of the returned record.  
&nbsp;&nbsp;&nbsp;&nbsp;c. Runs `match()` against a *mock device* (bus+address, serial).  
&nbsp;&nbsp;&nbsp;&nbsp;d. Reports errors with line numbers and a human‑readable message.  
&nbsp;&nbsp;3. Ship **three example drivers**:  
&nbsp;&nbsp;&nbsp;&nbsp;a. Basic RTL‑SDR.  
&nbsp;&nbsp;&nbsp;&nbsp;b. HackRF with gain‑stage presets.  
&nbsp;&nbsp;&nbsp;&nbsp;c. Simulated radio (pure JSON, no hardware).  
&nbsp;&nbsp;4. In the README, describe how to add a new driver: copy the template, edit the fields, run `waveglass check-driver`, then place it in the plugin folder.  

---

**7. Testing & Benchmarking**

*Tests* –  
1. **Driver validation** – ensure malformed JSON or missing required keys fail with clear messages.  
2. **Supervisor state machine** – unit tests that trigger each transition, including failure during `starting` and unplug events.  
3. **Race condition simulation** – concurrently toggle a radio on/off to verify no double‑start.  
4. **API idempotency** – PATCH with stale revision must return 409 and the current state.  
5. **Security** – test that requests without a CSRF token are rejected and that the admin key cannot be guessed.

*Benchmarks* –  
1. **Audio/IQ streaming throughput** – measure bytes per second over the worker IPC for 32 kHz and 2 MHz bandwidths.  
2. **Startup latency** – time from issuing `POST /api/radios` to the worker being `ready`.  
3. **Supervisor restart latency** – time to recover a worker after a crash.  
4. **API load** – number of concurrent admin requests before response latency > 200 ms.  

These tests and benchmarks give the most confidence about correctness, performance, and robustness.

---

**8. Minimal first slice & what to cut**

*First slice* –  
1. **Rust HTTP server** that serves the static page and the API endpoints for listing, adding, deleting, and toggling radios.  
2. **Driver registry** that loads built‑in and user drivers from a folder, validating them with `waveglass check-driver`.  
3. **Supervisor** that spawns a single Python worker per radio, communicates via a Unix domain socket, and handles `start`/`stop`.  
4. **Persistence** – simple `radios.json` with schema version, written atomically.  
5. **UI** – a single page with a table of radios, an “Add” button that lists found devices, and on/off switches.

*Cut for now* –  
- Complex RDS parsing and protocol handlers.  
- Advanced DSP features that depend on native Rust libraries.  
- Audio/SSE proxying through a parent proxy (use raw UDS streams instead).  
- Full-blown plugin dependency resolution (e.g. a driver depending on another driver).  
- Admin key rotation UI (add later).  
- Extensive device discovery beyond USB `udev` events.  

By focusing on the core loop (server ↔ worker ↔ device) we avoid unnecessary complexity, can ship a usable product quickly, and provide a clean base for future extensions.
