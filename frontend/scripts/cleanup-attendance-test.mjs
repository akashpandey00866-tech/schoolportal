import { rmSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

const target = resolve(process.argv[2] || '');
const parentPid = Number(process.argv[3]);
const expectedParent = resolve(process.cwd());
if (dirname(target) !== expectedParent || !basename(target).startsWith('.attendance-browser-test-') || !Number.isSafeInteger(parentPid) || parentPid <= 0) process.exit(1);

const delay = ms => new Promise(resolveWait => setTimeout(resolveWait, ms));
for (let attempt = 0; attempt < 60; attempt++) {
  try { process.kill(parentPid, 0); } catch (_) { break; }
  await delay(500);
}
for (let attempt = 0; attempt < 20; attempt++) {
  try { rmSync(target, { recursive: true, force: true }); process.exit(0); } catch (_) { await delay(500); }
}
process.exit(1);
