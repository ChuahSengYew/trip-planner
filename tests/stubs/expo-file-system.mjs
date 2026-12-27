// Disk-backed stand-in with the parts of expo-file-system (SDK 58) that mobile/src/bridge.js uses.
import * as fs from 'node:fs';
import { basename, join } from 'node:path';
const at = p => (typeof p === 'string' ? p : p.uri);
export class File {
  constructor(...p) { this.uri = join(...p.map(at)); }
  get name() { return basename(this.uri); }
  get exists() { return fs.existsSync(this.uri); }
  async text() { return fs.readFileSync(this.uri, 'utf8'); }
  async base64() { return fs.readFileSync(this.uri, 'base64'); }
  async write(c, o = {}) { fs.writeFileSync(this.uri, c, o.encoding ?? 'utf8'); }
  async move(to, o = {}) { if (to.exists && !o.overwrite) throw new Error('exists'); fs.renameSync(this.uri, to.uri); this.uri = to.uri; }
  delete() { fs.rmSync(this.uri); }
}
export class Directory {
  constructor(...p) { this.uri = join(...p.map(at)); }
  create(o = {}) { if (fs.existsSync(this.uri) && !o.idempotent) throw new Error('exists'); fs.mkdirSync(this.uri, { recursive: !!o.intermediates || !!o.idempotent }); }
  list() { return fs.readdirSync(this.uri).map(n => new File(this.uri, n)); }
}
const base = process.env.TRIP_TEST_DIR;
export const Paths = { document: new Directory(base, 'documents'), cache: new Directory(base, 'cache') };
