# Releasing a version

A release is a commit production already serves, never a build made for the release.

1. Raise `version` in `package.json` and in `native/Cargo.toml` (then `native/Cargo.lock`) in a pull
   request; the build refuses two different ones. Land it and wait for Verify production.
2. `node scripts/release.mjs publish`. It takes the commit production serves, refuses one that was
   not verified there, creates the tag and the release with derived notes, attaches the archive
   GitHub Pages deployed, reads it back and writes `.ai/repo/releases/v<version>.yaml`. Run it soon
   after the deploy: GitHub keeps the deployed artifact for a limited time. It can be run again; what
   exists is kept.
3. Commit the record with the next pull request. Until it lands, `majordomus doctor` warns that the
   tag has no record. Never write a record by hand.
4. `node scripts/release.mjs --check` judges the version and every record; CI runs it (gate
   `release`), and every page's footer links the newest recorded release.
