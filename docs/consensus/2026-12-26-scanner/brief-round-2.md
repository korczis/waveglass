# Round 2: the owner added a constraint, and you now read each other

The owner, verbatim: "melo byt dry, composable, nebranim se klidne i radikalnimu prepis, ale at je to dry a resuable"
(it should be DRY and composable; I do not object even to a radical rewrite, but it must be DRY and reusable)

The owner then decided, verbatim: "get completely rid off, part everything to rust/rhai" (get rid of it completely, port everything to Rust and Rhai).
So this is settled, do not argue it: no Python at all, tests and helpers included; logic in Rust, native and wasm from the same source; what a user may
want to change (bands, detection rules, classification, watch rules, sweep plans) in Rhai. JavaScript stays only where the browser gives no other
way (DOM, ECharts, AudioWorklet, WebUSB glue); say how thin, and which of today's page modules become Rust.

Measured today (lines): server Python 3515, its tests 3115 + 125; page JS 6101; build and gate scripts 5199 (.mjs); browser and script tests 7747; Rust 669; Rhai 118.
Already under way in open branches, about 8400 new lines, not to be designed twice: the MCP server in Rust with a Rust coverage gate; the rendezvous, the remote side, the
contract and the gateway in Rust. Still Python everywhere: the radio worker (SoapySDR), drivers, simulator, station names, the HTTP server beside the radio, tests.
SoapySDR has a C API, so Rust can call it; `sim.py` is numpy-based.

Below are the original brief and the three round 1 answers. Do not use tools and do not write files. Answer in Markdown, at most 1500 words:

A. **Verdict on the others.** For each of the other two: the best idea you adopt, and the one claim that is wrong or unproven, with the arithmetic or reason. Correct yourself too.
B. **The composable core.** The smallest set of primitives from which band scan, wide sweep, watch list, "what is new", recorder, decoders (433 MHz, ADS-B, RDS) and today's
   listening receiver are all compositions. Give Rust traits or types with signatures, and show three of those written as compositions. What is one thing, defined once
   (types, schema, tool and endpoint descriptions, CLI flags, UI form, docs), and what is generated from it? Name the source of truth.
C. **What is deleted.** Today: a Python server (radio.py, web.py, gateway.py, stations.py, devices.py, mcp_server.py), page modules (scanner.js, activity.js, stations.js, pan.js,
   usb.js, demo.js), Rust kernels compiled native and wasm. Facts: the frame's fields are built three times (server, demo, USB), and station names, peak folding and channel occupancy
   are decided partly in Python and partly in JS. Is a radical rewrite right, or a strangler? Say which modules die, in which order, and how each step stays shippable.
D. **Crates and reuse.** The crate or package layout, what runs native and wasm alike, what someone else could use without waveglass, and the rule or test that keeps it DRY.
E. **UI composition.** The few components from which 6 GHz overview, band view and one channel are the same view at another zoom.
F. **Decide.** Your final order of work (six slices at most, the first useful alone), and the three points on which the council must not split the difference: state each as a yes/no question with your vote.
