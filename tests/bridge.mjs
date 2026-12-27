// Runs the Expo side of the bridge in Node, with stand-ins for the native modules.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = (process.env.TRIP_TEST_DIR = mkdtempSync(join(tmpdir(), 'trip-')));
mkdirSync(join(dir, 'cache'));
globalThis.shared = [];
const stub = new URL('./stubs/expo-file-system.mjs', import.meta.url).href;
const source = readFileSync(new URL('../mobile/src/bridge.js', import.meta.url), 'utf8')
  .replace("'expo-file-system'", `'${stub}'`)
  .replace("import * as Clipboard from 'expo-clipboard'", 'const Clipboard = { setStringAsync: async t => { globalThis.copied = t; } }')
  .replace("import * as Sharing from 'expo-sharing'", 'const Sharing = { shareAsync: async u => { globalThis.shared.push(u); } }');
const file = join(dir, 'bridge.mjs');
writeFileSync(file, source);
const { answer } = await import(file);

let n = 0;
async function call(op, args) {
  let out;
  globalThis.window = { TripBridge: { reply: (id, ok, value) => { out = { id, ok, value }; } } };
  (0, eval)(await answer(JSON.stringify({ v: 1, id: ++n, op, args })));
  assert.equal(out.id, n);
  return out;
}
assert.ok((await call('open')).ok);
assert.ok((await call('open')).ok, 'opening twice is fine');
assert.equal((await call('loadItems')).value, null);
const nasty = JSON.stringify({ a: { t: 'quote " \u2028 </script> 会議' } });
await Promise.all([call('saveItems', { json: '{}' })]);
assert.ok((await call('saveItems', { json: nasty })).ok);
assert.equal((await call('loadItems')).value, nasty);
assert.equal((await call('saveItems', { json: 'broken' })).ok, false);
assert.equal((await call('loadItems')).value, nasty, 'bad data never replaces good data');
assert.ok((await call('putPhoto', { id: 'abc1', base64: 'aGVsbG8=' })).ok);
assert.deepEqual((await call('listPhotos')).value, ['abc1']);
assert.equal((await call('getPhoto', { id: 'abc1' })).value, 'aGVsbG8=');
assert.equal((await call('getPhoto', { id: '../trips' })).ok, false);
assert.ok((await call('deletePhoto', { id: 'abc1' })).ok);
assert.deepEqual((await call('listPhotos')).value, []);
await call('share', { name: '../My trip.pdf', base64: 'aGVsbG8=' });
assert.ok(shared[0].endsWith('My trip.pdf') && shared[0].startsWith(join(dir, 'cache')) && existsSync(shared[0]), shared[0]);
await call('copy', { text: 'hi' });
assert.equal(copied, 'hi');
assert.equal((await call('constructor')).ok, false);
console.log('ok  Expo bridge saves, loads, shares and rejects bad input');
