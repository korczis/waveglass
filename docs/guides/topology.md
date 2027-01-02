---
title: The topology: who connects to what
description: The seven ways to run waveglass (a radio host, radio bridges and a web server, the simulated radio, the public demo, a HackRF over WebUSB, your radio from the public page, a radio behind NAT) and which protocol runs on each connection between the radio, the server, browsers, scripts and agents.
---

## Abstract

A radio stands where its antenna is, and its listeners are somewhere else. This article describes the
seven ways waveglass joins the two, and which protocol runs on each connection. It then takes the
hardest of them apart: a radio at home, behind a network that nobody can call from outside. It says
when two such networks find a direct way and when they cannot, how long each part of a call may take so that
no part waits for one that has given up, how a page calls again without wearing the radio out, how many
listeners the line of a house carries, and what the key of a radio proves without being sent. Three labs let you
try the packets, the repeated calls and the line. The pauses between calls are the page's own code,
and their bounds are proven.

## The question, and how to read this

Where can the samples, the receiver and the listener stand, and what has to be true of the network between
them?

- To choose a way to run waveglass, read the first section and then the one about your way.
- To understand why a connection fails, read about the two NATs, and do the lab there.
- To write a program that connects, go to the table of protocols near the end.

In the equations $R$ is a rate in bits a second, $L$ the rate the line of a house can send, $n$ a number of
listeners or attempts, and $p$ a probability.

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
  follows what another viewer or an agent tunes. Where nothing can be heard there, it stops the
  sound, says why, and begins again when the station is back.
- **A private radio**: with `WAVEGLASS_LISTEN=key` everything above needs a key. The next part says how to turn that on and
  what it does not protect against. The host then sends no beacons, and the page asks no other server of its own accord.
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

## A private radio: listening needs a key

The token guards the tuning. Whoever reaches the host still sees and hears the radio, unless listening needs a key too
([the feature](feature:private-radio)). It is off until you turn it on, and then it takes three steps where the server runs:

```sh
server/native/waveglass listen-key               # the key, shown once; the server keeps its digest
export WAVEGLASS_TOKEN=$(openssl rand -hex 16)   # 16 characters or more: it opens listening too
WAVEGLASS_LISTEN=key server/native/waveglass serve
```

Give the key to whoever may listen. The page asks for it once ([entering](operation:post-api-enter)) and gets a session of
12 hours that only listens. A program shows the key with every request, as `Authorization: Bearer …`; `waveglass mcp`, `web`,
`remote` and the questions read it from `WAVEGLASS_LISTEN_KEY`. A new `listen-key` and a restart make the old key and every
session void.

Each way to the radio, and what it asks for then:

- **The page and its files**, [whether the server runs](operation:get-healthz), entering and [leaving](operation:post-api-leave):
  no key. They say nothing of the radio. The simulated radio and the decoder in those files are the same for everybody.
- **The spectrum, the sound, the raw signal and the recordings**, over HTTP or [one WebSocket](operation:get-api-ws), the
  readings of a job, the survey, the status and every document of the server: a key or a session. A path nobody has decided
  about is closed.
- **Agents** at [the MCP address](operation:post-mcp): a key. A session does not do.
- **[A tune](operation:post-api-tune)**: the tuning token. The listening key never tunes. The radios, and receivers of your own,
  are changed with the admin key alone.
- **Beacons**: the host sends none, and a web server asks nobody it only heard.
- **A web server before this radio**: it shows the key to the bridges you named, and does not start with it while it is open
  itself.
- **The meeting place**: `waveglass remote` is a program you start yourself, with the key. Whom it lets in is its own setting:
  with `WAVEGLASS_REMOTE_LISTEN=all` everybody there listens, key or not, and it says so when it starts. The meeting place,
  its gate and the relay never have the key. Everybody there reads the radio's id and the name you gave it
  (`WAVEGLASS_REMOTE_NAME`), and not which radio it is or what it receives. Update the meeting place before you start
  `remote` for a private radio: an older one refuses it. A page from before private radios does not list it.
- **A Flipper you share by link**: it has nothing to do with the radio's key. Whoever has that link uses that device.
  While you share one, the page talks to the gate of the meeting place.

What it does not protect against:

- **The way there.** Over plain HTTP the key and the sound can be read by whoever is between, and the page says so. Put a TLS proxy or
  a VPN in front. The proxy has to keep the `Host` header, or the page cannot enter.
- **A key passed on.** It names nobody. Whoever has it listens until you make a new one and start the server
  again.
- **Guessing from many places.** After five different wrong keys from one address no key from it is looked at for a minute, the right
  one neither. So everybody at one address shares that limit, and behind a proxy everybody does: a guesser among them keeps the
  others from entering, and from tuning too. Whoever has entered goes on listening. Against many addresses only a long key holds. The one that `listen-key` makes is 256
  bits of chance; the tuning token is as good as you made it, and the server says at its start when it looks thought of.
- **A proxy the server was not told of.** With `WAVEGLASS_CALLERS=127.0.0.1=X-Forwarded-For` each caller behind it has a limit of their own:
  the address the proxy asks from, and the header in which it says who asked. It is off until you set it. The header counts from that
  address alone, and of several values the last one, so name a header the proxy writes itself. Any other program at that
  address is believed too.
- **Crowding out.** A server has 256 connections for everybody and 64 sessions; one more ends the oldest. Who opens many
  connections without any key can keep others from getting one.
- **Whoever controls the machine**, and another service on the same host name: browsers send it the session's cookie.
- **Being found.** The port is open, and a receiver radiates a little itself.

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
  `server/bridge-beacon.schema.json`.
- **By configuration** (`--bridges http://radio.example:8073`), for a network that carries no
  broadcast, such as a VPN or another subnet.

A beacon is a single datagram and may be lost. With one every {{beacon_every_s}} s and {{beacon_expire_s}} s of patience a
bridge is forgotten only when three in a row are lost. If each is lost with probability $p$, and
independently, that happens with

$$
P_{\mathrm{forgotten}} = p^3
$$
<a id="eq-beacon"></a>

at any given beacon: one in a thousand on a network that loses every tenth datagram.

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
of a call are [proven](file:proofs/Waveglass/Budget.lean) to fit into each other: the radio's side answers before the rendezvous gives
the caller up, and keeps no place for a page that has given up.

The page does not give up. A radio that is away, restarting or full is called again after 1, 2, 5 and
10 seconds and then every 12 to 15, and at once when the browser says the network is back; the pauses are
[proven](file:proofs/Waveglass/Patience.lean) to keep one page under six calls a minute, of the 30 a rendezvous
lets one radio have. Only a refusal that a new call cannot change ends it: a wrong key, or a radio that
wants one. A page that is left says so, and its place is free for the next listener. The link keeps the
radio all the while: share `app/?remote=<radio>`, and it opens the radio whenever the radio is there.

## When two NATs find a way

A NAT lets many computers share one public address. It writes down which inner address a packet came from and
gives it a public port, and it lets something in only through a port it has given. Two properties decide
everything, and [Audet and Jennings, 2007](#ref-audet2007) name them. The first is the mapping: does a program
keep its public port when it sends to somebody else, or get a new one for each address? The second is the
filtering: may anybody answer through that port, only an address the program has sent to, or only that address
and port?

Each side asks a STUN server which port the world sees
([Petit-Huguenin et al., 2020](#ref-petithuguenin2020)) and tells the other through the rendezvous. Then both
send at once. The first packets may be turned away, but each opens the sender's own NAT for the answer. Call a NAT
$E$ if it gives a new port for each address, and $F$ if it looks at the port of what comes in. Between the
networks $a$ and $b$ there is no direct way exactly when

$$
(E_a \wedge F_b) \vee (E_b \wedge F_a)
$$
<a id="eq-nat"></a>

because then one side sends from a port the other was never told, and the other's NAT insists on the one it was
told. A NAT that gives a new port each time looks at ports as well, in practice, so two of them never meet. If the filter
looks at the address only, the packet comes in, and the answer goes back to where it came from. A phone on mobile
data and a radio behind a carrier's NAT are often a pair that has no direct way.

<!-- lab:ways -->

## Which way is taken

There are usually several ways: over the home network, through the NATs, through a relay. ICE tries pairs of
addresses and takes the best that answers. Each address has a priority, given by
[Keranen et al., 2018](#ref-keranen2018) as

$$
p = 2^{24}\,t + 2^{8}\,l + (256 - c)
$$
<a id="eq-priority"></a>

with $t$ the preference of its kind, $l$ that of the interface and $c$ the number of the component. A direct
address has the highest $t$, a relayed one the lowest, so a relay is used only when nothing else answers.
The relay is TURN ([Reddy et al., 2020](#ref-reddy2020)). It passes on packets it cannot read, because the
encryption runs from end to end. When and why the radio waits at one is a decision with its measurements:
[ADR 0014](file:.ai/repo/adrs/0014-a-relay-where-no-direct-way-exists.md).

## The time limits of one call

A call passes through four programs: the page, the gate, the rendezvous and the radio's side. Each keeps a time
limit. If an outer one were shorter than an inner one, an answer could be made for a page that has already gone. The
radio's side first gets a credential for the relay, then asks for its public address and for the relay at the
same time:

$$
t_{\mathrm{answer}} \le t_{\mathrm{key}} + \max(t_{\mathrm{STUN}}, t_{\mathrm{gather}})
$$
<a id="eq-answer"></a>

With {{call_relay_s}} s, {{call_stun_s}} s and {{call_gather_s}} s that is 9 s at the most. The limits around it
are nested:

$$
t_{\mathrm{answer}} < t_{\mathrm{rendezvous}} < t_{\mathrm{gate}} < t_{\mathrm{page}}
$$
<a id="eq-nested"></a>

that is, under 9 s, then {{call_answer_s}} s, {{call_gate_s}} s and {{call_page_s}} s. A refusal thus always arrives in the words of
whoever refused. Both relations are proven in Lean
([proofs/Waveglass/Budget.lean](file:proofs/Waveglass/Budget.lean)), and a test compares the numbers there with
those in the code. The proof assumes that every part keeps its own limit.

## Calling again

A radio at home goes away: a power cut, a restart, a new address from the provider. A shared link has to open
it when it returns, so the page never gives up. It must not call all the time either. The pause after attempt $n$
doubles up to a limit, and chance $u$ between 0 and 1 takes up to a fifth off:

$$
w_n = \min\left(w_{\max},\; w_0\cdot 2^{n}\right)\left(1-\frac{u}{5}\right)
$$
<a id="eq-pause"></a>

with $w_0$ = {{pause_first_s}} s and $w_{\max}$ = {{pause_most_s}} s. Growing pauses are what [Jacobson, 1988](#ref-jacobson1988) gave the senders of TCP, for the same reason:
many who retry at a fixed pace keep a busy place busy. From the fifth attempt on a pause is 12 s at least, so one
page calls at most

$$
\frac{60}{12} = 5
$$
<a id="eq-calls"></a>

times a minute. This too is proven, whatever chance says
([proofs/Waveglass/Patience.lean](file:proofs/Waveglass/Patience.lean)). The rendezvous passes {{calls_a_minute}} calls a
minute to one radio, so up to six waiting pages never ask for more than that.

The chance is there because all pages lose the radio in the same moment. With equal pauses they would call in
step for good. After $m$ attempts their calls are spread over about

$$
\Delta_m = \frac{1}{5}\sum_{n=0}^{m-1} \min\left(w_{\max},\; w_0\cdot 2^{n}\right)
$$
<a id="eq-spread"></a>

seconds. That is only a quarter of a second for the first call and about ten seconds after six. So chance does
not help in the first moments. It helps when the radio has been away for a while, which is when everybody waits.

<!-- lab:recall -->

## What the line of a house carries

Every listener has a connection of their own, so the house sends everything once for each. The sound is two channels
of 16 bits at 48 kHz:

$$
R_{\mathrm{sound}} = 2\cdot 16\cdot 48000 = 1.536\ \mathrm{Mbit/s}
$$
<a id="eq-sound"></a>

The spectrum was measured at about half a megabit a second. With $n$ listeners the line has to carry

$$
n\,(R_{\mathrm{sound}} + R_{\mathrm{spectrum}}) \le L
$$
<a id="eq-line"></a>

which is about 8 Mbit/s for four, the number the radio's side lets in unless told otherwise. If the line is too slow,
what does not fit waits, and the sound gets older with every second:

$$
a(t) = \left(\frac{R}{L}-1\right)t, \qquad R > L
$$
<a id="eq-old"></a>

A live stream has no use for old sound. The channels of [Jesup et al., 2021](#ref-jesup2021) can be told to give a
packet up after a time, and waveglass sets it to {{late_s}} s. The listener then hears gaps and not the past. The
radio's side does the same before the packet leaves: when 256 KiB wait on a channel, what is live is dropped, in
whole blocks of 20 ms, so that left and right never change places.

A recording is another matter: it can wait. So the page asks the radio for the sound with its numbers, one
for every 20 ms. A number that is missing is a piece that is missing, of known length and place. While somebody records,
the page asks for it again over a channel that loses nothing, one piece at a time, and only while the live sound flows.
The radio keeps the last minute for that. What comes too late even so is silence of its length in the file, and counted,
unless it is longer than ten minutes: then only its length is told.

<!-- lab:uplink -->

## What the key proves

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

In formulas: with the key $k$, the side's role and the fingerprint $f$ of its certificate, each side sends

$$
m = \mathrm{HMAC}_k(\mathrm{role} \parallel f)
$$
<a id="eq-proof"></a>

after [Krawczyk et al., 1997](#ref-krawczyk1997). Whoever does not have $k$ cannot make $m$, and an $m$ that was
overheard is bound to a certificate whose private half the eavesdropper does not have. The role is in it so that one
side's proof cannot be handed back as the other's.

There is one thing such a proof does give away: whoever holds it can try keys against it, at home and as fast as their
computer goes. A key of $b$ random bits is found after

$$
t_{\mathrm{guess}} \approx \frac{2^{b-1}}{g}
$$
<a id="eq-guess"></a>

at $g$ tries a second. Eight small letters are 38 bits, gone in a fraction of a second at a million million tries a
second. Sixteen random letters and digits of 64 kinds are 96 bits, and take over a thousand million years. That is why a key of fewer
than {{key_min}} characters is refused. The count holds for random keys only: a sentence out of a song has sixteen
characters and very few bits.

## A device shown to a friend

[One link](feature:guest-link) shows a device with a screen and buttons, plugged into your computer, in a friend's page.
Your page is its host: it stays open, and it alone reaches the device. The two pages meet in a room at the gate, two
short lists in memory asked by HTTPS requests that wait, so it works where UDP is blocked too. Every item is sealed with
a key that stands behind the `#` of the link, so the gate passes on what it cannot read, and each side signs what it says.

The friend sees each screen as it changes, and a button they press is pressed on the device at once. Your page makes the
press, lists who made which, and stops all of them when you say so. Whoever has the link can press everything on the device;
on a Flipper that includes sending on the air and typing into the computer it hangs on.
[Proven](file:proofs/Waveglass/Share.lean): presses are made in their order, none
twice, none after one that is missing, none more than 5 seconds old, and none that was sent before you stopped them or changed
what a press does. The age is told by your clock alone, from a word your page gave that guest.

With **Confirm each press** a button is a wish: it waits in your page beside the live picture, and one word of yours is one
press. You turn it on in the sharing pane, or start the program that serves the page with `WAVEGLASS_GUEST_PRESSES=confirm`.
Nothing the friend or the gate sends can change it. The link works until you revoke it.

The gate has 32 rooms and knows no accounts. When all are
taken your page says that there is no free place and asks again by itself. A room its host has left is free after 90
seconds, one no guest came to after 30.
A room that is open keeps places of its own for the requests that wait: two for its host and two for guests. What other
rooms do takes none of them. Further guests share 32 places with all rooms, so while strangers fill those, the third to
eighth guest of a room see its screen late or not at all. Radios have places of their own too. Somebody who floods the gate
with connections can still shut everybody out for as long as that goes on.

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

## Limits

- The NAT lab knows four kinds. Real ones mix the two properties in more ways, forget a port after a time, and
  sometimes change their mind under load.
- Equation [(2)](#eq-nat) speaks of one NAT on each side. A radio behind two in a row, its own and the
  provider's, behaves as the stricter of the two.
- The line lab treats the line as one steady rate. A real one also delays packets when it is not full.
- The half megabit a second of the spectrum is the figure of ADR 0007, which does not say for which settings.
- That a beacon is lost independently of the one before is an assumption. Wi-Fi often loses several together.
- The proofs are about whole seconds and milliseconds of the program's own limits, not about how long a network takes.
- The relay was tried from one home, against one provider. The decision record says what was measured, and what is not known.

## Conclusion

The page is the same everywhere, and only two things move: where the samples come from and where the receiver runs. A
connection between two homes rests on facts neither of them chose. Whether there is a direct way is decided by two
properties of each NAT, and a relay is the answer to the one case that has none. All the rest is
patience in the right amount: limits that fit into each other, pauses that grow and differ, and packets that
are dropped when they are late.

Next: [what runs inside each program](guide:architecture), or [which radio to connect](guide:hardware).

## References

<!-- references:begin -->
1. <a id="ref-audet2007"></a>F. Audet, C. Jennings: [Network Address Translation (NAT) Behavioral Requirements for Unicast UDP](https://doi.org/10.17487/RFC4787). *Request for Comments* RFC 4787, 2007.
2. <a id="ref-petithuguenin2020"></a>M. Petit-Huguenin, G. Salgueiro, J. Rosenberg, D. Wing, R. Mahy, P. Matthews: [Session Traversal Utilities for NAT (STUN)](https://doi.org/10.17487/RFC8489). *Request for Comments* RFC 8489, 2020.
3. <a id="ref-keranen2018"></a>A. Keranen, C. Holmberg, J. Rosenberg: [Interactive Connectivity Establishment (ICE): A Protocol for Network Address Translator (NAT) Traversal](https://doi.org/10.17487/RFC8445). *Request for Comments* RFC 8445, 2018.
4. <a id="ref-reddy2020"></a>T. Reddy, A. Johnston, P. Matthews, J. Rosenberg: [Traversal Using Relays around NAT (TURN): Relay Extensions to Session Traversal Utilities for NAT (STUN)](https://doi.org/10.17487/RFC8656). *Request for Comments* RFC 8656, 2020.
5. <a id="ref-jacobson1988"></a>V. Jacobson: [Congestion avoidance and control](https://doi.org/10.1145/52324.52356). *Symposium proceedings on Communications architectures and protocols* 314-329, 1988.
6. <a id="ref-jesup2021"></a>R. Jesup, S. Loreto, M. Tüxen: [WebRTC Data Channels](https://doi.org/10.17487/RFC8831). *Request for Comments* RFC 8831, 2021.
7. <a id="ref-krawczyk1997"></a>H. Krawczyk, M. Bellare, R. Canetti: [HMAC: Keyed-Hashing for Message Authentication](https://doi.org/10.17487/RFC2104). *Request for Comments* RFC 2104, 1997.
<!-- references:end -->
