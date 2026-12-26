# Question: one device model for a software-defined radio page

You are a senior interaction designer. Answer from this text (and the picture, if attached) only; do not read files or run tools.

Public, open-source page "waveglass": spectrum, waterfall and receiver in the browser. Flowbite 4 (semantic tokens), Tailwind 4, Alpine.js, bilingual English and Czech, used on a wide screen and on a phone.

## Today
- Top bar: search, a button with the current radio's name and state (opens a panel), Listen.
- Left: a 64 px rail of icon + label buttons (Tune, Memories, Radio, Sound, Flipper, About); beside it a 256 px pane showing one of them. On a phone the rail is a bottom bar and the pane is a drawer.
- The radio panel (416 px, a sheet on a phone) stacks: Simulated radio; "By its address" (field + Connect); "Radio on this computer" (a button "Connect a HackRF" and a button "Connect a Flipper"); "Radios over the internet" (list, a key field always shown, Disconnect).
- Every product has its own button, and one product has its own item in the rail and its own Connect button there as well.
- A green dot means "available" on one row and "in use" on another; a row stays green while the top bar says "reconnecting"; the key field is shown when no radio that needs a key is chosen.

## Fixed by the owner
1. One store changed only by named events; every surface is drawn from it.
2. Devices are data: a registry where each says its connection (built in, this server, network address, USB, serial, internet), its state and its capabilities (receives a band, tunes, has a screen, has buttons, has files, listens for remotes, transmits, needs a key). No product name in generic UI. One "Add a device" action, no button per product.
3. Parameters come from descriptors {key, name, kind: range|switch|choice|action, min, max, step, unit, default, group, advanced, guest}. One renderer. A new radio needs no change to the UI.
4. More than one device can be connected at once: one gives the page its spectrum, another (a handheld with a screen, keys and files) is only operated. Later: devices reached remotely, and devices shared with a guest.

## Constraint
WebUSB's requestDevice() and Web Serial's requestPort() each open the browser's own chooser and each needs a click. They cannot share one chooser. Already permitted devices can be listed without a click (getDevices(), getPorts()).

## Answer these, each in 2-5 sentences, concretely
A. Choosing: how is the one list built (order, grouping, what a row says, what a click on a row does for a device that gives a spectrum and for one that is only operated)?
B. "Add a device": what opens, in what order, how are the two browser choosers named without product names?
C. States: the full set of states of one device and how each is shown (word, shape, colour, place), and what must never be shown together.
D. Failure and recovery: where the reason stands, what the button offers, what the page keeps showing.
E. Parameters: what is shown at once and what is folded, how a change is applied (live or with Apply), limits, units, reset to default, actions that are risky.
F. The rail and the pane: which items, what the device pane holds, how two connected devices are switched between, what happens on a phone.
G. The look of the left pane (bands, signals, settings): the 5 changes with the largest effect.
H. Which of your answers rest on WCAG 2.2, WAI-ARIA APG, ISO 9241-110:2020 or Nielsen's heuristics? Name the exact criterion, pattern or heuristic, and only what it really says. Say "my judgement" for the rest.
I. The strongest argument against your own proposal.
At most 900 words.
