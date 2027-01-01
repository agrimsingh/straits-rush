// Baker side of the traced extension (see api.ts).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Vec2, Vec3 } from '../../core/types';
import type { HeroAtlas, HeroBuilding, HeroMesh, HeroSurface } from '../api';
import { findInput } from '../tools/atlas';
import { tracedImporters } from './api';
import type { TracedHeader, TracedManifest } from './api';

let cur: { desc: number[][]; look: number[]; keys: Map<string, number> } | null = null;
const read = (file: string) => { const p = findInput(file); return { dir: dirname(p), m: JSON.parse(readFileSync(p, 'utf8')) as TracedManifest }; };

export function tracedAtlas(h: HeroBuilding): HeroAtlas | undefined {
  cur = null;
  if (!h.traced) return undefined;
  const { dir, m } = read(h.traced);
  return { albedo: join(dir, m.albedo), normal: join(dir, m.normal), orm: join(dir, m.orm), maxSize: m.maxSize ?? 2048, fallback: (m.fallback ?? '#cfc6b4') as HeroAtlas['fallback'] };
}
export function tracedLod(h: HeroBuilding | null) {
  if (!h?.traced) { cur = null; return; }
  const l = read(h.traced).m.look ?? {};
  cur = { desc: [], keys: new Map(), look: [l.fill ?? 0, l.neutral ?? 0, l.glass ?? 1, 0] };
}
export const tracedHeader = (): TracedHeader | undefined => (cur ? { desc: cur.desc, look: cur.look } : undefined);

export function tracedSurface(s: HeroSurface): HeroSurface {
  const u = cur && s.traced; if (!u) return s;
  return { ...s, rough: undefined, metal: s.metal ?? 0, wear: 0, atlas: { scan: 0, mix: 1, normal: u.normal ?? 1, ao: u.ao ?? 1 } };
}

/** Descriptor index rides in slot float 19. */
export function tracedSlot(s: HeroSurface, v: number[]) {
  const u = s.traced; if (!cur || !u || v[15] < 0.5) return;
  const flags = (u.tile ? 1 : 0) + (u.cut ? 2 : 0) + (u.emit ? 4 : 0) + (u.lamp ? 8 : 0);
  const d = [...(u.rect ?? [0, 0, 1, 1]), u.tile?.[0] ?? 1, u.tile?.[1] ?? 1, flags, u.emit ?? u.lamp ?? 0, u.day ?? 0, u.contact ?? 0.5, u.grain ?? 0, 1 - (u.vertex ?? 1)];
  const key = d.join(','); let i = cur.keys.get(key); if (i === undefined) cur.keys.set(key, (i = cur.desc.push(d) - 1));
  v[19] = i + 1;
}

/** Mesh file: u32 groups; per group u32 surface, nv, ni, then f32 pos, nrm, uv and u32 idx. */
tracedImporters.load = (c, file) => {
  const { dir, m } = read(file), L = m.lods[Math.min(c.lod, m.lods.length - 1)];
  const b = readFileSync(join(dir, L.mesh)), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  let o = 4; const n = new Uint32Array(ab, 0, 1)[0];
  const F = (k: number) => { const a = new Float32Array(ab, o, k); o += k * 4; return a; };
  for (let g = 0; g < n; g++) {
    const [si, nv, ni] = new Uint32Array(ab, o, 3); o += 12;
    const P = F(nv * 3), N = F(nv * 3), U = F(nv * 2), I = new Uint32Array(ab, o, ni); o += ni * 4;
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [];
    for (let i = 0; i < nv; i++) { pos.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); nrm.push([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]); uv.push([U[i * 2], U[i * 2 + 1]]); }
    const idx = Array.from(I); if (ni === 6) idx.push(idx.shift()!);
    c.m.use(m.surfaces[si]); c.m.raw(pos, nrm, uv, idx);
  }
  for (const { q, w } of L.windows ?? []) c.m.window(q[0], q[1], q[2], q[3], w);
  for (const l of L.lights ?? []) c.m.light(l);
};

/** Drop ghost faces (cutouts, small clutter) from the geometry that occludes and casts shadows. */
export function tracedOccluders(m: HeroMesh): HeroMesh {
  if (!m.surfs.some((s) => s.traced?.ghost)) return m;
  const k = Object.create(m) as HeroMesh;
  k.faces = m.faces.filter((f) => f.win >= 0 || !m.surfs[f.surf].traced?.ghost);
  return k;
}
