---
schema: context/v1
id: ai.repo.releases
kind: context
title: Release records
description: One record per published release, written by scripts/release.mjs from what was published.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
children:
  require_contract: false
---

# Release records

`v<version>.yaml` is evidence, not a plan. `node scripts/release.mjs publish` releases the version
`package.json` declares from the commit production serves, attaches the archive GitHub Pages
deployed, reads that archive back and writes its digest and size here. The record lands with the
next pull request. Never edit one by hand: `node scripts/release.mjs --check` refuses a record that
breaks its shape, and the site's footer names the newest one.
