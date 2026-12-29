---
title: The topology: who connects to what
description: The seven ways to run waveglass (a radio host, radio bridges and a web server, the simulated radio, the public demo, a HackRF over WebUSB, your radio from the public page, a radio behind NAT) and which protocol runs on each connection between the radio, the server, browsers, scripts and agents.
---

## Seven ways to run it

The same page runs in seven arrangements. What changes is where the IQ comes from and where the
receiver runs; the page, its controls and its tools stay the same, and it always says which
source it is on (a simulated one says SIMULATED, everywhere). Pick an arrangement in the figure:
it draws the roles and connections that arrangement uses, and a card opens its page. The roles are roles, not
machines: one computer can play several.

<!-- spec:figure -->

## A radio host

A machine next to the radio runs `waveglass serve` (how to set it up is in
[the hardware guide](guide:hardware)). A process for each radio owns its device: it opens the radio
when the first viewer or listener arrives and releases it {{idle_release_s}} s after the last one
leaves, so other SDR software can use it in between. Everyone shares that radio, which is the
point of the [shared server](feature:shared-server).

- **Browsers** load the page from the host and get the spectrum frames as Server-Sent Events
  ([the stream](operation:get-api-stream)), the audio as 48 kHz PCM
  ([the audio stream](operation:get-api-audio)), and tune with
  [a tuning request](operation:post-api-tune): the last change wins, and when the host sets
  `WAVEGLASS_TOKEN` a tuning request must carry it: the page asks for it once and keeps it. A page
  follows what another viewer or an agent tunes.
- **Demodulate in the browser** (`rx=browser`) moves the receiver into the page: the host sends
  the channel itself ([the IQ stream](operation:get-api-iq): {{dsp_rate_ks}} kS/s, 16-bit I and Q,
  {{iq_mbps}} MB/s) and a Web Worker demodulates it with algoglyph's receiver as wasm; after three
  failed streams in a row the host's receiver takes over again ([the feature](feature:browser-receiver)).
- **Scripts** call [the HTTP API](catalogue:operations) with any HTTP client; the API describes itself as
  OpenAPI at `/openapi.json`.
- **Agents** run the MCP server `waveglass mcp` over stdio; it reaches the host through the
  same HTTP API at `WAVEGLASS_URL`, and offers [the MCP tools](catalogue:tools), from
  [the radio's status](tool:status) to [listening](tool:listen).
- **A TLS proxy** in front gives browsers a secure origin, which they require before they grant an
  AudioWorklet; on plain HTTP from another machine the page plays through scheduled audio buffers
  instead, which works but buffers more.

The host listens on its loopback by default (port {{port}}); `--addr` names the addresses to
listen on, so the proxy, or the network, reaches it only where you say.

## Radio bridges and a web server

The radio and the page need not share a machine. A machine with a radio runs the server as
[a radio bridge](feature:sdr-bridges) (`waveglass bridge`): the radio and [the HTTP API](catalogue:operations),
without a page. Another machine runs it as a web server (`waveglass web`): the page and the same API,
without a radio or SoapySDR. A request goes to the bridge its `?bridge=` names, and streams
pass through as they come. When the web server reaches more than one bridge, the selector in the top bar lists them, and
the one you choose stays in the page's address. [The list](operation:get-api-bridges) is also
[a tool for agents](tool:bridges).

A web server finds bridges in two ways, and reaches no other address:

- **By UDP broadcast** (`--discover` on both sides, off by default: a radio does not announce
  itself unasked). A bridge sends a beacon every {{beacon_every_s}} s to port {{discovery_port}}: its id,
  its name, its port, its radio and whether tuning needs a token. It carries no host name and no address; the
  web server takes the bridge to be where the datagram came from, lists it once the machine there
  answers with the same id, and forgets it {{beacon_expire_s}} s after the last one. A web server on the
  bridge's own machine finds it too, even with no network, and a bridge that only its own machine
  reaches is announced to nobody else. The contract is
  [server/bridge-beacon.schema.json](file:server/bridge-beacon.schema.json).
- **By configuration** (`--bridges http://radio.example:8073`), for a network that carries no
  broadcast, such as a VPN or another subnet.

Discovery authenticates nobody. Whoever is on the network can announce a bridge and forge the
address it seems to come from. A forged address can make the web server send it short,
rate-limited questions of one fixed path, and nothing is listed unless a bridge of that id answers there;
that says a bridge runs there, not whose it is. So a configured bridge always comes before one that
was only heard, and an access token goes only to a configured one: a bridge that needs a token to
tune must be named in `--bridges`. HTTP to a bridge is not encrypted: use `https://` addresses outside a
network you trust.

## The simulated radio

`waveglass bridge --device driver=sim` runs on the seeded simulator instead of a device: it
puts [the invented stations](catalogue:stations) on the air, so every browser,
script and agent sees exactly what it would see with a radio, and CI runs the whole page against
it in a real browser. Nothing else in the topology changes.

## The public demo on GitHub Pages

[The public demo](feature:public-demo) has no server at all. GitHub Pages serves the static site;
the page asks for `app/api/status`, which the static site answers with a file that is not JSON, so
the page knows no radio host stands behind it and runs its own simulator. A server that is only slow
is waited for: after ten seconds the page says so, goes on asking, and offers the simulator by hand.
Until then the controls that need a radio are off.
When you listen, the
stations within the receiver's reach go on the air as {{dsp_rate_ks}} kS/s IQ through algoglyph's
transmitter, and algoglyph's receiver demodulates them: both as wasm in a Web Worker of your
browser, so a block of DSP never stalls the page.

## A HackRF over WebUSB

[A HackRF over WebUSB](feature:webusb-hackrf) puts a HackRF plugged into the browser's own
computer behind the same public page, in Chrome or Edge: no server. The page speaks libhackrf's
vendor requests itself (receive only), draws the spectrum from the radio's 8-bit IQ and posts each
transfer to the Worker, where the receiver demodulates the station you listen to; at most
{{usb_queue}} blocks wait for it, and more are dropped and counted. The radio opens only when you
click, and Disconnect releases it. A program that holds the radio, the radio host's server
included, must let it go first.

## Your radio from the public page

A computer that reaches the radio, on its network or over a VPN, can open it from
[the public page](site:app/) with nothing in between: the page asks [the same HTTP API](catalogue:operations) as the
radio's own page does. Two sides agree to it. The browser asks its user once whether the page may reach the
local network (Chrome and Edge), and the radio names the sites it lets in with `--origins`; it lets
in none by default, because otherwise any page a listener opens could read or tune it through
their browser. The [radio selector](feature:radio-selector) keeps the address in this browser and says which
of the two refused. The page is a secure origin, so it plays through an AudioWorklet where the
radio's own page on plain HTTP cannot.

## A radio behind NAT

A radio at home opens from the public page although no address of it can be
reached from outside. Four programs take part:

- **The radio's side** (`waveglass remote`), beside a radio host. It asks the rendezvous for callers
  and holds the question open, so it only ever connects outwards. It reaches the radio by
  [the HTTP API](catalogue:operations), as a web server does.
- **The rendezvous** (`waveglass rendezvous`), a small program that may run at home too. It keeps the list of
  radios waiting now, with what each covers and demodulates, and passes one offer and one answer
  between a page and a radio. No spectrum, sound or tuning goes through it, and it writes nothing down.
- **The gate** (`waveglass gate`), the rendezvous's public address when it runs at home. It passes on the list
  and a call, and nothing else. `waveglass uplink`, beside the rendezvous, fetches them from it, so home
  opens no port.
- **The page**, which asks for the list, filtered by what is tuned when you say so, and calls one.

The two then connect directly over WebRTC: ICE with STUN finds the way through the NATs, and DTLS
encrypts it. Frames, audio and questions are three data channels; what is late is dropped, not
queued. Between two networks whose NATs both change the port for each peer (many mobile networks do) there is
no direct way; there the radio's side can wait at a TURN relay, which passes on what it cannot read.

A connection is not yet a radio, so the page asks the radio's own status before it says it is connected.
A call that comes to nothing names one of two reasons: no direct way was found between the two networks, or a
connection stood and the radio did not answer on it.
When the radio's program starts again, the stream is opened anew over the same connection. The time limits
of a call are [proven](https://github.com/korczis/waveglass/blob/main/proofs/Waveglass/Budget.lean) to fit into each other: the radio's side answers before the rendezvous gives
the caller up, and keeps no place for a page that has given up.

The page does not give up. A radio that is away, restarting or full is called again after 1, 2, 5 and
10 seconds and then every 12 to 15, and at once when the browser says the network is back; the pauses are
[proven](https://github.com/korczis/waveglass/blob/main/proofs/Waveglass/Patience.lean) to keep one page under six calls a minute, of the 30 a rendezvous
lets one radio have. Only a refusal that a new call cannot change ends it: a wrong key, or a radio that
wants one. A page that is left says so, and its place is free for the next listener. The link keeps the
radio all the while: share `app/?remote=<radio>`, and it opens the radio whenever the radio is there.

To let somebody tune, connect with the key and press "Copy a link with the key". The link is
`app/?remote=<radio>#key=<key>`. A browser sends what stands after the `#` to no server; the page reads it,
takes it out of the address bar and, once the radio has taken it, keeps it in that browser, so the next
visit needs only `app/?remote=<radio>`. `?remote=<radio>&key=<key>` works too, but a key written that way
reaches the web server that serves the page. The link is the key itself: whoever gets it can
tune, and pass it on, until the owner sets another `WAVEGLASS_REMOTE_KEY` and starts the radio's side again.

Who may do what is the owner's choice. With `WAVEGLASS_REMOTE_LISTEN=all` everyone sees the
spectrum and hears the sound; a tune always needs the key. The key stays in the browser: it signs
the fingerprint of that browser's own end of the encrypted connection, so the proof is of no use to
the rendezvous or on another connection. A direct connection shows each side the other's public
address, and the stations a radio hears say roughly where it stands.

## A device shown to a friend

[One link](feature:guest-link) shows a device with a screen and buttons, plugged into your computer, in a friend's page.
Your page is its host: it stays open, and it alone reaches the device. The two pages meet in a room at the gate, two
short lists in memory asked by HTTPS requests that wait, so it works where UDP is blocked too. Every item is sealed with
a key that stands behind the `#` of the link, so the gate passes on what it cannot read, and each side signs what it says.

The friend sees each screen as it changes, and a button they press is pressed on the device at once. Your page makes the
press, lists who made which, and stops all of them when you say so. Whoever has the link can press everything on the device;
on a Flipper that includes sending on the air and typing into the computer it hangs on.
[Proven](https://github.com/korczis/waveglass/blob/main/proofs/Waveglass/Share.lean): presses are made in their order, none
twice, none after one that is missing, none more than 5 seconds old, and none that was sent before you stopped them or changed
what a press does. The age is told by your clock alone, from a word your page gave that guest.

With **Confirm each press** a button is a wish: it waits in your page beside the live picture, and one word of yours is one
press. You turn it on in the sharing pane, or start the program that serves the page with `WAVEGLASS_GUEST_PRESSES=confirm`.
Nothing the friend or the gate sends can change it. The link works until you revoke it.

The gate has 32 rooms and knows no accounts. Rooms already open go on whatever happens, and so do the radios. When all are
taken your page says that the meeting place is full and asks again by itself. A room its host has left is free after 90
seconds, one no guest came to after 30. The host waits in places of its own, so many guests do not
keep it out.

One caller can have 4 rooms open and 11 requests waiting, where the gate knows who calls. That is a setting,
`WAVEGLASS_GATE_CALLERS`: `peer` where nothing stands before the gate, or the name of a header that the proxy before it sets
itself, whatever a client sent. The gate keeps no address, only a keyed digest of it in memory, and of IPv6 the network (/64).
**The public gate has it off, so there only the bounds for all callers together hold, and a stranger can take all rooms.**
It runs on Gigalixir, which
[says](https://docs.gigalixir.com/faq/client-ip-address) in which headers the address is, but not that one a client sends is
replaced. A made-up address would pass the bound, or use up somebody else's.

A gate older than this one has no rooms at all, and the page says that sharing is not available there.

## Agents everywhere: WebMCP

In every arrangement the page also offers its tools to an agent in the same browser, over
WebMCP (`document.modelContext`): the same names, descriptions and schemas as the stdio server,
answered from the radio the page shows. On the public demo an agent tunes, reads RDS and listens
with no server at all. [Every entity](tool:entity) of this site is one of those tools too.

## Which protocol on which connection

Every connection of the figure, with the arrangements it belongs to; an operation of the HTTP
API opens its page, with its parameters and responses.

<!-- spec:connections -->
