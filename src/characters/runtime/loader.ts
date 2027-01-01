/** Loads a character set from /__cursor/assets/characters/<name>/. Failures resolve to null. */
import { assetIO } from '../../core/assets-io';
import { decodeAnyMesh } from '../shared/codec';
import { FORMAT_VERSION, type CharacterDef, type CharacterPart, type CharacterSet, type CharMesh } from '../shared/format';
import { decodeImage, type Img } from './image';
import type { Decoded } from './textures';

export const validSetName = (n: string | null | undefined): n is string => !!n && /^[A-Za-z0-9][\w.-]*$/.test(n) && !n.includes('..');

export class LoadedSet {
  readonly parts = new Map<string, CharacterPart>();
  readonly chars = new Map<string, CharacterDef>();
  bytes = 0;
  /** Archive opened for ranged reads. */
  pack: { read(name: string): Promise<ArrayBuffer> } | null = null;
  private meshes = new Map<string, Promise<CharMesh | null>>();
  constructor(readonly dir: string, readonly set: CharacterSet) {
    for (const p of set.parts) this.parts.set(p.id, p);
    for (const c of set.characters) this.chars.set(c.id, c);
  }
  private async read(file: string) {
    if (typeof file !== 'string' || file.includes('..')) return null;
    const b = this.pack ? await this.pack.read(file).catch(() => null) : await assetIO.tryRead(this.dir + file);
    if (b) this.bytes += b.byteLength;
    return b;
  }
  mesh(file: string): Promise<CharMesh | null> {
    let m = this.meshes.get(file);
    if (!m) {
      m = this.read(file).then(async (b) => (b ? check(await decodeAnyMesh(b)) : null)).catch(() => null);
      this.meshes.set(file, m);
    }
    return m;
  }
  forget() { this.meshes.clear(); }
  private async img(file: string | undefined, max: number): Promise<Img | null> {
    if (!file) return null;
    const b = await this.read(file);
    if (!b) return null;
    try { return await decodeImage(b, file, max); } catch { return null; }
  }
  async texture(key: string, max: number, surfMax = max): Promise<Decoded | null> {
    const t = this.set.textures[key];
    if (!t) return null;
    const [albedo, normal, orm] = await Promise.all([this.img(t.albedo, max), this.img(t.normal, surfMax), this.img(t.orm, surfMax)]);
    return albedo ? { albedo, normal, orm } : null;
  }
  /** By id or by index. */
  find(id: string | number | undefined | null): CharacterDef | undefined {
    if (id === undefined || id === null || id === '') return this.set.characters[0];
    return this.chars.get(String(id)) ?? (/^\d+$/.test(String(id)) ? this.set.characters[Number(id)] : undefined);
  }
}

function check(m: CharMesh): CharMesh | null {
  if (!m.count || m.index.length < 3) return null;
  for (let i = 0; i < m.index.length; i++) if (m.index[i]! >= m.count) return null;
  return m;
}

export function parseSet(j: unknown): CharacterSet | null {
  const s = j as CharacterSet | null;
  if (!s || s.format !== 'characters' || !(s.version <= FORMAT_VERSION) || !Array.isArray(s.parts) || !Array.isArray(s.characters) || !s.textures) return null;
  return s;
}

/** The packed `<name>.pack.bin`, or a loose folder `<name>/set.json`. The pack wins when both exist. */
export async function loadSet(name: string, packedFirst = false): Promise<LoadedSet | null> {
  if (!validSetName(name)) return null;
  const base = `characters/${name}`;
  const packed = `characters/${name}.pack.bin/`;
  const first = packedFirst || name === 'live' || assetIO.peek(`characters/${name}.pack.bin`);
  for (const dir of first ? [packed, base + '/'] : [base + '/', packed]) {
    if (dir === packed && first) {
      // Ranged, so that opening reads only the header and manifest.
      try {
        const pk = await assetIO.pack(`characters/${name}.pack.bin`, { mode: 'range' });
        const s = parseSet(await pk.json('set.json'));
        if (s) { const l = new LoadedSet(dir, s); l.pack = pk; return l; }
      } catch { /* no pack */ }
      continue;
    }
    const s = parseSet(await assetIO.tryJson(dir + 'set.json'));
    if (s) return new LoadedSet(dir, s);
  }
  return null;
}
