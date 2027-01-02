---
schema: adr/v1
id: adr-0034
kind: adr
title: Listening can need a key, and the server then contacts nobody it was not told to
status: accepted
date: 2026-12-27
tags:
  - server
  - security
  - ui
provenance:
  origin: authored
---

# ADR 0034: listening can need a key, and the server then contacts nobody it was not told to

## Context

Two separate reviews of 2026-12-26 (docs/consensus/2026-12-26-serious-use/) found the same: `WAVEGLASS_TOKEN` guards
tuning only. Whoever reaches the server sees the spectrum, hears the sound, and takes the raw signal and the last
seconds (`/api/stream`, `/api/audio`, `/api/iq`, `/api/recording`, `/api/ws`, `/mcp`). In a network somebody has
broken into, the intruder can watch the investigation. The default address, this machine alone, is a protection only
while nobody changes it.

It was chosen as the first work after the modules on 2026-12-27. A radio that answers through the rendezvous today is meant
to go on as it is, so the mode is turned on, never assumed.

## Decision

1. **`WAVEGLASS_LISTEN=all|key`, by default `all`.** The word is the remote side's own (`WAVEGLASS_REMOTE_LISTEN`).
   With `key`, everything that says what the radio is, does or hears needs a key. What needs none is one short list in
   the code: the page and its files, `/healthz`, the entrance. A path that is not on the list is closed, so a new one
   is closed until somebody opens it.
2. **`waveglass listen-key` makes the key by chance and prints it once.** The server keeps its SHA-256, as with the admin
   key. Without one, `WAVEGLASS_LISTEN=key` refuses to start. The tuning token and the admin key open listening too.
3. **The page enters once.** A browser cannot send a header with a live stream, and a key in an address stays in logs
   and histories. `POST /api/enter` takes the key and answers a cookie with a session made by chance: `HttpOnly`,
   `SameSite=Strict`, `Secure` behind HTTPS, ended by the server after 12 hours, by `POST /api/leave`, and by a
   restart. Sessions live in memory only. Programs send the key as a bearer.
4. **Wrong keys are counted by address**, and compared in constant time: after a few of them every key from there is refused for a while.
5. **Who is connected is in sight:** how many see, hear and take the raw signal, since when and from which address,
   for whoever holds the tuning token or the admin key. Its limits: it counts running streams, not whole answers that a
   program asks for again and again, `/api/recording` and the lost pieces of `/api/audio/again` among them; an agent's stream at `/mcp` stands under the server's own address, and one that
   comes through a proxy, `web` or `remote` under that program's.
6. **With `key`, the server announces itself to nobody** (no beacon), and the page loads nothing from a third party: a
   map without tiles says why. The remote side is a program of its own and is started or not; it gets the key by
   `WAVEGLASS_LISTEN_KEY`, as do the web server before a bridge, `waveglass mcp` and the commands.

## How it was built

What the decision left open, and where the building departed from its words (2026-12-30):

- `/api/enter`, `/api/leave` and `/api/connected` exist only with `key`. With `all` they answer 404 as before, because
  with `all` nobody is asked for a key. So who is connected is in sight only where listening needs a key.
- With `key` the tuning token has at least 16 characters, or the server does not start: it opens listening too, and a
  short one can be guessed. The listening key may not be the tuning token or the admin key.
- With `key` and no tuning token nobody tunes but, at `serve`, who holds the admin key. With `all` a missing token
  means that everybody tunes, and here that would hand the radio to everybody who listens.
- After five different wrong keys within a minute from one address, every key from it is refused for a minute with 429 and a
  `Retry-After`: the right one too, and before it is compared, so the answer says nothing of it. The first build let wrong keys
  wait in one line for everybody and refused the rest at once. That was no limit: a right key never waited, so an answer at once
  meant a wrong one. One wrong key shown again and again counts once, a program with an old key is no guesser. A network
  of IPv6 (/64) is one address, but the neighbours on one link (fe80::/10) are counted each. At most 1024 addresses are remembered. Sessions and running streams go on, and a key beside a
  session is counted too, whatever is asked.
- Callers behind one proxy are one address and share the limit: what `X-Forwarded-For` says anybody can write. So a stranger
  there keeps everybody from entering and from tuning, and `WAVEGLASS_CALLERS` names the proxies that are believed, each by
  its address and its header. It is off by default; the last value of the header counts, and only from that address. Against a
  guesser with many addresses the length of the keys holds alone, so the start says when the tuning token looks thought of.
- The private page goes out with `Content-Security-Policy: frame-ancestors 'self'`, and a cookie does not count when the browser
  says (`Sec-Fetch-Site`) that the request comes from another origin: a page on another port of this host is one. Browsers send that header only to a secure
  origin (https, or this computer), so over plain HTTP from another machine it does nothing.
- `waveglass remote` with a listening key tells the rendezvous its id, its name and who may do what; driver, device, range and
  receivers are told to who is let in. A rendezvous from before this refuses such a radio, and has to be updated first. A page from
  before this breaks at a radio without a range, so the rendezvous lists one only to a page that asks for such (`private=1`).
- A session opens the page's own requests alone, never `/mcp`: an agent shows a key.
- An empty `WAVEGLASS_LISTEN` is refused; only one that is not set means `all`. So is a kept digest of nothing.
- The listening key never goes with a tune, and `web` does not start open with `WAVEGLASS_LISTEN_KEY` in its hands:
  whoever reached it would listen, or with a token in that variable tune, by the operator's key.
- With a listening key set, `mcp` and the questions go past a proxy of the environment, which would be given the key.
  `waveglass radio`, a server and its radios, and `/mcp` never use one: they show the admin key, a radio's secret and the
  asker's token.
- Elsewhere the scheme of the address decides, not its host. `remote` on its way to the rendezvous and the relay's
  service, `uplink` on its way to the gate and home, and `mcp` and the questions with a tuning token alone go through
  the proxy for an https address: it may be the only way there, and it carries https unread. For an http address they
  go directly, here and on another machine: the proxy would read the secret, and home may not be in its reach. With
  neither a token nor a key `mcp` and the questions use it as before: they show nothing.
- What needs no key answers the same whatever is asked beside it: a preflight looks at no key, and a bridge without a
  page does not say whether an id is its own.
- The refusal names who has the key and where it goes, in the words an older program shows its user, and carries
  `WWW-Authenticate: Bearer`. The private page is sent with `Referrer-Policy: same-origin`: a link from it tells no other
  site where the radio stands.
- `web` hears no beacons either: a question to whoever sent one would tell them that a server is here.

## What it does not do

It encrypts nothing: on plain HTTP a key and the sound can be read on the way, so the page says so when it is opened
over HTTP from another machine. The cookie of a session goes to every port of the same host name, so a service on
another port there can read it: browsers bind a cookie to a host and to no port. It hides neither the open port nor the radio's own emissions. It is no protection
against somebody who controls the machine it runs on.

## Consequences

- A radio that is open today stays open. A private one needs a key shared with whoever listens, and a restart to change it.
- A new route takes an entry in the table and the same `x-key` in the API's document, or nobody reaches it.
- Behind a proxy an operator names it in `WAVEGLASS_CALLERS`, or all its callers share one limit on wrong keys.
- A rendezvous is updated before the first private radio waits there.

## How it is held

- A test walks every path of `server/openapi.json` and every one the server knows, without a key, and refuses any answer
  but 401 outside the short list. The list in the test is written by hand on purpose.
- One table of the program (`WAYS` in `native/server/entrance.rs`) holds every method and path a server answers, and the key each
  takes. `serve`, `bridge` and `web` ask it before every request, in either mode: what is not in it is refused, so a route
  nobody decided about does not work at all. Where listening needs a key, the same step refuses who shows the wrong kind of key, so
  a route that forgets to ask is closed too. It stands for these three programs; the gate, the rendezvous and the process of a radio have
  doors of their own.
- A test holds the table and `x-key` of `server/openapi.json` (none, listen, bearer, token, tune or admin) to be the same, both ways.
  Another asks `serve` every entry with nothing, the listening key, a session, the token and the admin key: who may gets the
  route's own answer, who may not gets 401. `/api/radios/found` is asked only by who may not: it would look for devices on the
  computer of the test. At `bridge` and `web` every path is asked without a key, and a tune with each key.
- The states of a session (none, entered, ended, left) are proven in Lean: no way leads to listening without a key. That
  is a model; the digests, the list of open paths and that the program follows the model are held by the tests.
- The browser suite enters, listens, leaves, and is turned away; the bench says what the check costs a request.
- The use case pages may say "private" only by this feature's id.

## Alternatives rejected

- **The key in the address:** it lands in logs, histories and the `Referer`.
- **HTTP Basic:** the browser keeps it until it is closed, and nobody can leave.
- **Closed by default:** a radio that is open on purpose goes on answering, and a radio on one's own machine needs
  no key. The page says instead, beside the station, that listening is open to everyone who can reach it: always, as it
  cannot tell what the server is bound to.
