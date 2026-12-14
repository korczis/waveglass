---
schema: knowledge/v1
id: webusb-hackrf
kind: knowledge
class: lesson
title: "WebUSB and the HackRF: one owner of the device, transfers that end only on release, a receiver too fast to fall behind without CPU throttling"
description: "Before changing src/usb.js, its browser test, or proving the page with a real HackRF."
status: verified
epistemics: observed
date: 2026-12-14
tags:
  - webusb
  - hackrf
  - browser
  - testing
about: "src/usb.js"
route: project
provenance:
  origin: authored
---

# WebUSB and the HackRF: what the code does not say

- **One owner.** WebUSB claims interface 0; if `waveglass.service`, `hackrf_transfer`, SoapySDR or
  another tab holds the radio, `claimInterface` fails. Stop the server before a browser test with
  the real radio, and start it after.
- **Pending transfers hang after RX is switched off.** They end only when the interface is
  released (`releaseInterface`/`close`); a stop that awaits them before releasing never returns.
  `src/usb.js` attaches a `catch` to every transfer for that reason.
- **The receiver is fast.** At 10 MS/s the wasm WFM receiver runs at a few percent of a core and
  takes 230 MB/s of bursts; the e2e test makes it fall behind by throttling the CPU through CDP
  (`Emulation.setCPUThrottlingRate`, rate 40), which in Chrome 14x made blocks drop.
- **A test left in another mode.** The e2e steps run in sequence: a USB step that measures SNR
  must set WFM itself (NFM has no SNR reading).
- **Headless Chrome cannot grant a real device.** A real-radio proof needs a headed browser with
  a click on the chooser, or the Chrome policy `WebUsbAllowDevicesForUrls` for the test origin
  (then the page still opens it only on a click).
- **Platforms.** Linux needs read-write access to 1d50:6089 (udev); Windows needs WinUSB (Zadig);
  macOS needs nothing.
