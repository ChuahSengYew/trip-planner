/* Where trips are kept. The app only talks to `Store`, so the same web code runs
 * in a browser (IndexedDB) and inside a native shell (files, through the bridge).
 *
 *   open()                 get ready
 *   loadItems()            -> JSON string of every record, or null
 *   saveItems(json)        replace that JSON
 *   loadPhotos()           -> {id: dataUrl}
 *   putPhoto(id, dataUrl)  deletePhoto(id)
 *   share(name, blob)      optional: native share sheet
 *   copy(text)             optional: native clipboard
 *
 * Bridge protocol: docs/NATIVE_SHELLS.md. Keep the two in step.
 */
const Store = (() => {
  // Expo / react-native-webview, Flutter webview_flutter (JavaScriptChannel "TripNative"), Swift WKWebView
  const port = window.ReactNativeWebView || window.TripNative || window.webkit?.messageHandlers?.TripNative;

  if (port) {
    let seq = 0;
    const waiting = new Map();
    window.TripBridge = {
      reply(id, ok, value) {
        const w = waiting.get(id);
        if (!w) return;
        waiting.delete(id);
        ok ? w.resolve(value) : w.reject(new Error(value || 'native error'));
      },
    };
    const call = (op, args = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        waiting.set(id, { resolve, reject });
        port.postMessage(JSON.stringify({ v: 1, id, op, args }));
      });
    const base64 = blob =>
      new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
      });
    return {
      kind: 'native',
      open: () => call('open'),
      loadItems: () => call('loadItems'),
      saveItems: json => call('saveItems', { json }),
      async loadPhotos() {
        const out = {};
        for (const id of await call('listPhotos')) {
          try { out[id] = 'data:image/jpeg;base64,' + (await call('getPhoto', { id })); } catch { /* one bad file must not hide the rest */ }
        }
        return out;
      },
      // Shells store JPEG only, so anything else is converted first.
      async putPhoto(id, dataUrl) {
        if (!dataUrl.startsWith('data:image/jpeg')) {
          const im = new Image();
          im.src = dataUrl;
          await im.decode();
          const c = document.createElement('canvas');
          c.width = im.naturalWidth;
          c.height = im.naturalHeight;
          const x = c.getContext('2d');
          x.fillStyle = '#fff';
          x.fillRect(0, 0, c.width, c.height);
          x.drawImage(im, 0, 0);
          dataUrl = c.toDataURL('image/jpeg', 0.85);
        }
        await call('putPhoto', { id, base64: dataUrl.slice(dataUrl.indexOf(',') + 1) });
      },
      deletePhoto: id => call('deletePhoto', { id }),
      share: async (name, blob) => call('share', { name, base64: await base64(blob) }),
      copy: text => call('copy', { text }),
    };
  }

  let db;
  const tx = (store, mode, run) =>
    new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const q = run(t.objectStore(store));
      t.oncomplete = () => resolve(q?.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  return {
    kind: 'browser',
    async open() {
      db = await new Promise((resolve, reject) => {
        const q = indexedDB.open('trips', 1);
        q.onupgradeneeded = () => {
          q.result.createObjectStore('kv');
          q.result.createObjectStore('photos');
        };
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      navigator.storage?.persist?.().catch(() => {});
    },
    loadItems: () => tx('kv', 'readonly', o => o.get('items')),
    saveItems: json => tx('kv', 'readwrite', o => o.put(json, 'items')),
    async loadPhotos() {
      const ids = await tx('photos', 'readonly', o => o.getAllKeys());
      const data = await tx('photos', 'readonly', o => o.getAll());
      return Object.fromEntries(ids.map((id, i) => [id, data[i]]));
    },
    putPhoto: (id, dataUrl) => tx('photos', 'readwrite', o => o.put(dataUrl, id)),
    deletePhoto: id => tx('photos', 'readwrite', o => o.delete(id)),
  };
})();
