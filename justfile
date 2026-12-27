# waveglass: commands for the person who keeps a radio. `just` lists them.

# Where the owner's key lives in the macOS Keychain. Another entry: just key_service=<name> key
key_service := env('WAVEGLASS_KEY_SERVICE', 'korczis.waveglass.remote-key')

_default:
    @just --list

# print the key that tunes the radio over the internet, from the Keychain (a secret: mind who sees the screen)
[group('radio')]
key:
    @security find-generic-password -s '{{ key_service }}' -w || { echo 'no key in the Keychain under {{ key_service }}: see "Keep the key in the Keychain" in README.md' >&2; exit 1; }
