---
schema: feature/v1
id: guest-link
kind: feature
title: One link for a friend, to all the devices and the radio you share
short_title: One link for a friend
headline: Anyone with your link sees your devices live and presses their buttons at once. On a Flipper that can mean transmitting or typing into your computer. You see each press and can stop them all.
summary: src/gear/share.js makes one link for every device you add to it, and for a radio by a guest's key. The pages meet in a room at the public gate, which reads nothing. A button a friend presses goes to the device at once, and your page says whose press it was; or you confirm each press beside the live picture.
status: stable
weight: 102
rules: [project.new-code-tested, project.proven-and-measured, project.devices-are-data, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0019-a-device-in-a-page-is-shared-through-a-room.md, .ai/repo/adrs/0018-a-guest-has-a-key-of-its-own.md]
tags: [remote, security, ui]
---

## What it does

You choose what the link opens, device by device, and the friend has all of it in one list, on a phone too. They see each screen as it changes. A button they press goes to the device at once: a list over your page says who pressed which button of which device and when, with a sign the friend sees too, and stays when they have left. One control there stops all of it; another one, where the link is, lets them press again. Each Stop and each revoke holds in every tab of yours it reaches from that moment until it is stored; where your browser does not store it, it holds for as long as the page that answers your guests is open. Letting them press again lifts the Stops that this tab knew of, also where another tab hears of one of them only later, and no other: a Stop made since holds. A revoke that your browser did not store is lifted in the same way, in the tab where it stands and in no other. A press that comes too late, too fast, after a lost one, or was meant for what you have changed since is not made, and the friend is told which one and why. With Confirm each press on, a press is a wish instead: it stands beside the live picture, and you press it once or drop it. You turn that on in the pane, or the program that serves the page is set so. The link has no end until you revoke it, and it goes on after either page is loaded again or the gate was away. The radio's main key never gets into it: the radio itself says whose key it is given.

## What it does not do

A device is shown only while your page is open. The link opens the very device you added, never another of its kind. Files and Transmit are not shared, but the buttons work the device's own menus: whoever has the link can press everything on it, and on a Flipper that includes sending on the air and typing into the computer it hangs on. The page cannot tell which press does. Where the public gate has no rooms, or all of them are taken, the page says so and nothing is shared. Who has the link sees the screens and the other guests' names. A radio's key is revoked at the radio. A radio plugged in by USB is shared by `waveglass remote` beside it, not from the page.

## Next step

Before anything new is added here: one record for each link, in which each thing held against the guests (a Stop, a revoke, that each press waits, a device taken out) is marked as being stored or not stored, and every word on the page is derived from it in `paint`. Today four variables of `src/gear/share.js` hold them (`halts`, `strict`, `out`, `stoppedAt`), and the words are written where each change happens, so each of them had to be told apart by hand when a page stops answering, another tab clicks or a write fails.

## Evidence

- test: a friend with the link has the device in their list and sees its screen
- test: a press of the friend goes to the device at once, and the owner reads who pressed what
- test: the owner stops the presses with one control, and lets them go on
- test: presses too fast or kept back are not made, and the friend reads why
- test: a guest who is lost in the middle of a press leaves no button down
- test: a press is made and the friend loses the gate before they hear of it: they read it when they are back
- test: a Stop or a revoke that the browser does not store holds in the page, until it is lifted there
- test: whether a press is confirmed changes while a friend is here, and a wish that waits is not pressed by that
- test: the program that serves the page says what a press does until its owner chooses
- test: a button of the friend is a wish: the owner sees it in whatever pane they are, and may drop it
- test: confirmed, a wish is pressed once, and both see what it did
- test: a picture that changed under a wish has to be looked at before the wish can be confirmed
- test: a wish that nobody answers for a minute is over and cannot be confirmed any more
- test: another Flipper on the same port is not what the link opens
- test: a second tab of the owner waits for the first, says so, and takes over
- test: Stop in a tab that waits: the one that answers makes no press from then on, before it is stored
- test: the tab that answers closes, and the one that waited goes on with the Stop that is stored
- test: the link revoked in a tab that waits: no press is made from then on, and then it is no link in either
- test: the link is seen and revoked in the list when no device of it is connected
- test: one link opens a radio too, by a guest's key, and refuses the main one
- test: revoked by the owner, the link shows nothing any more, and the next one is another
- test: a link for a friend is made for the Flipper, and revoked
- test: test/room.test.mjs
- test: test/share.test.mjs
- example: examples/share.mjs
- doc: ### One link for a friend
- explained: Anyone with your link sees your devices live
- ui: btn-share
- opens: ?f=433.920&m=nfm
- module: native/server/guests.rs
- module: native/server/rooms.rs
- module: src/gear/room.js
- module: src/gear/share.js

## Existence

- api_mcp: not applicable, a button is pressed by a person, the guest or the owner, and no agent presses one (ADR 0016); the devices hang on the visitor's own computer
