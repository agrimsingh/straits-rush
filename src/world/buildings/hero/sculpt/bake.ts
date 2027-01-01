// Baker side of the sculpt extension (see api.ts).
import { readFileSync } from 'node:fs';
import type { Vec2, Vec3 } from '../../core/types';
import { at } from '../api';
import type { HeroAtlas, HeroBuilding, HeroRect, HeroSurface, HeroWindow } from '../api';
import { findInput } from '../tools/atlas';
import { sculptImporters } from './api';
import type { SculptHeader, SculptManifest, SculptUse } from './api';

let man: SculptManifest | null = null;
let cur: { desc: number[][]; keys: Map<string, number>; coarse: boolean } | null = null;

/** Load a hero's manifest and return the shared atlas it describes. */
export function sculptAtlas(h: HeroBuilding): HeroAtlas | undefined {
  man = null; cur = null;
  if (!h.sculpt) return h.atlas;
  man = JSON.parse(readFileSync(findInput(h.sculpt), 'utf8')) as SculptManifest;
  const regions: Record<string, HeroRect> = {};
  for (const [k, t] of Object.entries(man.tiles)) regions[k] = t.rect;
  return { albedo: man.albedo, normal: man.normal, orm: man.orm, regions, ...h.atlas };
}
/** Coarse LODs keep fill, bounce, ageing and glass grading; only `far` tiles replace the automatic relief. */
export function sculptLod(on: boolean, coarse = false) { cur = on && man ? { desc: [], keys: new Map(), coarse } : null; }
export const sculptHeader = (): SculptHeader | undefined => (cur ? { desc: cur.desc } : undefined);

function use(s: HeroSurface) {
  const u: SculptUse | undefined = typeof s.sculpt === 'string' ? { tile: s.sculpt } : s.sculpt;
  return u && cur?.coarse && !(u.far ?? man?.tiles[u.tile]?.far) ? undefined : u;
}
function tileOf(name: string) { const t = man?.tiles[name]; if (!t) throw new Error(`unknown sculpt tile '${name}'`); return t; }

/** Metres per repeat along u and v, 0 on an axis that does not repeat. */
export function sculptRepeat(s: HeroSurface): [number, number] | null {
  const u = cur && use(s); if (!u) return null;
  const t = tileOf(u.tile), r = u.repeat ?? t.repeat, k = u.scale ?? 1;
  return r ? [r === 'v' ? 0 : t.size[0] * k, r === 'u' ? 0 : t.size[1] * k] : null;
}

/** The equivalent shared-atlas surface. */
export function sculptSurface(s: HeroSurface): HeroSurface {
  const u = cur && use(s); if (!u) return s;
  const t = tileOf(u.tile);
  return { ...s, tint: t.mode === 'color' ? undefined : s.tint, rough: undefined, metal: s.metal ?? 0, atlas: { region: u.tile, scan: 0, normal: (t.normal ?? 1) * (u.normal ?? 1), ao: (t.ao ?? 1) * (u.ao ?? 1) } };
}

/** Descriptor index rides in slot float 19 on atlas surfaces and 20 on others, beside `finish`. */
/** Whether a surface gets a sculpt descriptor. */
export const sculptClaims = (s: HeroSurface) => !!cur && !!(use(s) || s.fill || s.age || s.bounce);
export function sculptSlot(s: HeroSurface, v: number[]) {
  if (!cur || !sculptClaims(s)) return;
  const u = use(s), t = u ? tileOf(u.tile) : null, k = u?.scale ?? 1;
  const rep = t ? sculptRepeat(s) : null;
  // flags: 1 world, 2 glow mask, 4 repeat u, 8 repeat v, 16 textured glow mask
  const flags = t ? (rep ? (rep[0] ? 4 : 0) + (rep[1] ? 8 : 0) : t.map === 'world' ? 1 : 0) + (t.glowMask === 'lit' ? 16 : t.glowMask ? 2 : 0) : 0;
  const d = t && u ? [...t.rect, t.size[0] * k, t.size[1] * k, (t.depth ?? 0) * (u.relief ?? 1), flags, t.rough ?? (t.glowMask === 'lit' ? 0.6 : -1), s.fill ?? 0, s.age ?? 0, s.bounce ?? 0, u.recess?.[0] ?? 0, u.recess?.[1] ?? 0, 0, 0]
    : [0, 0, 1, 1, 1, 1, 0, 0, -1, s.fill ?? 0, s.age ?? 0, s.bounce ?? 0];
  const key = d.join(','); let i = cur.keys.get(key); if (i === undefined) cur.keys.set(key, (i = cur.desc.push(d) - 1));
  v[v[15] > 0.5 ? 19 : 20] = i + 1;
}

/** Grade above the frame bits of a window slot: 6 bits gain, 4 bits chroma. */
export function sculptWin(w: HeroWindow, v: number[]) {
  if (!cur || !w.grade) return;
  const g = Math.max(1, Math.min(63, Math.round((w.grade.gain ?? 1) * 32))), c = Math.max(0, Math.min(15, Math.round((w.grade.chroma ?? 0) * 15)));
  v[23] += 16384 * (g + 64 * c);
  // 4 bits steadiness and 6 bits bar width (cm) above the seed
  const st = Math.max(0, Math.min(15, Math.round((w.grade.steady ?? 0) * 15))), bw = Math.max(0, Math.min(63, Math.round((w.grade.bar ?? 0) * 100)));
  v[19] += 16384 * (st + 16 * bw);
  // recess depths in 5 cm steps above the room depth
  if (w.grade.recess) { const q = (x: number) => Math.max(0, Math.min(63, Math.round(x * 20))); v[7] = Math.min(v[7], 200) + 256 * (q(w.grade.recess[0]) + 64 * q(w.grade.recess[1])); }
}

const meshes = new Map<string, { pos: Float32Array; nrm: Float32Array; uv: Float32Array; idx: Uint32Array }>();
function loadMesh(f: string) {
  let c = meshes.get(f); if (c) return c;
  const b = readFileSync(f), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  const [nv, ni] = new Uint32Array(ab, 0, 2);
  let o = 8; const F = (n: number) => { const a = new Float32Array(ab, o, n); o += n * 4; return a; };
  c = { pos: F(nv * 3), nrm: F(nv * 3), uv: F(nv * 2), idx: new Uint32Array(ab, o, ni) };
  meshes.set(f, c); return c;
}

sculptImporters.mesh = (m, file, surf, o) => {
  const c = loadMesh(findInput(file));
  const sc: Vec3 = typeof o.scale === 'number' ? [o.scale, o.scale, o.scale] : o.scale ?? [1, 1, 1];
  const mx = o.mirror ? -1 : 1, f = o.f, pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [];
  const org: Vec3 = f ? at(f, o.s ?? 0, o.h ?? 0, o.d ?? 0) : [o.s ?? 0, o.h ?? 0, o.d ?? 0];
  const t = f?.t ?? [1, 0], n = f?.n ?? [0, 1];
  for (let i = 0; i < c.pos.length / 3; i++) {
    const x = c.pos[i * 3] * sc[0] * mx, y = c.pos[i * 3 + 1] * sc[1], z = c.pos[i * 3 + 2] * sc[2];
    pos.push([org[0] + t[0] * x + n[0] * z, org[1] + y, org[2] + t[1] * x + n[1] * z]);
    const a = (c.nrm[i * 3] / sc[0]) * mx, b = c.nrm[i * 3 + 1] / sc[1], d = c.nrm[i * 3 + 2] / sc[2], l = Math.hypot(a, b, d) || 1;
    nrm.push([(t[0] * a + n[0] * d) / l, b / l, (t[1] * a + n[1] * d) / l]);
    uv.push([c.uv[i * 2], c.uv[i * 2 + 1]]);
  }
  const idx = Array.from(c.idx);
  if (idx.length === 6) idx.push(idx.shift()!);
  if (o.mirror) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const prev = m.current; m.use(surf); m.raw(pos, nrm, uv, idx); m.use(prev);
};
