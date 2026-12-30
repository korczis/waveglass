---
schema: adr/v1
id: adr-0019
kind: adr
title: A device in one page is shown in another through a sealed room at the gate
status: accepted
date: 2026-12-26
tags:
  - server
  - security
  - ui
provenance:
  origin: authored
---

# ADR 0019: a device in one page is shown in another through a sealed room at the gate

## Context

The owner's order of 2026-12-26, verbatim: "potrebuji funkcni public link, ktery muzu poslat kamaradovi a on bude schopen
interagovat s mym flipper, hackrf, whatever, klic v params, etc, vymysli to nejak chhytea robustne, otestuj, pokryj testy,
otesteuj v playwright".

A radio has a server that answers for it (ADR 0012). A Flipper hangs on the USB port of the owner's computer
and only the page there reaches it (ADR 0016). Its buttons do more than show: from its menus it types keys into the
computer it hangs on (BadUSB) and transmits what is on its card.

How a guest may press the Flipper's buttons was decided three times. **The third answer is in force**, given on 2026-12-29
in the evening (session 43177c4e-07b0-486d-a0b6-0d2a3b1f8bc5), verbatim: **"zmen ADR, je to muj flipper, v me siti, neni
treba potvrzovat tlacitka, pozdeji kdyztak zmeni, pokracuj dale s puvodim planem a nedokonecnymi ukoly"**, and right
after it: **"resp se to nasatuje pres env variable ci config, vymyslete to nejak"**. So a press goes to the device at once,
and confirming each one is a setting. Points 4, 6, 11 and 13 follow it. It replaces two earlier answers, kept here as they
were given.

The second, earlier on 2026-12-29 in the same session, asked with three choices: 1 the owner makes each press, 2 the
picture only, 3 ten minutes of free pressing after a yes. Verbatim: **"každý stisk potvrdím já, pokračuj"**. What was
built for it is what **Confirm each press** turns on.

The first, asked through the dialog on 2026-12-26 (session afdcbfa9-116a-42b5-84d5-2ccdc1abcbe4), "Co smí kamarád dělat s Flipperem
přes odkaz? Flipper visí na USB tohoto Macu, takže volné mačkání tlačítek znamená i BadUSB (psaní kláves do tvého
Macu) a vysílání nahrávek z karty.", the owner answered: **"Obraz + tlačítka se schválením"**: "Vidí živou obrazovku. O
ovládání požádá, ty ho na svém počítači povolíš na omezenou dobu a můžeš ho kdykoli utnout. Cena: musíš být u počítače."
The link has no end until it is revoked (ADR 0018).

## Decision

1. **The owner's page is the host.** It has the devices, and the owner decides there. No new program.
2. **They meet in a room at the gate** (`native/server/rooms.rs`): two short lists in memory, asked by HTTPS requests
   that wait. It works wherever a page opens, also where UDP is blocked. The rooms, their items, sizes and waiting
   requests are bounded, and a room ends 90 s after its host left, or after 30 s when no guest ever came. Each open
   room has places of its own to wait in, two for its host and two for guests, which nothing in another room takes. Further
   guests, nine in a room at most, share 32 with all rooms. All of it together leaves the radios theirs. One caller has at most 4 rooms and 11 waiting
   requests, where the gate can know who calls (`WAVEGLASS_GATE_CALLERS`): an address the host in front vouches for,
   kept in memory only as a digest under a key made at the start, of IPv6 its /64. Four and not two, because a link that is
   revoked leaves its room behind for a while, and an owner who renews it twice in a minute must not be refused.
3. **The gate reads nothing.** Every item is sealed with AES-GCM by a key made from the link's (HKDF), which stands behind
   the `#` and reaches no server. The room's name is made from it too, so it cannot be turned into the key.
4. **A guest's button goes to the device at once, and the owner's page carries it out.** The page holds each press to these,
   and tells the guest which press was the first not made, and why:
   - **It is the guest's own, new and whole.** Sealed, signed, said to this run of the page and heard once (points 3, 8
     and 9), for a button the device has and a picture the owner's page has sent to that very guest. A press is down and
     up, both made in the owner's page, so a guest who is lost holds no button down, and what waited of theirs is let go.
   - **It is one unit in the device's own line.** Nothing of the owner's comes between down and up, and Start listening and
     Disconnect wait for the up. An up that fails is tried once more; then the page says over every
     pane that the button may be down, until the owner dismisses it. When what the device says cannot be read any more, or
     cannot be shown, the up is still sent before the port is let go. A press that waits when the owner disconnects is not made.
   - **It is young.** A press more than 5 s old is dropped. Every item of the owner's page carries a word made by chance; the
     press names the last one the guest had and how long it had waited then. The page knows when it gave that word, by its own
     clock, so a guest can make a press older and never younger, and a wrong clock of theirs does not matter. Nor does the owner's: the time never goes back when
     their clock is set back, and counts the sleep of the computer. A guest that
     had no word for 2 s asks for one first.
   - **It was meant for what holds now.** The word also tells which choice was in force when it was given. A press or a wish from
     before a Stop, its end, or a change of the setting is not made.
   - **It is judged twice**: when it comes, and once more right before the down, after all it waited behind.
   - **It is in its turn.** All presses stand in one line and are made one after another, at least 100 ms apart. A guest
     has at most four that wait. Each guest numbers theirs, and when one is refused, too many, too late or lost on the
     way, none sent before the guest was told is made, those that wait among them: the next button was meant for a screen that
     did not come. The guest reads which was the first not made, and no later success takes that away before it was read.
     Where it was one their page no longer knows, the press on its way is the one it names: that is not made either.
     Their page has at most four on their way to the gate. On a slow line the rest would wait there until they are old, and
     the guest would read "too late" where "too fast" is the reason.
   - **It can be stopped.** The owner's page lists who pressed which button on which device and when, also after they left, and
     one control beside that stops every guest's presses, also over a reload. It only stops: letting them go on is another
     control in another place, which waits for a second, so a double click does not undo the stop.

   **With Confirm each press on, a guest's button is a wish, and the owner presses it.** The one call that then presses for
   a guest is the owner's own word about one wish (`confirm` in `src/gear/room.js`). One word is one press,
   and the wish is taken out before it. There is no word for all of them, no time in which a guest presses freely, and
   no list that one click confirms. A guest has one wish at a time, and a new one never takes its place. The owner's
   word is held to three things (`may`), proven in `proofs/Waveglass/Share.lean`, as the line of presses is, and the page's code repeats its runs:
   - **It stood before the owner**, beside the live picture of the device.
   - **It is not old.** A wish carries the word of the last picture the guest had, and is over 60 s after the owner's page gave
     that word, by the owner's own clock. So one the gate kept back is as old as the picture it answers.
   - **The picture is one the owner has looked at with it.** A wish carries the number of the picture it was made over.
     When the device shows another one, the press is held back until the owner says that they have seen the new one, and
     again when it changes once more. A picture shown before keeps its number, so a small animation that goes round
     does not hold a wish back for ever.
   An item heard twice, or said to an earlier run of the page, is not taken.
5. **To revoke the link is to throw its key away.** A new one makes another room.

6. **The page shares any device that has a screen and buttons** (`src/gear/share.js`), not a Flipper: the
   screen and the buttons are one part of the device pane (`src/gear/face.js`), whether the device is here or a
   friend's. Over every pane stands who pressed what, with **Stop guests' presses**; or, when each press is confirmed, the
   wish with the live picture, **Press it once** and **Drop it**. Where the link is made one sentence stays in sight: what
   whoever has the link can do. The device's driver says it, for the page knows no device by name.
   The driver says which buttons there are, and they go to the guest with every frame. The guest's page takes nine at
   most, one for a place, in short plain text, and no key that leaves the screen (Tab, Escape). The owner's page presses
   only a button that its device has.
7. **One link for all the owner shares.** The room carries several devices, each added and taken out by the owner. A radio
   that waits on the internet is in the same link by a guest's key of its own (ADR 0018):
   `?remote=<id>#key=<guest's key>&shared=<key>`. The page asks the radio whose key it is (`hello` answers `main`
   or `guest`) and refuses the main one, and any the radio does not call a guest's.
8. **Everybody signs what they say.** The seal is one key for all who have the link, so alone it would let one guest wish
   under the name of another, or show a false screen as the host. Each page has an ECDSA P-256
   pair of its own. A guest's name in the room is the digest of its public key. The key of the link is the digest of the
   host's public key, so the link stays short and names the only host it is good for.
9. **A guest believes only what is new.** It sends a challenge made by chance and takes a run of the host only after a
   signed answer that carries it, again after each lost connection. So a picture of an earlier run cannot be
   shown again, whoever gives it.
10. **The link names the device, not its place in the list.** It keeps what the device says of itself once connected (a
    Flipper's hardware id), in this browser only; the room knows it by a name made by chance. Another device of the
    kind in the same row or port is not shared. One that says nothing of itself is shared by a click, until it is unplugged:
    the name of its model is no sign of it.
11. **With confirming on, the owner answers the wish they see.** It stays until it is answered, old, or its guest or its button is gone; the
    guest's name stays with it. It can be confirmed only after it has stood there for a second, and the next one comes a
    second later, so a click on its way to one wish never answers another. Names are free to choose, so a sign made of the guest's key
    stands beside each, on both sides, in brackets. A name loses its brackets and whatever reads like such a sign.
12. **One tab of the owner answers for the link** (a Web Lock), and the others say so and take over when it closes. What
    is stored of the link is read, changed and written under one lock, so a tab that has not heard yet neither brings a revoked
    key back nor loses another tab's device. What takes something from the guests holds in the page at once, and what gives
    them something holds once it is stored. The page says that a thing is done when it is stored; when it could not be, the
    page says so and goes by what stands there. Four choices against the guests hold all the same in the page that answers
    them, for as long as it does: a Stop, a revoke, that each press waits, and that a device is out of the link. When it
    ends to answer them it says that this holds no more. A revoke, or a device taken out, keeps the room and the turn of the
    tab until it is stored, because a tab that took over sooner would open it again. A tab that takes over reads the link
    anew first. A click in a tab that waits is told to the one that answers (a BroadcastChannel), which does the same before
    anything is stored; a browser without that message reaches it when the change is stored.
13. **One setting, press at once or confirm each press, with three sources.** First what the owner chose in the sharing
    pane, kept in that browser. Then what the program that serves the page was started with: `--guest-presses` or
    `WAVEGLASS_GUEST_PRESSES`, `at-once` or `confirm`, read as its other settings are, so also from the environment file
    of its service; it writes the word into the page. Then the default, at once. The pane says which of them is in force.
    The program refuses a word it does not know at its start, and a page that finds one asks for each press. Only the
    owner's page decides: nothing a guest or the gate sends changes it. When it changes while guests are there, what
    waits is dropped and its guest told; a wish is never pressed by turning the confirming off.

## Alternatives rejected

- **WebRTC between the two pages:** quicker, but it needs the relay's credentials in a public page for networks without a
  direct way, and shows each side the other's address. A press and its new screen take about a quarter of a second
  through a room on one machine.
- **A program beside the Flipper:** it would work with the page closed, when nobody is there to press anything.
- **A list of forbidden buttons:** the Flipper has six, and the menus behind them are what matters. The same OK opens a
  menu and starts a transmission, and only the picture says which. With confirming on, the owner looks at the picture.
- **A yes that lasts for some minutes:** the first answer. It costs a question and gives no more safety than the link itself.
- **Confirming each press always:** the second answer. It is slow, and needs the owner beside the page for a device that is
  theirs and shared with whom they chose. It stays as a setting.
- **The setting at the gate, or in what the guest's page is told:** then somebody else than the owner could change it.
- **A button held down for as long as the guest holds it:** a guest who is lost would leave it down.
- **The age of a press from the guest's own clock or the numbers they send:** the first build. All three readers of it showed that
  a guest makes an old press fresh so.
- **To believe `X-Forwarded-For` on Gigalixir:** its documentation does not say that one a client sends is replaced.

## Consequences

- The owner's page must stay open.
- **Whoever has the link can press everything on the device.** On a Flipper that includes sending on the air and typing into
  the computer it hangs on, also while the owner is not looking. That is the decision; ADR 0016 names it as its one
  exception, for buttons. The page cannot tell a press that transmits from another one. The link is the guard: it is sent
  to whom the owner trusts, and revoked when that ends.
- A press and its new screen take about a quarter of a second through a room on one machine. With confirming on, each
  press waits for a person.
- With confirming on, between the owner's last look and the click the device can still show something else for the time a click takes. The page
  compares the picture it holds at the click; what the device has not sent yet it cannot know.
- After the link is revoked, up to 32 of the last items stay at the gate for about 90 s. Who has the link can still
  read those, the last screens among them, and nothing newer.
- Who runs the gate learns that a room is in use, when, how much passes and from which addresses. It can hold back or
  delay what passes: a wish it delays is old by the owner's clock. One
  gap is known and stays: a gate that holds back the pictures alone, which it can tell by their size, and lets the small items
  through, has a guest press on an old picture without knowing. The owner still sees each press and can stop them.
- Two more are known and stay. A gate can give an old greeting again, so a guest who left stands in the list for up to 40 s
  more, and for as long as a hostile gate goes on repeating it. Eight such take all places for guests. They can press
  nothing. And while the owner sends a recording, a guest's press can come between the steps of that send
  and reach the app that is open on the Flipper: a press is one unit, a send is not.
- Who has the link sees every screen and the names of the others who opened it. They can fill the room with rubbish or
  take all eight places in it, or the host's places to wait, by asking the gate as the host does: it knows nobody and cannot
  tell. That ends with **Revoke the link**. They can press buttons, or with confirming on wish for
  them, one at a time. They cannot pass for anybody else, and cannot make the line of presses longer than four of theirs.
- The gate knows no accounts, and the public one runs with no bound for one caller (point 2), so a stranger can open empty
  rooms until all 32 are taken, and then nobody new can share. The owner's page then says that there is no free place and
  tries again by itself; rooms that are open keep their places, and the radios theirs. A stranger who fills the 32 shared places
  keeps the third to eighth guest of a room from waiting there. Who floods the gate with connections (256 at once) shuts
  everybody out for as long.
- A new gate begins with no rooms. Each owner's page opens its own again by itself, under the same link.
- A gate older than this one has no rooms. The owner's page says that sharing is not available there.
- Who has the link and says nothing is not counted: the page calls those it names the least there are.
- The link's secret and the device's id stand in the browser's storage for the site, as the radio's keys do. Every page of
  `korczis.github.io` shares that storage, so each project page there could read them.
- To revoke the link does not take back the radio's key: that is done at the radio. The page says so.
