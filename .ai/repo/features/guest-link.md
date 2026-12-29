---
schema: feature/v1
id: guest-link
kind: feature
title: One link for a friend, to all the devices and the radio you share
short_title: One link for a friend
headline: Send one link, and a friend sees your devices live and wishes for a button; you make each press yourself.
summary: src/gear/share.js makes one link for every device you add to it, and for a radio by a guest's key. The pages meet in a room at the public gate, which reads nothing. A button a friend presses is a wish: it stands beside the live picture, and you press it once or drop it.
status: stable
weight: 102
rules: [project.new-code-tested, project.proven-and-measured, project.devices-are-data, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0019-a-device-in-a-page-is-shared-through-a-room.md, .ai/repo/adrs/0018-a-guest-has-a-key-of-its-own.md]
tags: [remote, security, ui]
---

## What it does

You choose what the link opens, device by device, and the friend has all of it in one list, on a phone too. They see each screen as it changes. A button they press comes to you as a wish: a notice over your page says who wishes for which button of which device, with a sign the friend sees too, beside the live picture. You press it once, or drop it; nothing is pressed by itself, and no click confirms more than one. When the picture has changed since, you look at the new one first. After a minute a wish is over. The link has no end until you revoke it, and it goes on after either page is loaded again or the gate was away. The radio's main key never gets into it: the radio itself says whose key it is given.

## What it does not do

A device is shown only while your page is open. The link opens the very device you added, never another of its kind. Files and Transmit are not shared, but a button you press for a friend works the device's own menus, which can transmit. The page cannot tell which press does, so look at the picture. Where the public gate has no rooms, or all of them are taken, the page says so and nothing is shared. Who has the link sees the screens and the other guests' names. A radio's key is revoked at the radio. A radio plugged in by USB is shared by `waveglass remote` beside it, not from the page.

## Evidence

- test: a friend with the link has the device in their list and sees its screen
- test: a button of the friend is a wish: the owner sees it in whatever pane they are, and may drop it
- test: confirmed, a wish is pressed once, and both see what it did
- test: a picture that changed under a wish has to be looked at before the wish can be confirmed
- test: a wish that nobody answers for a minute is over and cannot be confirmed any more
- test: another Flipper on the same port is not what the link opens
- test: a second tab of the owner waits for the first, says so, and takes over
- test: the link is seen and revoked in the list when no device of it is connected
- test: one link opens a radio too, by a guest's key, and refuses the main one
- test: revoked by the owner, the link shows nothing any more, and the next one is another
- test: a link for a friend is made for the Flipper, and revoked
- test: test/room.test.mjs
- test: test/share.test.mjs
- doc: ### One link for a friend
- explained: Who has it sees each screen, live
- ui: btn-share
- opens: ?f=433.920&m=nfm

## Existence

- api_mcp: not applicable, to press a button for a guest is a person's word in the page, and no agent may give it (ADR 0016); the devices hang on the visitor's own computer
