// Runs the built app in Chromium three ways: website (offline), inside a native shell, and as a Claude artifact.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import formats from 'ajv-formats';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let release = ''; // set to serve a newer build of the website
const server = createServer(async (q, s) => {
  try {
    const p = new URL(q.url, 'http://x').pathname;
    const f = join(root, 'dist', p.endsWith('/') ? p + 'index.html' : p);
    let b = await readFile(f);
    if (release && p.endsWith('/sw.js')) b = String(b).replace(/trips-\w+/, `trips-${release}`);
    if (release && p.endsWith('/app.css')) b = `${b}\n:root{--release:${release}}`;
    s.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(b);
  } catch { s.writeHead(404).end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}`;
const photo = { name: 'r.png', mimeType: 'image/png', buffer: await readFile(join(root, 'web/icon-192.png')) };
const ajv = new Ajv({ allErrors: true });
formats(ajv);
const valid = ajv.compile(JSON.parse(await readFile(join(root, 'schema/trip.schema.json'), 'utf8')));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function open(init) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  if (init) await init(page);
  return { context, page, errors };
}
const times = page => page.$$eval('#list li', l => l.map(x => x.querySelector('.tm').firstChild.data + ' ' + x.querySelector('h3').innerText));
async function addReceipt(page) {
  await page.click('#n-money');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-a=snap]')]);
  await chooser.setFiles(photo);
  await page.waitForSelector('#ph-rcpt .th img');
  await page.fill('#f-title', 'Tea');
  await page.fill('#f-amt', '9');
  await page.click('[data-a=save]');
  await page.waitForFunction(() => /^Saved/.test(document.getElementById('stat').textContent));
}
const receiptShows = page => page.waitForFunction(() => document.querySelector('#main .th img')?.naturalWidth > 0);

// ---- website, with the network off
{
  const { context, page, errors } = await open();
  await page.goto(base + '/web/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
  await page.waitForFunction(async () => (await caches.keys()).length > 0 && navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await page.click('text=Try a sample trip');
  const before = await times(page);
  await page.locator('[data-a$=":dur:1"]').nth(1).click();
  const after = await times(page);
  assert.equal(before[2].slice(0, 5), '10:45');
  assert.equal(after[2].slice(0, 5), '10:50', 'later events shift');
  assert.equal(after[4].slice(0, 5), '18:30', 'fixed events stay put');
  await addReceipt(page);
  await page.reload();
  await receiptShows(page);
  await page.click('#n-files');
  await page.click('[data-a=json]');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-a=out]')]);
  const json = JSON.parse(await readFile(await d.path(), 'utf8'));
  assert.ok(valid(json), JSON.stringify(valid.errors));
  assert.equal(Object.keys(json.photos).length, 1);
  assert.deepEqual(errors, []);
  console.log('ok  website works offline, keeps photos, exports valid JSON');
}

// ---- an installed website updates itself, but never while something is being typed
{
  const { page, errors } = await open();
  const running = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--release'));
  await page.goto(base + '/web/');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await page.click('text=Try a sample trip');
  await page.waitForTimeout(800);
  release = 'r2';
  await page.reload(); // one opening is enough
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--release') === 'r2');
  await page.waitForSelector('#list li');
  await page.click('#n-files');
  await page.click('[data-a=update]');
  await page.waitForSelector('text=You have the latest version.');
  await page.click('#n-plan');
  await page.click('[data-a="event:"]');
  await page.fill('#f-title', 'Half typed');
  release = 'r3';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('text=A new version is ready.');
  assert.equal(await page.inputValue('#f-title'), 'Half typed');
  assert.equal(await running(), 'r2');
  await page.click('[data-a=save]');
  await page.waitForTimeout(900);
  await page.reload();
  await page.waitForSelector('text=Half typed');
  assert.equal(await running(), 'r3');
  release = '';
  assert.deepEqual(errors, []);
  console.log('ok  installed website updates itself and keeps what you are typing');
}

// ---- one calendar picks both ends of a range
{
  const { page, errors } = await open();
  await page.goto(base + '/trip-planner.html');
  await page.click('text=Start a trip');
  await page.fill('#f-name', 'Range');
  await page.click('#cal-n');
  const month = (await page.getAttribute('.cg button', 'id')).slice(2, 9);
  const day = n => page.click(`#c-${month}-${n}`);
  await day('20');
  await page.click('[data-a=save]');
  assert.equal(await page.isVisible('#ferr'), true, 'a half-made choice cannot be saved');
  await day('12'); // before the first day: starts again from here
  await day('15');
  assert.equal(await page.locator('.cal').count(), 0, 'closes once both days are picked');
  assert.match(await page.innerText('#f-start'), /4 days/);
  await page.click('[data-a=save]');
  await page.waitForSelector('#days');
  assert.deepEqual(await page.$$eval('#days button', b => b.map(x => x.id.slice(2))), ['12', '13', '14', '15'].map(d => `${month}-${d}`));
  await page.click('#n-flights');
  await page.click('[data-a="stay:"]');
  await page.fill('#f-name', 'Hotel');
  await page.click('#f-pd');
  await day('13');
  await page.click('#f-pd'); // closing early puts the old dates back
  assert.match(await page.innerText('#f-pd'), /3 nights/);
  await page.click('#f-pd');
  await day('13');
  await day('14');
  await page.click('[data-a=save]');
  await page.waitForSelector('text=1 night.');
  assert.deepEqual(errors, []);
  console.log('ok  one calendar picks trip and accommodation dates');
}

// ---- native shells: the three ways a shell can expose its message port
for (const shell of ['ReactNativeWebView', 'TripNative', 'webkit']) {
  const disk = { items: null, photos: {}, shared: [], copied: '' };
  const { page, errors } = await open(async p => {
    await p.exposeFunction('__native', async raw => {
      const { id, op, args } = JSON.parse(raw);
      const run = {
        open: () => null, loadItems: () => disk.items, saveItems: a => void (disk.items = a.json), listPhotos: () => Object.keys(disk.photos),
        getPhoto: a => disk.photos[a.id], putPhoto: a => void (disk.photos[a.id] = a.base64), deletePhoto: a => void delete disk.photos[a.id],
        share: a => void disk.shared.push(a), copy: a => void (disk.copied = a.text),
      }[op];
      p.evaluate(([i, v]) => window.TripBridge.reply(i, true, v), [id, run(args) ?? null]).catch(() => {});
    });
    await p.addInitScript(s => {
      const port = { postMessage: m => void window.__native(m) };
      if (s === 'webkit') window.webkit = { messageHandlers: { TripNative: port } };
      else window[s] = port;
    }, shell);
  });
  await page.goto(base + '/trip-planner.html');
  await page.click('text=Try a sample trip');
  await addReceipt(page);
  const saved = Object.values(disk.photos);
  assert.equal(saved.length, 1);
  assert.equal(Buffer.from(saved[0], 'base64').subarray(0, 2).toString('hex'), 'ffd8', 'photos are stored as JPEG');
  await page.reload();
  await receiptShows(page);
  await page.click('#n-files');
  for (const [i, a] of ['pdf', 'xls', 'json'].entries()) {
    await page.click(`[data-a=${a}]`);
    while (disk.shared.length <= i) await page.waitForTimeout(50);
  }
  const head = i => Buffer.from(disk.shared[i].base64, 'base64');
  assert.equal(head(0).subarray(0, 4).toString(), '%PDF');
  assert.equal(head(1).subarray(0, 2).toString(), 'PK');
  assert.ok(valid(JSON.parse(head(2).toString())));
  await page.click('[data-a=copyjson]');
  await page.waitForTimeout(100);
  assert.ok(disk.copied.startsWith('{'));
  assert.deepEqual(errors, []);
  console.log(`ok  native shell through ${shell}`);
}

// ---- Claude artifact: shared database and uploads
{
  const { page, errors } = await open(p => p.addInitScript(() => {
    const D = (window.D = new Map());
    let next;
    const fire = () => next?.({ docs: [...D].map(([id, v]) => ({ id, data: () => v })), metadata: { fromCache: false } });
    const db = {
      doc: path => ({ set: async v => { D.set(path.slice(6), structuredClone(v)); fire(); }, delete: async () => { D.delete(path.slice(6)); fire(); } }),
      collection: () => ({ onSnapshot: f => { next = f; setTimeout(fire, 20); } }),
    };
    window.claude = { use: async n => ({ db, assets: { upload: async b => ({ id: 'asset_' + b.size }), delete: async () => {} }, downloads: { save: async f => { window.savedFile = f.filename; } } })[n] };
  }));
  await page.goto(base + '/trip-planner.html');
  await page.click('text=Try a sample trip');
  await page.waitForFunction(() => window.D.size > 15);
  await page.click('#n-files');
  await page.click('[data-a=json]');
  await page.waitForFunction(() => window.savedFile);
  assert.deepEqual(errors, []);
  console.log('ok  Claude artifact database and downloads');
}
await browser.close();
server.close();
