// A device shown to a friend, the owner's side and the friend's in one program: the friend presses a button and it is
// pressed at once; the owner stops that; then the owner confirms each press: what the friend presses is
// a request, carried out once and only after that very request is confirmed (src/gear/room.js, ADR 0019). The device is invented.
//
//   node examples/share.mjs  # in a room in memory, without a network
//   PORT=8078 WAVEGLASS_GATE_UPLINK=$(openssl rand -hex 32) server/native/waveglass gate  # or through a gate: start one, and leave it running
//   node examples/share.mjs http://127.0.0.1:8078  # then, in another terminal, go through it
import '../src/gear/room.js';

const { create, host, guest, gate, sign } = globalThis.WaveglassRoom;
const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (is, what) => { for (let i = 0; i < 500; i++) { if (is()) return; await nap(20); } throw new Error(`never: ${what}`); };

/** What the gate does (native/server/rooms.rs), without its bounds: two lists that each side reads from where it was. */
function memory() {
  const sides = { host: [], guest: [] };
  return async (id, side, { after, say }) => {
    sides[side].push(...say);
    const other = sides[side === 'host' ? 'guest' : 'host'];
    await nap(10);
    return { at: other.length, heard: after === null ? [] : other.slice(after) };
  };
}
const post = process.argv[2] ? gate(process.argv[2]) : memory();
const calm = { post, nap, pause: () => 200 };

const link = await create(); // the key goes to the friend; the secret stays with the owner
const pressed = [];
const by = [];
const owner = host({ ...link, ...calm, how: 'press', onPress: (one) => by.push(one), press: async (device, button, long, still) => { if (!still()) return false; pressed.push(`${device} ${button}`); return true; } });
const lamp = owner.unit('lamp', { name: 'Lamp', about: 'invented', keys: [{ key: 'ok', label: 'Shine', on: 'Enter', at: 5 }] });
const picture = (n) => lamp.frame(new Uint8Array(1024).fill(n));
picture(1);

let seen = { here: false, units: new Map(), wish: null, ended: null };
const friend = guest({ key: link.key, name: 'Petr', ...calm, onFrame() {}, onState(state) { seen = state; } });
await until(() => seen.here && seen.units.has('lamp'), 'the friend sees the lamp');
console.log(`Petr (${sign(await friend.id)}) sees: ${seen.units.get('lamp').facts.name}`);

for (const button of ['ok', 'ok']) friend.wish('lamp', button);
await until(() => pressed.length === 2, 'both are pressed');
await until(() => by.length === 2, 'the owner reads of both');
console.log(`pressed at once, in order: ${pressed.join(', ')}; the owner reads by whom: ${by.map((one) => `${one.name} (${sign(one.id)})`).join(', ')}`);
owner.choose('none');
await until(() => seen.may === 'none', 'the friend is told');
console.log(`stopped by the owner, a press is sent: ${await friend.wish('lamp', 'ok') !== null}`);
owner.choose('ask');
await until(() => seen.may === 'ask', 'the friend is told');
pressed.length = 0;

await friend.wish('lamp', 'ok');
await until(() => owner.wishes().length, 'the wish arrives');
const [wish] = owner.wishes();
console.log(`a wish: ${wish.key}; pressed so far: ${pressed.length}`);
console.log(`confirmed before the owner saw it: ${await owner.confirm(wish.id)}`);
owner.show(wish.id);
picture(2);
console.log(`the picture changed, confirmed unseen: ${await owner.confirm(wish.id)}`);
owner.looked(wish.id);
console.log(`looked at, confirmed: ${await owner.confirm(wish.id)}; once more: ${await owner.confirm(wish.id)}`);
await until(() => seen.ended && !seen.ended.direct, 'the friend is told');
console.log(`the friend reads: ${seen.ended.how}; pressed: ${pressed.join(', ')}`);
friend.close();
await owner.close();
if (pressed.join() !== 'lamp ok') process.exitCode = 1;
setTimeout(() => process.exit(), 100); // a request the gate still holds is not waited for
