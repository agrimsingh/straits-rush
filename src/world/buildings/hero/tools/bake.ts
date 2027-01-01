// Bakes hero buildings into streamed assets.
// npm run headless -- src/world/buildings/hero/tools/bake.ts [site|id ...] [--out=dir] [--fast] [--list] [--extra=module.ts] [--only-extra]
// Writes <out>/local/<site>/, which overrides the published copy of that site. Publish with tools/publish.mjs.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { loadWorld } from '../../../../sim/world';
import { getBuildingIndex, loadBuildingIndex } from '../../api';
import type { BuildingIndex } from '../../api';
import { Rng, hashStr, orient } from '../../core/geom';
import type { Building, Vec3 } from '../../core/types';
import { HeroMesh } from '../api';
import type { HeroBuilding, HeroInstance, HeroLight, HeroModule } from '../api';
import { HERO_DIR, HERO_VERSION, LIGHT_MAX, LSTRIDE, VSTRIDE, XSTRIDE, packContainer } from '../format';
import type { HeroChunk, HeroEntry, HeroLodHeader, HeroSite } from '../format';
import { loadSites } from '../registry';
import { dataDirs, buildAtlas } from './atlas';
import type { AtlasInfo } from './atlas';
import { sculptAtlas, sculptHeader, sculptLod } from '../sculpt/bake';
import { tracedAtlas, tracedHeader, tracedLod, tracedOccluders } from '../traced/bake';
import { copyPrebuilt } from '../baked/prebuilt';
import { embedded } from './glb';
import { Lighter } from './light';
import { buildGlaze, glazeRuns } from './photoglaze';
import type { GlazeInfo } from './photoglaze';
import { Geo, Table, allLights, allSigns, emit, flatInstances, instSurfs, instWins, rooms, soup, xfDir, xfPoint } from './mesh';
import type { Tess } from './mesh';
import { bakeRelief, frame } from './relief';
import { FinishBake, FinishSites } from './reflections-bake';
import type { HeroFinish } from '../reflections';
import { relight } from '../relight/bake';
import type { Relit } from '../relight/bake';

const STORE = '.cache/studio/internal';
const LIBS = ['public/__cursor/assets/buildings/hero', `${STORE}/reviews/buildings-hero-p1/assets/hero`];
const u8 = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const q8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));

class Body {
  parts: Uint8Array[] = []; n = 0;
  add(b: Uint8Array): [number, number] { const s: [number, number] = [this.n, b.length]; this.parts.push(b.slice()); this.n += b.length; return s; }
  out() { const o = new Uint8Array(this.n); let k = 0; for (const p of this.parts) { o.set(p, k); k += p.length; } return o; }
}

function writeLight(L: Uint8Array, i: number, s: Float32Array, aoK: number) {
  const o = i * LSTRIDE; L[o] = q8(s[0] * aoK); L[o + 1] = q8(s[1]);
  for (let k = 0; k < 3; k++) L[o + 2 + k] = q8(Math.sqrt(s[2 + k] / LIGHT_MAX));
  L[o + 5] = q8(s[5] ?? 0);
}

function encode(body: Body, g: Geo, light: Uint8Array, relief?: Uint16Array): HeroChunk {
  const nv = g.slot.length, lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv * 3; i++) { const k = i % 3; lo[k] = Math.min(lo[k], g.pos[i]); hi[k] = Math.max(hi[k], g.pos[i]); }
  const ext = lo.map((v, k) => Math.max(1e-3, hi[k] - v)) as Vec3;
  const buf = new ArrayBuffer(nv * VSTRIDE), dv = new DataView(buf);
  for (let i = 0; i < nv; i++) {
    const o = i * VSTRIDE;
    for (let k = 0; k < 3; k++) { dv.setUint16(o + k * 2, Math.round(((g.pos[i * 3 + k] - lo[k]) / ext[k]) * 65535), true); dv.setInt8(o + 8 + k, Math.round(g.nrm[i * 3 + k] * 127)); }
    dv.setFloat32(o + 12, g.uv[i * 2], true); dv.setFloat32(o + 16, g.uv[i * 2 + 1], true);
    dv.setUint16(o + 20, g.slot[i], true);
    if (relief) { dv.setUint16(o + 22, relief[i * 2], true); dv.setUint16(o + 24, relief[i * 2 + 1], true); }
  }
  const idx = Uint32Array.from([...g.idx, ...g.clear]);
  return { nv, ni: idx.length, opaque: g.idx.length, lo, ext,
    v: body.add(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(buf), nv, VSTRIDE)),
    i: body.add(MeshoptEncoder.encodeIndexBuffer(u8(idx), idx.length, 4)),
    light: body.add(MeshoptEncoder.encodeVertexBuffer(light, light.length / LSTRIDE, LSTRIDE)) };
}

function build(h: HeroBuilding, b: Building[], lod: 0 | 1 | 2) {
  const m = new HeroMesh(); h.build({ lod, m, rng: new Rng(hashStr(h.id)), b }); return m;
}
const triCount = (m: HeroMesh) => m.tris + flatInstances(m).reduce((s, I) => s + I.mod.mesh.tris, 0);

/** Per vertex, the centroid of its largest triangle. */
function escapeTargets(G: Geo) {
  const out = Float32Array.from(G.pos), best = new Float32Array(G.slot.length), P = G.pos;
  for (const I of [G.idx, G.clear]) for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (let j = 0; j < 3; j++) {
      const i = I[k + j]; if (area <= best[i]) continue; best[i] = area;
      for (let q = 0; q < 3; q++) out[i * 3 + q] = (P[a + q] + P[b + q] + P[c + q]) / 3;
    }
  }
  return out;
}

function collisionOf(h: HeroBuilding, b: Building[]): HeroEntry['collision'] {
  const c = typeof h.collision === 'function' ? h.collision(b) : h.collision; if (!c) return undefined;
  const { mode, prisms } = Array.isArray(c) ? { mode: 'replace', prisms: c } : c;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { replace: mode !== 'add', solids: prisms.filter((q) => q.ring.length >= 3 && q.y1 > q.y0).map((q) => ({ ring: orient(q.ring).map((p) => [r(p[0]), r(p[1])] as [number, number]), minY: r(q.y0), maxY: r(q.y1) })) };
}

export function bakeLod(m: HeroMesh, lod: number, L: Lighter, ground: number, hi: ArrayLike<number> | null, atlas: AtlasInfo | null = null, finish?: HeroFinish, glaze: GlazeInfo | null = null, relit: Relit | null = null) {
  const table = new Table(), fin = finish && (lod === 0 || (lod === 1 && finish.lod1 !== false)) ? new FinishBake(finish, table) : null, body = new Body(), chunks: HeroChunk[] = [], salt = (hashStr(String(m.pos[0] ?? 0)) % 1000) + 0.5;
  const tess: Tess = lod === 0 ? { step: (y, x, z) => (L.lit(x, y, z) ? 2.2 : y - ground < 16 ? 4.5 : 16), max: 24 }
    : lod === 1 ? { step: (y, x, z) => (L.lit(x, y, z) ? 6 : 20), max: 10 } : { step: () => 45, max: 4 };
  table.atlas = atlas; table.glaze = glaze; relit?.attach(table);
  const g = new Geo(), R = rooms(m, m.wins, salt);
  const surfSlots = m.surfs.map((s) => table.surf(s));
  emit(g, m, tess, (fi) => { const f = m.faces[fi]; return f.win < 0 ? surfSlots[f.surf] : table.win(R.get(fi)!.info); }, (fi) => R.get(fi)?.uv, atlas);
  const isWin = (slot: number) => table.data[slot * 24 + 3] >= 200;
  const shade = (G: Geo, out: Uint8Array, base: number, I: HeroInstance | null, remap?: number[]) => {
    const esc = (G.escape ??= escapeTargets(G));
    for (let i = 0; i < G.slot.length; i++) {
      const slot = remap ? remap[G.slot[i]] : G.slot[i];
      let p: Vec3 = [G.pos[i * 3] + G.bias[i * 3], G.pos[i * 3 + 1] + G.bias[i * 3 + 1], G.pos[i * 3 + 2] + G.bias[i * 3 + 2]], n: Vec3 = [G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]];
      if (I) { p = xfPoint(I, ...p); n = xfDir(I, ...n); }
      if (L.buried(p[0], p[1], p[2], n[0], n[1], n[2])) {
        // slide out from behind whatever covers this vertex
        let c: Vec3 = [esc[i * 3], esc[i * 3 + 1], esc[i * 3 + 2]]; if (I) c = xfPoint(I, ...c);
        const len = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
        for (const step of [0.25, 0.5, 1, 2, 4]) {
          const f = Math.min(1, step / (len || 1)), q = [0, 1, 2].map((k) => p[k] + (c[k] - p[k]) * f) as Vec3;
          if (!L.buried(q[0], q[1], q[2], n[0], n[1], n[2])) { p = q; break; }
          if (f === 1) break;
        }
      }
      let s = L.sample(p[0], p[1], p[2], n[0], n[1], n[2]), aoK = table.aoK[slot];
      if (relit) { s = s.slice(); aoK = relit.vertex(p, n, s, slot, isWin(slot), aoK); }
      writeLight(out, base + i, isWin(slot) ? Float32Array.of(s[0], s[1], 0, 0, 0) : s, aoK);
    }
  };
  let tris = 0; const header: HeroLodHeader = { chunks, nslots: 0, table: [0, 0], signs: allSigns(m) };
  fin?.header(header);
  if (g.slot.length) {
    const light = new Uint8Array(g.slot.length * LSTRIDE); shade(g, light, 0, null);
    if (lod === 0) for (const [i, c] of g.grow) {
      const p = g.pos.slice(i * 3, i * 3 + 3) as Vec3, n = g.nrm.slice(i * 3, i * 3 + 3) as Vec3, [t, b] = frame(n);
      let a = Math.floor((c - 1) / 3) - 1, v = ((c - 1) % 3) - 1;
      // probe slightly inside the corner so the ray crosses one edge at a time
      const q = (s: number, r: number) => [0, 1, 2].map((k) => p[k] - t[k] * s * 0.1 - b[k] * r * 0.1) as Vec3;
      const ga = a && L.joint(q(0, v), n, t.map((x) => x * a) as Vec3) ? a : 0, gv = v && L.joint(q(a, 0), n, b.map((x) => x * v) as Vec3) ? v : 0;
      a = ga; v = gv;
      if (a || v) light[i * LSTRIDE + 6] = (a + 1) * 3 + (v + 1) + 1;
    }
    const rel = hi && lod > 0 ? bakeRelief(g, hi, lod === 1 ? 0.2 : 0.45, lod === 1 ? 1536 : 768) : null;
    if (rel) header.relief = body.add(rel.png);
    const c0 = encode(body, g, light, rel?.uv);
    chunks.push(fin ? fin.chunk(c0, g, m, (b) => body.add(b)) : c0); tris += (g.idx.length + g.clear.length) / 3;
  }
  const byMod = new Map<HeroModule, HeroInstance[]>();
  for (const I of flatInstances(m)) { const l = byMod.get(I.mod); if (l) l.push(I); else byMod.set(I.mod, [I]); }
  let k = 0;
  for (const [mod, list] of byMod) {
    const src = mod.mesh, G = new Geo();
    // local slots: one per used surface, then one per window face
    const local: { surf?: number; face?: number }[] = [], sIdx = new Map<number, number>(), fIdx = new Map<number, number>();
    const R0 = rooms(src, src.wins, 0);
    emit(G, src, lod === 0 ? { step: () => 4, max: 6 } : null, (fi) => {
      const f = src.faces[fi];
      if (f.win >= 0) { fIdx.set(fi, local.push({ face: fi }) - 1); return fIdx.get(fi)!; }
      let s = sIdx.get(f.surf); if (s === undefined) sIdx.set(f.surf, (s = local.push({ surf: f.surf }) - 1)); return s;
    }, (fi) => R0.get(fi)?.uv, atlas);
    if (!G.slot.length) continue;
    const nv = G.slot.length, ns = local.length, light = new Uint8Array(nv * list.length * LSTRIDE), xf = new Float32Array(list.length * XSTRIDE), remap = new Uint16Array(list.length * ns);
    for (let i = 0; i < list.length; i++) {
      const I = list[i], S = instSurfs(I), W = instWins(I), RI = rooms(src, W, salt + ++k * 3.17);
      xf.set([...I.o, I.t[0], I.t[1], ...I.scale], i * XSTRIDE);
      const rm = local.map((l) => {
        if (l.surf !== undefined) return table.surf(S[l.surf]);
        const info = RI.get(l.face!)!.info, r0 = R0.get(l.face!)!.info;
        return table.win({ ...info, size: [r0.size[0] * I.scale[0], r0.size[1] * I.scale[1]] });
      });
      remap.set(rm, i * ns); shade(G, light, i * nv, I, rm);
    }
    const c = encode(body, G, light);
    fin?.chunk(c, G, src, (b) => body.add(b));
    Object.assign(c, { inst: list.length, slots: ns, xf: body.add(u8(xf)), remap: body.add(u8(remap)) });
    chunks.push(c); tris += ((G.idx.length + G.clear.length) / 3) * list.length;
  }
  if (table.n > 65535) throw new Error('too many distinct surfaces and windows');
  fin?.done(header);
  if (glaze) header.photoGlaze = glazeRuns(table.glazeIds);
  const sc = sculptHeader(); if (sc) header.sculpt = sc;
  const tc = tracedHeader(); if (tc) header.traced = tc;
  header.nslots = table.n; header.table = body.add(u8(Float32Array.from(table.data)));
  return { data: deflateSync(packContainer(header, body.out()), { level: 6 }), tris };
}

export function shadowMesh(src: ArrayLike<number>, target: number, inset = 0.5) {
  const P = Float32Array.from(src), rm = MeshoptSimplifier.generatePositionRemap(P, 3);
  let idx = Uint32Array.from(rm);
  if (idx.length / 3 > target) {
    const [s] = MeshoptSimplifier.simplify(idx, P, 3, target * 3, 0.4, ['ErrorAbsolute', 'Prune']);
    if (s.length >= 12) idx = Uint32Array.from(s);
  }
  const [map, nv] = MeshoptSimplifier.compactMesh(idx), V = new Float32Array(nv * 3);
  for (let i = 0; i < map.length; i++) if (map[i] !== 0xffffffff) V.set(P.subarray(i * 3, i * 3 + 3), map[i] * 3);
  // sink the proxy so it stays behind recessed LOD0 glazing
  const N = new Float32Array(nv * 3);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q + k] += n[k] / l;
  }
  for (let i = 0; i < nv * 3; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]); if (l < 0.5) continue;
    for (let k = 0; k < 3; k++) V[i + k] -= (N[i + k] / l) * inset;
  }
  const body = new Body();
  const c: HeroChunk = { nv, ni: idx.length, opaque: idx.length, lo: [0, 0, 0], ext: [1, 1, 1], v: body.add(MeshoptEncoder.encodeVertexBuffer(u8(V), nv, 12)), i: body.add(MeshoptEncoder.encodeIndexBuffer(u8(idx), idx.length, 4)), light: [0, 0] };
  return deflateSync(packContainer({ chunks: [c], nslots: 0, table: [0, 0], signs: [] }, body.out()));
}

/** Live fixtures, then the strongest other fixtures that reach the street. */
function spillLights(ls: HeroLight[], ground: number): HeroLight[] {
  const live = ls.filter((l) => l.live), out = [...live];
  const rest = ls.filter((l) => !l.live && l.spill !== false && l.pos[1] - ground < Math.min(14, l.range)).sort((a, b) => b.intensity * b.range - a.intensity * a.range);
  for (const l of rest) {
    if (out.length >= live.length + 6) break;
    if (out.some((o) => Math.hypot(o.pos[0] - l.pos[0], o.pos[1] - l.pos[1], o.pos[2] - l.pos[2]) < 8)) continue;
    out.push(l);
  }
  return out;
}

function copyDir(a: string, b: string) {
  mkdirSync(b, { recursive: true });
  for (const e of readdirSync(a, { withFileTypes: true })) { if (e.isDirectory()) copyDir(join(a, e.name), join(b, e.name)); else if (!existsSync(join(b, e.name))) copyFileSync(join(a, e.name), join(b, e.name)); }
}

export default async function main(args: string[]) {
  const flag = (k: string) => args.includes(`--${k}`) ? '1' : args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const out = resolve(flag('out') ?? join('public/__cursor/assets', HERO_DIR));
  const loaded = flag('only-extra') ? [] : await loadSites();
  const all: HeroBuilding[] = loaded.map((q) => q.h), siteOf = new Map(loaded.map((q) => [q.h, q.site]));
  const extra = flag('extra');
  if (extra) {
    const glob = import.meta.glob<{ default?: HeroBuilding | HeroBuilding[]; SITE?: HeroBuilding[] }>(['/src/**/hero/**/*.sample.ts', '/out/**/*.ts']);
    const key = '/' + relative(process.cwd(), resolve(extra)), ld = glob[key];
    if (!ld) throw new Error(`--extra must be out/**/*.ts or src/**/hero/**/*.sample.ts (got ${key})`);
    const mod = await ld(); for (const h of [mod.SITE ?? mod.default ?? []].flat()) { all.push(h); siteOf.set(h, 'extra'); }
  }
  if (flag('list')) { for (const h of all) console.log(siteOf.get(h), h.id, h.replaces.join(' ')); return; }
  const want = args.filter((a) => !a.startsWith('--'));
  const hit = (w: string, n: string) => n === w || (w.endsWith('*') && n.startsWith(w.slice(0, -1)));
  const sites = new Set(all.filter((h) => !want.length || want.some((w) => hit(w, siteOf.get(h)!) || hit(w, h.id) || h.replaces.includes(w))).map((h) => siteOf.get(h)!));
  const pick = all.filter((h) => sites.has(siteOf.get(h)!));
  if (want.length && !pick.length) throw new Error(`no hero matches ${want.join(' ')}; have: ${all.map((h) => h.id).join(', ') || 'none'}`);
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  mkdirSync(out, { recursive: true });
  const libs = flag('lib') ? [flag('lib')!] : LIBS;
  for (const d of ['mats', 'mats-interim']) for (const lib of libs) if (!existsSync(join(out, d, 'mats.json')) && existsSync(join(lib, d, 'mats.json'))) { copyDir(join(lib, d), join(out, d)); console.log(`[hero] copied ${d} from ${lib}`); }
  await loadWorld();
  const index: BuildingIndex = getBuildingIndex() ?? (await loadBuildingIndex());
  const done = new Map<string, HeroEntry[]>();
  const put = (site: string, name: string, data: Uint8Array) => {
    const rel = `local/${site}/${name}.${createHash('sha1').update(data).digest('hex').slice(0, 10)}.bin`;
    mkdirSync(join(out, 'local', site), { recursive: true }); writeFileSync(join(out, rel), data); return rel;
  };
  const resolveB = (h: HeroBuilding) => h.replaces.map((id) => { const b = index.resolved(id); if (!b) throw new Error(`${h.id}: unknown building ${id}`); return b; });
  const replaced = new Set(all.flatMap((h) => h.replaces));
  const coarse = new Map<string, number[]>();
  const coarseOf = (h: HeroBuilding) => { let c = coarse.get(h.id); if (!c) { try { c = soup(build(h, resolveB(h), 1)); } catch { c = []; } coarse.set(h.id, c); } return c; };
  let failed = 0; const broken = new Set<string>(), finishes = new FinishSites(pick, siteOf, (h) => build(h, resolveB(h), 1));
  for (const h of pick) {
    const t0 = performance.now();
    try {
      const sname = siteOf.get(h)!;
      dataDirs.splice(0, dataDirs.length, flag('data') ?? `${STORE}/buildings/hero/push/${sname}/data`, `src/world/buildings/hero/sites/${sname}`);
      if (h.prebuilt) { done.set(sname, [...(done.get(sname) ?? []), copyPrebuilt(h, sname, out)]); console.log(`[hero] ${h.id}: copied prebuilt bake`); continue; }
      const b = resolveB(h), lods = ([0, 1, 2] as const).map((l) => build(h, b, l));
      if (!triCount(lods[0])) throw new Error('LOD0 is empty');
      for (const l of [1, 2]) if (!triCount(lods[l])) { console.warn(`[hero] ${h.id}: LOD${l} is empty, reusing LOD${l - 1}`); lods[l] = lods[l - 1]; }
      const lights0 = allLights(lods[0]);
      const near = soup(lods[0]);
      const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < near.length; i++) { const k = i % 3; if (near[i] < min[k]) min[k] = near[i]; if (near[i] > max[k]) max[k] = near[i]; }
      const ground = b.length ? Math.min(...b.map((q) => q.groundY)) : min[1];
      const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
      const occ = new HeroMesh();
      for (const n of index.buildingsNear(cx, cz, 220)) if (!replaced.has(n.id)) for (const p of n.parts) if (p.footprint.length >= 3) occ.prism(p.footprint, p.minY, p.maxY, true, p.minY > n.groundY + 1);
      const far = soup(occ);
      for (const o of all) if (o !== h) {
        const ob = index.resolved(o.replaces[0]); if (ob && Math.hypot(ob.src.c[0] - cx, ob.src.c[1] - cz) > 260) continue;
        for (const v of coarseOf(o)) far.push(v);
      }
      const fast = !!flag('fast'), site = siteOf.get(h)!, entry: HeroEntry = { id: h.id, site, replaces: h.replaces, min, max, ground, lods: [], lights: spillLights(lights0, ground) };
      const col = collisionOf(h, b); if (col) entry.collision = col;
      if (h.range) entry.range = h.range;
      const safe = h.id.replace(/[^\w.-]/g, '_');
      const src = tracedAtlas(h) ?? sculptAtlas(h) ?? embedded.get(lods[0]), atlas = src ? buildAtlas(src) : null;
      if (atlas) {
        const A: NonNullable<HeroEntry['atlas']> = (entry.atlas = { maps: atlas.info.maps, bytes: 0 });
        for (const k of ['albedo', 'normal', 'orm'] as const) {
          const f = atlas.files[k]; if (!f) continue;
          A[k] = `local/${site}/${safe}.${k}.${createHash('sha1').update(f.data).digest('hex').slice(0, 10)}.${f.ext}`; A.bytes += f.data.length;
          mkdirSync(join(out, 'local', site), { recursive: true }); writeFileSync(join(out, A[k]!), f.data);
        }
        console.log(`[hero] ${h.id}: atlas ${(A.bytes / 1048576).toFixed(2)} MB${A.bytes > 8 << 20 ? ' (over budget; lower maxSize)' : ''}`);
      }
      if (h.photoGlaze && !h.photoGlaze.image && !atlas?.files.albedo) throw new Error('photoGlaze needs an image or an atlas albedo');
      const glaze = h.photoGlaze ? buildGlaze(h.photoGlaze, out, site, safe) : null;
      if (glaze) entry.photoGlaze = glaze.entry;
      for (let l = 0; l < 3; l++) {
        const L = new Lighter([], far, ground - 0.05, fast ? 12 : [32, 24, 16][l], [0.15, 0.5, 1.5][l]);
        const own: number[] = [];
        for (const li of l && !allLights(lods[l]).length ? lights0 : allLights(lods[l])) L.addLight(li);
        const glass: number[] = [];
        soup(tracedOccluders(lods[l]), own, (q, n, w) => L.addWindow(q, n, w), glass);
        L.setNear(own, glass);
        sculptLod(l < 2, l > 0); tracedLod(h);
        const fin = finishes.get(h, ground, far), relit = h.relight && lods.indexOf(lods[l]) === l ? relight(h, lods[l], l, ground) : null;
        const r = bakeLod(lods[l], l, L, ground, h.relief === false ? null : near, atlas?.info, fin, glaze?.info, relit);
        sculptLod(false); tracedLod(null);
        const name = put(site, `${safe}.${l}`, r.data);
        entry.lods.push({ file: name, tris: r.tris, bytes: r.data.length });
      }
      entry.shadow = put(site, `${safe}.shadow`, shadowMesh(soup(tracedOccluders(lods[1])), Math.min(8000, Math.max(500, Math.round(triCount(lods[0]) * 0.1))), h.shadowInset ?? 0.5));
      done.set(site, [...(done.get(site) ?? []), entry]);
      console.log(`[hero] ${h.id}: authored ${lods.map(triCount).join('/')} tris, baked ${entry.lods.map((l) => l.tris).join('/')}, ${(entry.lods.reduce((s, l) => s + l.bytes, 0) / 1048576).toFixed(2)} MB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) { sculptLod(false); tracedLod(null); failed++; broken.add(siteOf.get(h)!); console.error(`[hero] ${h.id} failed:`, e); }
  }
  for (const [site, buildings] of done) {
    if (broken.has(site)) continue;
    const res: HeroSite = { version: HERO_VERSION, site, stamp: Date.now(), buildings }, dir = join(out, 'local', site);
    writeFileSync(join(dir, 'site.json'), JSON.stringify(res));
    const live = new Set(buildings.flatMap((e) => [...e.lods.map((l) => l.file), e.shadow ?? '', e.atlas?.albedo ?? '', e.atlas?.normal ?? '', e.atlas?.orm ?? '', e.photoGlaze?.file ?? '', ...Object.values(e.baked?.maps ?? {})]).map((f) => f.split('/').pop()));
    for (const f of readdirSync(dir)) if (/\.(bin|ktx2|webp|png)$/.test(f) && !live.has(f)) rmSync(join(dir, f));
    console.log(`[hero] site ${site}: ${buildings.length} building(s) in ${dir}`);
  }
  if (failed) throw new Error(`${failed} hero building(s) failed`);
}
