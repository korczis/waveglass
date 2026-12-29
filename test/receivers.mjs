// What can be received, for a test or a benchmark of a radio in this page: the shipped packages in the
// page's own registry (src/profiles.js over the real profile.wasm), and what a receiver is built from.
import { readFileSync } from 'node:fs';
import '../src/bands.js';
import '../src/profiles.js';
import '../src/floor.js';
import '../src/rules.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const { of, local } = globalThis.WaveglassProfiles;
/** The lookups over the shipped profiles. */
export const kinds = of(JSON.parse(read('server/profiles.json')).registry.profiles);
/** The block and the values of the receiver of a mode, its own where `parameters` says none. */
export const how = (mode, parameters = {}) => kinds.how({ mode, parameters });
/** A registry of its own, with nothing kept from before. */
export const registry = () => local({ wasm: async () => read('src/wasm/profile.wasm'), rhai: async () => read('src/wasm/rhai.wasm'), storage: { getItem: () => null, setItem() {} } });
