// For a program that drives Chrome by itself (scripts/site-audit.mjs starts the vendored audit): every
// page it opens is told that no real radio waits. The app asks that once when it loads, a browser writes
// a request that failed into the console, and an outage of the rendezvous is no fault of the page.
// Every other error stays an error. Loaded before that program: node --require <this file> <program>
'use strict';
const { chromium } = require('playwright-core');
const { nobodyWaits } = require('./panes.cjs');

const launch = chromium.launch.bind(chromium);
chromium.launch = async (...how) => {
  const browser = await launch(...how);
  const open = browser.newContext.bind(browser);
  browser.newContext = async (...a) => { const context = await open(...a); await nobodyWaits(context); return context; };
  return browser;
};
