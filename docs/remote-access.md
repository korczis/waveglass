# Verifying access to a shared receiver

A listening session, permission to tune and a useful RF signal are three separate observations.
A radio can stream continuous audio from an empty channel. Audio level alone cannot establish
that the requested station is on air. This procedure tests each observation independently.

## Operator workflow

1. Open `app/?remote=attic`. The ID addresses one radio at the configured rendezvous.
2. If the page says **Listen only**, choose a station. The dial continues to show the receiver's
   current frequency. The button next to the key field gives the requested frequency.
3. Paste a key or a private link for this radio, then verify. Escape cancels the proposed tune.
   The owner prints the key with `just key`, once it is [in the Keychain](../README.md).
   Tuning changes the channel for all listeners. A listening guest has no tuning permission.
4. Reopen the plain link in the same profile. Check the saved status under **Radio**.
   Use **Forget key** to remove the credential and end the privileged connection.
   A public receiver can then reconnect for listening. Revoke guest access on the host if needed.

Use the built-in copy action on a trusted device. A copied link is a bearer credential. A browser
stores [localStorage by origin](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage).
A development server on another port has its own store. To move access, paste a private link into
the destination radio's password field. The page parses it locally without opening that address.

## URL and storage contract

| Input | Effect |
| --- | --- |
| `?remote=attic` | Read the saved key for this radio, if any. |
| `?remote=attic#key=EXAMPLE` | Try a provisional key. Keep other fragment parameters. |
| `?remote=attic&key=EXAMPLE` | Legacy input. The first HTTP request can expose this value. |
| `?remote=attic&f=100.5&m=wfm` or `&module=airband` | Say what was asked. With a key, offer it with one press; without one, name it beside *Enter key*. Opening it tunes nothing. |
| An address copied from the page | A link like the one above: it asks for the place where the radio stood when it was copied. Loaded again, or reached by Back, the same address asks nothing. |
| A key or link in the form | Verify against the selected ID. Reject a link for a different ID. |

The examples contain placeholders. Use URL encoding for literal plus signs (`%2B`), slashes
(`%2F`) and padding (`%3D`). Newly copied links use a
[fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment).
Moving a query value out of the address cannot remove it from an earlier request or log.
Never include a live key in a screenshot, support ticket, shell argument or test fixture.

The page removes both key parameters with `history.replaceState`. A candidate stays in memory
until the existing handshake verifies the radio's proof and the connection answers. The key
slot is `waveglass.remote-key.<id>`. The host grants permissions independently. A verified
listen-only guest can return without a second invitation. A wrong candidate leaves the old
slot intact. The status identifies a browser that could only retain a key for this tab.
When switching radios explicitly in the picker, an owner's working key can also open a second
radio configured with that same key. Incoming links never use another radio's key.

Local storage is readable by other scripts on this origin. Use a dedicated origin and trusted
profile. A clean profile starts empty. Forgetting a key here cannot revoke a copied link or
end other browsers' sessions. For visitors create a revocable guest with the minimum rights.
See [guest access](../.ai/repo/adrs/0018-a-guest-has-a-key-of-its-own.md).

## Reproducible checks

Run from the repository root with the pinned tools, built site and native program. Set
`CHROME` to the browser executable if needed. The WebRTC tests create their own local gate
and simulated receiver. They do not require access to a personal radio.

```sh
node --test --experimental-test-coverage --test-coverage-include=src/remote-keys.js \
  --test-coverage-lines=100 --test-coverage-branches=100 --test-coverage-functions=100 \
  test/remote-keys.test.mjs
node scripts/proven.mjs
node bench/page.mjs --check
node test/remote.cjs
node test/guest.cjs
```

For a live check, run `node test/observe.cjs https://korczis.github.io/waveglass/cs/app/ home`.
It uses an empty browser profile and a public listening session. It checks advancing hardware
frames, the blocked dial, and audio delivery if a channel is active. It never saves audio.
It can fail if a different listener retunes the shared receiver during the observation.

For a local simulator at the default port, compare the actual applied parameters with those
shown in the browser. With playback running, use the page's WebMCP implementation in the
developer console. Send the tune only to a simulator or a receiver you have permission to change.

```js
const radio = window.WaveglassApp.AGENT;
await radio.tune({ freq_mhz: 98, span_mhz: 8, mode: 'wfm', listen_mhz: 99.1 });
const frame = await radio.receiver();
console.assert(frame.listen_mhz === 99.1 && frame.mode === 'wfm');
```

```sh
curl -fsS http://127.0.0.1:8073/api/params
```

Expect `freq` of 98000000 and `listen` of 99100000 Hz. The API reports the centre of the
sampled band and the demodulator frequency separately. WebMCP uses the active page's access
level. A browser key is neither an API token nor a management credential.

| Experiment | Observable acceptance criterion |
| --- | --- |
| A link with a frequency or a module, key kept or in the link | The card names it, `/api/params` stays the same, and one press changes it. |
| Anonymous receiver | No frequency, zoom or URL jump while the key form awaits input. |
| Correct, incorrect, then reload | The last verified key is reused after reload. |
| Listen-only guest | A reload connects. A tune fails and sharing stays unavailable. |
| Delayed echo or refusal | UI, URL, status and next matching frame agree with the latest selection. |
| Simulated FM | The station at 99.1 MHz yields its 880 Hz test tone within 40 Hz. |
| Live reception | Check frame frequency, peak relative to the local floor, pilot and RDS separately. |

[Lean](../proofs/Waveglass/RemoteKeys.lean) models a store indexed by radio ID. For an
unchanged store, only the matching attempt can commit a verified nonempty candidate or
explicit removal. A different ID is invariant. The [dial model](../proofs/Waveglass/Pan.lean)
also shows that any sequence of older replies preserves the newest applied choice.
[Cases](../proofs/Cases.lean) cross-check 72 key transitions and three reply orders with
the page. These are models of client decisions. They assume the handshake verdict and
monotone request numbers within one page. They make no claim about concurrent tabs,
network delivery, cryptographic strength or the content of a live transmission.

The benchmark measures the time per in-memory decision against a 500 ns limit. It excludes
storage, cryptography, network latency, media buffering and rendering. Run on an idle host
and report the runtime and CPU with the result. Browser tests exercise those boundaries
separately. A failure at a boundary calls for inspecting that trace even when the proof passes.
