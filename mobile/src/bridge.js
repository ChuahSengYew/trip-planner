// Native half of the bridge in web/js/storage.js. Protocol: docs/NATIVE_SHELLS.md
import * as Clipboard from 'expo-clipboard';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const root = () => new Directory(Paths.document, 'trip-planner');
const photos = () => new Directory(root(), 'photos');
const items = () => new File(root(), 'trips.json');

function photo(id) {
  if (!/^[\w-][\w.-]{0,199}$/.test(id)) throw new Error('bad photo id');
  return new File(photos(), `${id}.jpg`);
}

let saving = Promise.resolve();

const ops = {
  open() {
    photos().create({ intermediates: true, idempotent: true });
  },
  async loadItems() {
    const f = items();
    return f.exists ? f.text() : null;
  },
  // Written beside the real file first, so a crash half way never damages saved trips.
  saveItems({ json }) {
    JSON.parse(json);
    const next = saving.then(async () => {
      const tmp = new File(root(), 'trips.tmp.json');
      await tmp.write(json);
      await tmp.move(items(), { overwrite: true });
    });
    saving = next.catch(() => {});
    return next;
  },
  listPhotos() {
    return photos().list().map(f => f.name).filter(n => n.endsWith('.jpg')).map(n => n.slice(0, -4));
  },
  getPhoto: ({ id }) => photo(id).base64(),
  putPhoto: ({ id, base64 }) => photo(id).write(base64, { encoding: 'base64' }),
  deletePhoto({ id }) {
    const f = photo(id);
    if (f.exists) f.delete();
  },
  async share({ name, base64 }) {
    const f = new File(Paths.cache, name.replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/^\.+/, '') || 'Trip');
    await f.write(base64, { encoding: 'base64' });
    await Sharing.shareAsync(f.uri);
  },
  copy: ({ text }) => Clipboard.setStringAsync(text),
};

// Returns the JavaScript that answers the page.
export async function answer(message) {
  let id = 0;
  try {
    const m = JSON.parse(message);
    id = Number(m.id);
    if (!Object.hasOwn(ops, m.op)) throw new Error(`unknown op ${m.op}`);
    const value = await ops[m.op](m.args ?? {});
    return `window.TripBridge.reply(${id},true,${JSON.stringify(value ?? null)});true;`;
  } catch (e) {
    return `window.TripBridge.reply(${id},false,${JSON.stringify(String(e?.message ?? e))});true;`;
  }
}
