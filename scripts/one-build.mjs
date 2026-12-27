// One build of a checkout at a time: two write the same dist/, and one of them would delete what the other
// is still copying. The second is refused with who runs; a build that was killed leaves a file nobody
// holds, and the next one takes it.
//
//   alone(file, { pid, alive, exit })   takes `file` for this process and gives it back when it ends
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';

/** Whether a process runs; one of another user runs too, though it may not be signalled. */
export function running(pid, kill = process.kill.bind(process)) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

export function alone(file, { pid = process.pid, alive = running, exit = (fn) => process.once('exit', fn) } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  const take = () => { const f = openSync(file, 'wx'); writeSync(f, String(pid)); closeSync(f); };
  try { take(); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const holder = Number(readFileSync(file, 'utf8'));
    if (alive(holder)) throw new Error(`a build of this checkout runs already (process ${holder}): wait for it, or delete ${file} when that process is no build`);
    rmSync(file, { force: true });
    take();
  }
  exit(() => rmSync(file, { force: true }));
}
